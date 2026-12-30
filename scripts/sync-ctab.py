"""Publish a Pages checksum list and mirror verified changes to the second site."""

import argparse
import fcntl
import hashlib
import json
import math
import os
import re
import sys
import time
import zipfile
from datetime import datetime
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory
from urllib.request import HTTPRedirectHandler, build_opener


ORIGIN = 'https://ztab.505zc.me'
MANIFEST = 'ztab-release.json'
REQUIRED = {'index.html', 'sw.js', 'manifest.webmanifest', 'data/announcements.json', 'data/feeds.json'}
EXCLUDED = {MANIFEST, 'CNAME', 'data/weather.json'}
STATIC = re.compile(
    r'assets/(?:[\w-]+/)*[\w.-]+\.(?:js|css|svg|webp|png|jpg|woff2)|'
    r'workbox-[\w-]+\.js|[\w-]+\.(?:svg|png)', re.ASCII
)
MAX_FILE = 16 * 1024 * 1024
MAX_RELEASE = 64 * 1024 * 1024


def digest(content):
    return hashlib.sha256(content).hexdigest()


def check_path(site, name):
    if name not in REQUIRED and not STATIC.fullmatch(name):
        raise ValueError(f'Unexpected site path: {name}')
    target = site / name
    if target.resolve() != target:
        raise ValueError(f'Symlinks are not supported: {name}')
    if target.exists() and not target.is_file():
        raise ValueError(f'Expected a regular file: {name}')
    return target


def check_files(files):
    if not isinstance(files, dict) or not REQUIRED.issubset(files) or len(files) > 4096:
        raise ValueError('Invalid or incomplete release')
    if EXCLUDED.intersection(files):
        raise ValueError('Release must not include the manifest, CNAME or local weather')
    if not any(name.startswith('workbox-') for name in files):
        raise ValueError('Missing Workbox runtime')
    if any(not isinstance(value, str) or not re.fullmatch('[a-f0-9]{64}', value) for value in files.values()):
        raise ValueError('Invalid checksum')


def check_entry(html, files):
    document = html.decode()
    assets = set(re.findall(r'(?:href|src)="/([^"?#]+)', document))
    script = re.search(r'<script\b[^>]*src="/assets/[^"?]+\.js"', document)
    if not script or not any(name.endswith('.css') for name in assets):
        raise ValueError('Missing entry assets in release')
    worker = re.search(r'''serviceWorker\.register\(["']/sw\.js["']''', document)
    if 'manifest.webmanifest' not in assets or not worker:
        raise ValueError('Missing PWA manifest or worker registration in index.html')
    if not assets.issubset(files):
        raise ValueError(f'Missing HTML dependency: {sorted(assets.difference(files))[0]}')


def checksums(site):
    files = {}
    total = 0
    for path in sorted(site.rglob('*')):
        name = path.relative_to(site).as_posix()
        if name in EXCLUDED or path.is_dir():
            continue
        size = check_path(site, name).stat().st_size
        total += size
        if not size or size > MAX_FILE or total > MAX_RELEASE:
            raise ValueError(f'Invalid release size at {name}')
        files[name] = digest(path.read_bytes())
    check_files(files)
    check_entry((site / 'index.html').read_bytes(), files)
    return files


def manifest(site):
    files = checksums(site)
    release = {'version': 1, 'built': time.time_ns(), 'files': files}
    replace(site / MANIFEST, json.dumps(release, sort_keys=True).encode())
    print(f'Generated {MANIFEST}: {len(files)} files')


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def fetch(source, name, revision, limit=MAX_FILE):
    if source:
        response = (source / name).open('rb')
    else:
        response = build_opener(NoRedirect).open(f'{ORIGIN}/{name}?v={revision}', timeout=20)
    with response:
        content = response.read(limit + 1)
    if len(content) > limit:
        raise ValueError(f'File too large: {name}')
    return content


