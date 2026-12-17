// Validates and atomically publishes public/data/announcements.json.
// Usage:
//   node scripts/announcements.mjs validate [file]
//   node scripts/announcements.mjs publish <source.json> [target.json]
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_DATA_PATH = path.join(ROOT_DIR, 'public', 'data', 'announcements.json');
const NAVIGATION_PATH = path.join(ROOT_DIR, 'src', 'data', 'navigation.json');

const INTRANET_GROUP_ID = 'FE325EEB-09E3-4457-B7C2-052BD7A4A75B';
const VALID_CATEGORIES = new Set(['new_site', 'update', 'tip', 'maintenance']);
const VALID_SURFACES = new Set(['inbox', 'banner']);
const VALID_ACTION_TYPES = new Set(['bookmark', 'group', 'search', 'url', 'details']);
const ALLOWED_ROOT_KEYS = new Set(['version', 'updatedAt', 'items']);
const ALLOWED_ITEM_KEYS = new Set([
  'id',
  'category',
  'title',
  'summary',
  'bannerText',
  'impact',
  'recoveryTime',
  'startsAt',
  'expiresAt',
  'surfaces',
  'priority',
  'pinned',
  'action',
]);
const ALLOWED_ACTION_KEYS = new Set([
  'type',
  'label',
  'bannerLabel',
  'bookmarkId',
  'groupId',
  'fallbackUrl',
  'fallbackName',
  'url',
]);
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/i;
const ISO_WITH_TZ_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const HTML_TAG_PATTERN = /<\/?[a-z][^>]*>/i;
const CONTROL_CHAR_PATTERN = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isSafePublicUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  try {
    const parsed = new URL(raw);
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.lan') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^169\.254\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function checkPlainText(value, field, maxLen, errors, required = true) {
  if (value === undefined) {
    if (required) errors.push(`${field}: 必填字段缺失`);
    return;
  }
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${field}: 必须是非空字符串`);
    return;
  }
  if (value.trim().length > maxLen) {
    errors.push(`${field}: 长度不能超过 ${maxLen} 个字符`);
  }
  if (HTML_TAG_PATTERN.test(value)) {
    errors.push(`${field}: 仅允许纯文本，不能包含 HTML 标签`);
  }
  if (CONTROL_CHAR_PATTERN.test(value)) {
    errors.push(`${field}: 包含非法控制字符`);
  }
}

function checkTimestamp(value, field, errors) {
  if (typeof value !== 'string' || !ISO_WITH_TZ_PATTERN.test(value)) {
    errors.push(`${field}: 必须是带时区的 ISO 8601 时间（如 2026-12-15T00:00:00+08:00）`);
    return NaN;
  }
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) {
    errors.push(`${field}: 无法解析为有效时间`);
    return NaN;
  }
  return ms;
}

export async function loadNavigationIndex(navPath = NAVIGATION_PATH) {
  const nav = JSON.parse(await readFile(navPath, 'utf8'));
  const groups = new Map();
  const bookmarks = new Map();
  for (const item of nav.links || []) {
    if (item.type === 'pageGroup') groups.set(item.id, item);
    else bookmarks.set(item.id, item);
  }
  return { groups, bookmarks };
}

export function validateAnnouncementsData(data, navIndex, nowMs = Date.now()) {
  const errors = [];
  const warnings = [];

  if (!isPlainObject(data)) {
    return { ok: false, errors: ['根节点必须是 JSON 对象'], warnings };
  }
  for (const key of Object.keys(data)) {
    if (!ALLOWED_ROOT_KEYS.has(key)) errors.push(`根节点包含未识别字段: ${key}`);
  }
  if (data.version !== 1) errors.push('version: 必须为 1');
  checkTimestamp(data.updatedAt, 'updatedAt', errors);

  if (!Array.isArray(data.items)) {
    errors.push('items: 必须是数组');
    return { ok: false, errors, warnings };
  }
  if (data.items.length > 100) {
    errors.push('items: 公告数量不能超过 100 条');
  }

  const seenIds = new Set();
  data.items.forEach((item, index) => {
    const prefix = `items[${index}]`;
    if (!isPlainObject(item)) {
      errors.push(`${prefix}: 必须是对象`);
      return;
    }
    for (const key of Object.keys(item)) {
      if (!ALLOWED_ITEM_KEYS.has(key)) errors.push(`${prefix}.${key}: 未识别字段`);
    }

    if (typeof item.id !== 'string' || !ID_PATTERN.test(item.id)) {
      errors.push(`${prefix}.id: 必须匹配 ${ID_PATTERN} 的稳定标识符`);
    } else if (seenIds.has(item.id)) {
      errors.push(`${prefix}.id: 重复的公告 ID "${item.id}"`);
    } else {
      seenIds.add(item.id);
    }

    if (!VALID_CATEGORIES.has(item.category)) {
      errors.push(`${prefix}.category: 必须是 ${[...VALID_CATEGORIES].join(' / ')}`);
    }

    checkPlainText(item.title, `${prefix}.title`, 80, errors, true);
    checkPlainText(item.summary, `${prefix}.summary`, 280, errors, true);
    checkPlainText(item.bannerText, `${prefix}.bannerText`, 90, errors, false);
    checkPlainText(item.impact, `${prefix}.impact`, 200, errors, false);
    checkPlainText(item.recoveryTime, `${prefix}.recoveryTime`, 120, errors, false);

    const startsMs = checkTimestamp(item.startsAt, `${prefix}.startsAt`, errors);
    const expiresMs = checkTimestamp(item.expiresAt, `${prefix}.expiresAt`, errors);
    if (Number.isFinite(startsMs) && Number.isFinite(expiresMs)) {
      if (expiresMs <= startsMs) {
        errors.push(`${prefix}.expiresAt: 到期时间必须晚于开始时间`);
      } else if (expiresMs <= nowMs) {
        warnings.push(`${prefix} (${item.id}): 已过期（${item.expiresAt}），客户端将自动忽略`);
      }
    }

    if (!Array.isArray(item.surfaces) || item.surfaces.length === 0) {
      errors.push(`${prefix}.surfaces: 必须是非空数组（inbox / banner）`);
    } else {
      const uniqueSurfaces = new Set();
      for (const surface of item.surfaces) {
        if (!VALID_SURFACES.has(surface)) {
          errors.push(`${prefix}.surfaces: 不支持的展示位置 "${surface}"`);
        } else if (uniqueSurfaces.has(surface)) {
          errors.push(`${prefix}.surfaces: 重复的展示位置 "${surface}"`);
        }
        uniqueSurfaces.add(surface);
      }
    }

    if (item.priority !== undefined) {
      if (!Number.isInteger(item.priority) || item.priority < -1000 || item.priority > 1000) {
        errors.push(`${prefix}.priority: 必须是 -1000 到 1000 之间的整数`);
      }
    }

    if (item.pinned !== undefined && typeof item.pinned !== 'boolean') {
      errors.push(`${prefix}.pinned: 必须是布尔值 (true / false)`);
    }

    if (item.action !== undefined) {
      const action = item.action;
      if (!isPlainObject(action)) {
        errors.push(`${prefix}.action: 必须是对象`);
      } else {
        for (const key of Object.keys(action)) {
          if (!ALLOWED_ACTION_KEYS.has(key)) errors.push(`${prefix}.action.${key}: 未识别字段`);
        }
        if (!VALID_ACTION_TYPES.has(action.type)) {
          errors.push(`${prefix}.action.type: 必须是 ${[...VALID_ACTION_TYPES].join(' / ')}`);
        }
        checkPlainText(action.label, `${prefix}.action.label`, 40, errors, false);
        checkPlainText(action.bannerLabel, `${prefix}.action.bannerLabel`, 24, errors, false);

        if (action.type === 'bookmark') {
          if (typeof action.bookmarkId !== 'string' || !action.bookmarkId.trim()) {
            errors.push(`${prefix}.action.bookmarkId: 必须指定书签 ID`);
          } else if (navIndex) {
            const target = navIndex.bookmarks.get(action.bookmarkId);
            if (!target) {
              errors.push(
                `${prefix}.action.bookmarkId: 在 src/data/navigation.json 中未找到书签 "${action.bookmarkId}"`,
              );
            } else {
              if (target.pageGroup === INTRANET_GROUP_ID) {
                errors.push(`${prefix}.action.bookmarkId: 公开公告不得指向内网分组书签`);
              }
              if (action.groupId && target.pageGroup && action.groupId !== target.pageGroup) {
                warnings.push(
                  `${prefix}.action.groupId: 与默认分组 "${target.pageGroup}" 不一致`,
                );
              }
            }
          }
          if (action.groupId !== undefined) {
            if (typeof action.groupId !== 'string' || !action.groupId.trim()) {
              errors.push(`${prefix}.action.groupId: 必须是非空字符串`);
            } else if (action.groupId === INTRANET_GROUP_ID) {
              errors.push(`${prefix}.action.groupId: 公开公告不得指向内网分组`);
            } else if (navIndex && !navIndex.groups.has(action.groupId)) {
              errors.push(
                `${prefix}.action.groupId: 在 src/data/navigation.json 中未找到分类 "${action.groupId}"`,
              );
            }
          }
          if (action.fallbackUrl !== undefined && !isSafePublicUrl(action.fallbackUrl)) {
            errors.push(`${prefix}.action.fallbackUrl: 必须是有效的公开 http/https 网址`);
          }
          checkPlainText(action.fallbackName, `${prefix}.action.fallbackName`, 60, errors, false);
        } else if (action.type === 'group') {
          if (typeof action.groupId !== 'string' || !action.groupId.trim()) {
            errors.push(`${prefix}.action.groupId: 必须指定分类 ID`);
          } else if (action.groupId === INTRANET_GROUP_ID) {
            errors.push(`${prefix}.action.groupId: 公开公告不得指向内网分组`);
          } else if (navIndex && !navIndex.groups.has(action.groupId)) {
            errors.push(
              `${prefix}.action.groupId: 在 src/data/navigation.json 中未找到分类 "${action.groupId}"`,
            );
          }
        } else if (action.type === 'url') {
          if (!isSafePublicUrl(action.url)) {
            errors.push(`${prefix}.action.url: 必须是有效的公开 http/https 网址`);
          }
        }
      }
    }
  });

  return { ok: errors.length === 0, errors, warnings };
}

export async function atomicWriteJson(targetPath, data) {
  const dir = path.dirname(targetPath);
  await mkdir(dir, { recursive: true });
  const tempPath = path.join(dir, `.announcements.${process.pid}.${Date.now()}.tmp`);
  const payload = JSON.stringify(data, null, 2) + '\n';
  let handle;
  try {
    handle = await open(tempPath, 'wx', 0o644);
    await handle.writeFile(payload, 'utf8');
    await handle.sync();
    await handle.close();
    handle = undefined;
    await rename(tempPath, targetPath);
  } catch (error) {
    if (handle) {
      try {
        await handle.close();
      } catch {
        // Ignore close failure during cleanup.
      }
    }
    try {
      await unlink(tempPath);
    } catch {
      // Ignore cleanup error if temp file was not created or already moved.
    }
    throw error;
  }
}

async function runCli() {
  const [command = 'validate', sourceArg, targetArg] = process.argv.slice(2);
  if (command !== 'validate' && command !== 'publish') {
    console.error('用法:');
    console.error('  node scripts/announcements.mjs validate [file]');
    console.error('  node scripts/announcements.mjs publish <source.json> [target.json]');
    process.exitCode = 1;
    return;
  }

  const sourcePath = path.resolve(
    sourceArg || (command === 'validate' ? DEFAULT_DATA_PATH : ''),
  );
  if (command === 'publish' && !sourceArg) {
    console.error('publish 需要提供待发布的 JSON 源文件路径');
    process.exitCode = 1;
    return;
  }

  let parsed;
  try {
    parsed = JSON.parse(await readFile(sourcePath, 'utf8'));
  } catch (error) {
    console.error(`无法读取或解析 JSON (${sourcePath}): ${error.message}`);
    process.exitCode = 1;
    return;
  }

  const navIndex = await loadNavigationIndex();
  const result = validateAnnouncementsData(parsed, navIndex);
  for (const warning of result.warnings) {
    console.warn(`warning: ${warning}`);
  }
  if (!result.ok) {
    console.error(`公告校验失败 (${sourcePath}):`);
    for (const err of result.errors) console.error(`  - ${err}`);
    process.exitCode = 1;
    return;
  }

  if (command === 'publish') {
    const targetPath = path.resolve(targetArg || DEFAULT_DATA_PATH);
    await atomicWriteJson(targetPath, parsed);
    console.log(`已校验并原子发布 ${parsed.items.length} 条公告 -> ${targetPath}`);
  } else {
    console.log(`公告校验通过: ${parsed.items.length} 条记录 (${sourcePath})`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runCli();
}