def read_release(source):
    release = json.loads(fetch(source, MANIFEST, int(time.time()) // 300, 1024 * 1024))
    if not isinstance(release, dict) or release.get('version') != 1 or type(release.get('built')) is not int:
        raise ValueError('Unsupported manifest')
    check_files(release.get('files'))
    if release['built'] <= 0:
        raise ValueError('Invalid build timestamp')
    return release


def changes(site, source, state):
    release = read_release(source)
    files = release['files']
    latest = state / 'last-build'
    if latest.exists() and release['built'] < int(latest.read_text()):
        raise ValueError('Refusing stale release')
    changed = {}
    total = 0
    for name, checksum in files.items():
        target = check_path(site, name)
        if target.is_file() and digest(target.read_bytes()) == checksum:
            continue
        content = fetch(source, name, checksum)
        total += len(content)
        if total > MAX_RELEASE or digest(content) != checksum:
            raise ValueError(f'Invalid release content: {name}')
        changed[name] = content
    html = changed['index.html'] if 'index.html' in changed else (site / 'index.html').read_bytes()
    check_entry(html, files)
    return changed, release['built']


def replace(target, content):
    target.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=target.parent, delete=False) as temporary:
        path = Path(temporary.name)
        try:
            temporary.write(content)
            temporary.flush()
            path.chmod(0o644)
            os.replace(path, target)
        finally:
            path.unlink(missing_ok=True)


def publish(site, files):
    for name in sorted(files, key=lambda path: (path == 'sw.js', path == 'index.html')):
        replace(check_path(site, name), files[name])


def restore(site, archive):
    with zipfile.ZipFile(archive) as backup:
        files = {}
        for name in backup.namelist():
            target = check_path(site, name)
            content = backup.read(name)
            if not target.is_file() or content != target.read_bytes():
                files[name] = content
    publish(site, files)
    print(f'Restored {len(files)} files from {archive.name}')


def sync(site, state, *, source=None, dry_run=False, rollback=False):
    pending = state / 'pending.zip'
    previous = state / 'previous.zip'
    if pending.exists():
        if dry_run:
            raise ValueError('Interrupted update requires recovery')
        restore(site, pending)
        pending.unlink()
        if rollback:
            return
    if rollback:
        if not previous.is_file():
            raise ValueError('No previous release to restore')
        restore(site, previous)
        return
    files, built = changes(site, source, state)
    if dry_run:
        for directory in {site} | {(site / name).parent for name in files}:
            while not directory.exists():
                directory = directory.parent
            if not directory.is_dir() or not os.access(directory, os.W_OK | os.X_OK):
                raise ValueError(f'Cannot write changes in {directory}')
        if not (site / 'data/weather.json').is_file():
            print('Warning: ctab needs its own data/weather.json', file=sys.stderr)
        print(f'Validated {len(files)} changed files; no publication')
        return
    latest = state / 'last-build'
    if not files:
        if not latest.exists() or latest.read_text() != str(built):
            replace(latest, str(built).encode())
        print('Already up to date')
        return
    archive = state / 'preparing.zip'
    with zipfile.ZipFile(archive, 'w') as backup:
        for name in files:
            target = check_path(site, name)
            if target.is_file():
                backup.write(target, name)
        keep_backup = bool(set(backup.namelist()) - {'data/feeds.json'})
    archive.replace(pending)
    try:
        publish(site, files)
        replace(latest, str(built).encode())
        if keep_backup:
            pending.replace(previous)
        else:
            pending.unlink()
    except (OSError, ValueError):
        restore(site, pending)
        pending.unlink()
        raise
    print(f'Applied {len(files)} files; kept local weather and older assets')


def read_object(site, name):
    try:
        data = json.loads((site / name).read_bytes())
    except ValueError as error:
        raise ValueError(f'Invalid {name}: {error}') from error
    if not isinstance(data, dict):
        raise ValueError(f'Expected a JSON object in {name}')
    return data


def check_pwa(site, files):
    app = read_object(site, 'manifest.webmanifest')
    icons = app.get('icons')
    if app.get('start_url') != '/' or not isinstance(icons, list) or not icons:
        raise ValueError('Missing PWA start URL or icons')
    for icon in icons:
        if not isinstance(icon, dict) or not isinstance(icon.get('src'), str) or icon['src'].lstrip('/') not in files:
            raise ValueError(f'Missing PWA icon: {icon}')
    worker = (site / 'sw.js').read_text(encoding='utf-8')
    runtime = re.search(r'"\./(workbox-[\w-]+)"', worker)
    if not runtime or runtime.group(1) + '.js' not in files:
        raise ValueError('Missing Workbox dependency referenced by sw.js')
    cached = set(re.findall(r'\burl:\s*"([^"]+)"', worker))
    if 'index.html?offline' not in cached or 'index.html' in cached:
        raise ValueError('Expected a separate offline entry in sw.js')
    assets = {url.partition('?')[0].lstrip('/') for url in cached}
    if not assets.issubset(files):
        raise ValueError(f'Missing precache dependency: {sorted(assets.difference(files))[0]}')
    for name in files:
        if not name.startswith('assets/') or not name.endswith(('.js', '.css')):
            continue
        if name not in assets:
            raise ValueError(f'Bundle not available offline: {name}')
        bundle = (site / name).read_text(encoding='utf-8')
        for image in re.findall(r'/(assets/reference/[\w-]+\.(?:webp|svg))', bundle):
            if image not in files:
                raise ValueError(f'Missing bundled image: {image}')


def check_timestamp(data, name):
    stamp = data.get('updatedAt')
    if not isinstance(stamp, str):
        raise ValueError(f'Missing updatedAt in {name}')
    updated = datetime.fromisoformat(stamp.replace('Z', '+00:00'))
    if updated.tzinfo is None:
        raise ValueError(f'Missing timezone in {name}')
    if time.time() - updated.timestamp() > 12 * 3600:
        print(f'Warning: {name} is over 12 hours old ({stamp})', file=sys.stderr)


def has_numbers(item, fields):
    return isinstance(item, dict) and all(
        type(item.get(field)) in (int, float) and math.isfinite(item[field]) for field in fields
    )


def check_data(site):
    notices = read_object(site, 'data/announcements.json')
    if notices.get('version') != 1 or not isinstance(notices.get('items'), list):
        raise ValueError('Invalid announcements.json')
    feeds = read_object(site, 'data/feeds.json')
    check_timestamp(feeds, 'feeds.json')
    channels = feeds.get('channels')
    if not isinstance(channels, dict) or not channels:
        raise ValueError('Missing trending lists in feeds.json')
    for name, channel in channels.items():
        items = channel.get('items') if isinstance(channel, dict) else None
        if not isinstance(items, list) or not items or not all(
            isinstance(item, dict) and isinstance(item.get('title'), str) and item['title'].strip()
            and isinstance(item.get('url'), str) and item['url'].startswith(('https://', 'http://'))
            for item in items
        ):
            raise ValueError(f'Invalid trending list: {name}')
        if channel.get('updatedAt') != feeds['updatedAt']:
            check_timestamp(channel, f'feeds.json: {name}')
    weather = read_object(site, 'data/weather.json')
    check_timestamp(weather, 'weather.json')
    cities = weather.get('cities')
    if not isinstance(cities, list) or not cities:
        raise ValueError('Missing city forecasts in weather.json')
    for city in cities:
        if not isinstance(city, dict) or not all(isinstance(city.get(key), str) for key in ('id', 'name', 'province')):
            raise ValueError('Invalid city in weather.json')
        conditions = city.get('current')
        if not re.fullmatch(r'[0-9]{9}', city['id']) or not has_numbers(conditions, ('temp', 'humidity', 'code')):
            raise ValueError(f'Invalid current conditions: {city["name"]}')
        if 'pm25' in conditions and not has_numbers(conditions, ('pm25',)):
            raise ValueError(f'Invalid air quality: {city["name"]}')
        days = city.get('daily')
        if not isinstance(days, list) or not days or not all(
            has_numbers(day, ('code', 'min', 'max')) and isinstance(day.get('date'), str)
            and re.fullmatch(r'\d{4}-\d{2}-\d{2}', day['date']) for day in days
        ):
            raise ValueError(f'Invalid forecast: {city["name"]}')


def check_release(site):
    files = read_release(site)['files']
    actual = checksums(site)
    for name in sorted(files.keys() | actual.keys()):
        if files.get(name) != actual.get(name):
            raise ValueError(f'Missing, extra or modified release file: {name}')
    check_pwa(site, files)
    check_data(site)
    print('Simulating ctab in a temporary directory (offline)')
    with TemporaryDirectory() as directory:
        root = Path(directory).resolve()
        mirror, state = root / 'site', root / 'state'
        state.mkdir()
        original = {'index.html': b'previous index', 'sw.js': b'previous worker'}
        local = {'CNAME': b'ctab.local', 'data/weather.json': b'{"local":true}'}
        for name, content in {**original, **local}.items():
            replace(mirror / name, content)
        sync(mirror, state, source=site)
        if checksums(mirror) != files or changes(mirror, site, state)[0]:
            raise ValueError('Mirror differs after sync or a second pull would change files')
        if any((mirror / name).read_bytes() != content for name, content in local.items()):
            raise ValueError('Sync changed the local domain or weather')
        sync(mirror, state, rollback=True)
        for name, content in {**original, **local}.items():
            if (mirror / name).read_bytes() != content:
                raise ValueError(f'Rollback or local file preservation failed: {name}')
    print(f'Preflight passed: {len(files)} files, PWA, data, sync and rollback')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('manifest').add_argument('site', type=Path)
    commands.add_parser('check', help='Check a local Pages build and simulate ctab offline').add_argument('site', type=Path)
    pull = commands.add_parser('pull')
    pull.add_argument('--source-dir', type=Path, help='Read a local build instead of HTTPS')
    pull.add_argument('--dry-run', action='store_true')
    for command in (pull, commands.add_parser('rollback')):
        command.add_argument('site', type=Path)
        command.add_argument('--state', required=True, type=Path)
    args = parser.parse_args()
    site = args.site.resolve(strict=True)
    if args.command == 'manifest':
        return manifest(site)
    if args.command == 'check':
        return check_release(site)
    state = args.state.resolve()
    if state == site or site in state.parents or state in site.parents:
        parser.error('Use a dedicated state directory outside the web root')
    if not all(check_path(site, name).is_file() for name in ('index.html', 'sw.js')):
        parser.error('Expected an existing zTab site with index.html and sw.js')
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (state / 'sync.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.command == 'rollback':
            return sync(site, state, rollback=True)
        sync(site, state, source=args.source_dir, dry_run=args.dry_run)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, zipfile.BadZipFile) as error:
        sys.exit(f'ctab: {error}')
