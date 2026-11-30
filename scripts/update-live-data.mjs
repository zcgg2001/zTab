// Writes public/data/feeds.json and public/data/weather.json.
// GitHub Actions runs this every hour before building the site: node scripts/update-live-data.mjs
// A source that fails keeps the newest earlier copy, from the deployed site or the local file.
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const OUT_DIR = new URL('../public/data/', import.meta.url);
const SITE_DATA = 'https://ztab.505zc.me/data/';
const LIMIT = 50;
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
// weather.com.cn city code, province, city, latitude, longitude
const CITIES = [
  ['101010100', '北京', '北京', 39.9042, 116.4074],
  ['101020100', '上海', '上海', 31.2304, 121.4737],
  ['101030100', '天津', '天津', 39.0842, 117.201],
  ['101040100', '重庆', '重庆', 29.563, 106.5516],
  ['101280101', '广东', '广州', 23.1291, 113.2644],
  ['101280601', '广东', '深圳', 22.5431, 114.0579],
  ['101210101', '浙江', '杭州', 30.2741, 120.1551],
  ['101210401', '浙江', '宁波', 29.8683, 121.544],
  ['101190101', '江苏', '南京', 32.0603, 118.7969],
  ['101190401', '江苏', '苏州', 31.299, 120.5853],
  ['101200101', '湖北', '武汉', 30.5928, 114.3055],
  ['101270101', '四川', '成都', 30.5728, 104.0668],
  ['101110101', '陕西', '西安', 34.3416, 108.9398],
  ['101250101', '湖南', '长沙', 28.2282, 112.9388],
  ['101180101', '河南', '郑州', 34.7466, 113.6254],
  ['101120101', '山东', '济南', 36.6512, 117.1201],
  ['101120201', '山东', '青岛', 36.0671, 120.3826],
  ['101070101', '辽宁', '沈阳', 41.8057, 123.4315],
  ['101070201', '辽宁', '大连', 38.914, 121.6147],
  ['101050101', '黑龙江', '哈尔滨', 45.8038, 126.535],
  ['101060101', '吉林', '长春', 43.8171, 125.3235],
  ['101090101', '河北', '石家庄', 38.0428, 114.5149],
  ['101100101', '山西', '太原', 37.8706, 112.5489],
  ['101080101', '内蒙古', '呼和浩特', 40.8424, 111.749],
  ['101220101', '安徽', '合肥', 31.8206, 117.2272],
  ['101230101', '福建', '福州', 26.0745, 119.2965],
  ['101230201', '福建', '厦门', 24.4798, 118.0894],
  ['101240101', '江西', '南昌', 28.682, 115.8579],
  ['101300101', '广西', '南宁', 22.817, 108.3665],
  ['101310101', '海南', '海口', 20.044, 110.1999],
  ['101260101', '贵州', '贵阳', 26.647, 106.6302],
  ['101290101', '云南', '昆明', 25.0389, 102.7183],
  ['101140101', '西藏', '拉萨', 29.652, 91.1721],
  ['101160101', '甘肃', '兰州', 36.0611, 103.8343],
  ['101150101', '青海', '西宁', 36.6171, 101.7782],
  ['101170101', '宁夏', '银川', 38.4872, 106.2309],
  ['101130101', '新疆', '乌鲁木齐', 43.8256, 87.6168],
  ['101320101', '香港', '香港', 22.3193, 114.1694],
  ['101330101', '澳门', '澳门', 22.1987, 113.5439],
  ['101340101', '台湾', '台北', 25.033, 121.5654],
];

function warn(message) {
  console.log(process.env.GITHUB_ACTIONS ? `::warning::${message}` : `warning: ${message}`);
}
async function request(url, headers = {}) {
  const response = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'zh-CN,zh;q=0.9',
      ...headers,
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
function count(value) {
  const number = Number(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(number) && number > 0 ? Math.round(number) : undefined;
}
function entry(title, hot, url) {
  const text = String(title ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return text && url ? { title: text, ...(hot ? { hot } : {}), url } : null;
}

const channels = {
  async baidu() {
    const card = (await request('https://top.baidu.com/api/board?platform=pc&tab=realtime')).data
      .cards[0];
    const link = (x) => `https://www.baidu.com/s?wd=${encodeURIComponent(x.query || x.word)}`;
    const items = [...(card.topContent ?? []), ...card.content];
    return {
      items: items.map((x) => entry(x.word || x.query, count(x.hotScore), link(x))),
      hint: card.content[0]?.word,
    };
  },
  async weibo() {
    const json = await request('https://weibo.com/ajax/side/hotSearch', {
      Referer: 'https://weibo.com/',
      'X-Requested-With': 'XMLHttpRequest',
    });
    return {
      items: json.data.realtime
        .filter((x) => !x.is_ad)
        .map((x) =>
          entry(
            x.word,
            count(x.num),
            `https://s.weibo.com/weibo?q=${encodeURIComponent(`#${x.word}#`)}`,
          ),
        ),
    };
  },
  async bilibili() {
    const json = await request(
      'https://api.bilibili.com/x/web-interface/ranking/v2?rid=0&type=all',
      {
        Referer: 'https://www.bilibili.com/',
      },
    );
    return {
      items: json.data.list.map((x) =>
        entry(
          x.title,
          count(x.stat?.view),
          /^BV\w+$/.test(x.bvid) ? `https://www.bilibili.com/video/${x.bvid}` : '',
        ),
      ),
    };
  },
  async zhihu() {
    const json = await request('https://api.zhihu.com/topstory/hot-lists/total?limit=50');
    return {
      items: json.data.map((x) => {
        // The numeric target.id loses precision in JSON, so read the id from strings.
        const id =
          String(x.card_id ?? '').match(/^Q_(\d+)$/)?.[1] ??
          String(x.target?.url ?? '').match(/questions\/(\d+)/)?.[1];
        const heat = String(x.detail_text ?? '').match(/([\d.]+)\s*(万|亿)?/);
        const scale = heat?.[2] === '亿' ? 1e8 : heat?.[2] === '万' ? 1e4 : 1;
        return entry(
          x.target?.title,
          heat ? count(Number(heat[1]) * scale) : undefined,
          id ? `https://www.zhihu.com/question/${id}` : '',
        );
      }),
    };
  },
  async douyin() {
    const json = await request('https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/word/');
    return {
      items: json.word_list.map((x) =>
        entry(
          x.word,
          count(x.hot_value),
          `https://www.douyin.com/search/${encodeURIComponent(x.word)}`,
        ),
      ),
    };
  },
  async toutiao() {
    const json = await request('https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc');
    return {
      items: json.data.map((x) =>
        entry(
          x.Title,
          count(x.HotValue),
          /^\d+$/.test(x.ClusterIdStr) ? `https://www.toutiao.com/trending/${x.ClusterIdStr}/` : '',
        ),
      ),
    };
  },
};

async function fetchWeather(updatedAt) {
  const query = (extra) =>
    `latitude=${CITIES.map((c) => c[3]).join(',')}&longitude=${CITIES.map((c) => c[4]).join(',')}` +
    `&timezone=Asia%2FShanghai&${extra}`;
  const forecast = await request(
    `https://api.open-meteo.com/v1/forecast?${query(
      'current=temperature_2m,relative_humidity_2m,weather_code' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=7',
    )}`,
  );
  let air = [];
  try {
    air = await request(
      `https://air-quality-api.open-meteo.com/v1/air-quality?${query('current=pm2_5')}`,
    );
  } catch (error) {
    warn(`air quality: ${error.cause?.code || error.message}`);
  }
  if (!Array.isArray(forecast) || forecast.length !== CITIES.length)
    throw new Error('unexpected forecast response');
  const finite = (value) => {
    if (!Number.isFinite(value)) throw new Error('missing forecast value');
    return value;
  };
  return {
    updatedAt,
    cities: CITIES.map(([id, province, name], i) => {
      const { current, daily } = forecast[i];
      const pm25 = Array.isArray(air) ? air[i]?.current?.pm2_5 : undefined;
      return {
        id,
        province,
        name,
        current: {
          temp: Math.round(finite(current.temperature_2m) * 10) / 10,
          humidity: Math.round(finite(current.relative_humidity_2m)),
          code: finite(current.weather_code),
          ...(Number.isFinite(pm25) ? { pm25: Math.round(pm25) } : {}),
        },
        daily: daily.time.map((date, d) => ({
          date,
          code: finite(daily.weather_code[d]),
          max: Math.round(finite(daily.temperature_2m_max[d])),
          min: Math.round(finite(daily.temperature_2m_min[d])),
        })),
      };
    }),
  };
}

async function earlierCopies(name) {
  const copies = [];
  try {
    copies.push(JSON.parse(await readFile(new URL(name, OUT_DIR), 'utf8')));
  } catch {
    // No local copy yet.
  }
  try {
    const response = await fetch(SITE_DATA + name, { signal: AbortSignal.timeout(15000) });
    if (response.ok) copies.push(await response.json());
  } catch {
    // The deployed site is unreachable or does not have this file yet.
  }
  return copies;
}
const newest = (items) =>
  items
    .filter((x) => typeof x?.updatedAt === 'string')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

const updatedAt = new Date().toISOString();
await mkdir(OUT_DIR, { recursive: true });
const [oldFeeds, oldWeather] = await Promise.all([
  earlierCopies('feeds.json'),
  earlierCopies('weather.json'),
]);

const feeds = { updatedAt, channels: {} };
const results = await Promise.allSettled(Object.values(channels).map((load) => load()));
Object.keys(channels).forEach((name, i) => {
  const result = results[i];
  const items =
    result.status === 'fulfilled' ? result.value.items.filter(Boolean).slice(0, LIMIT) : [];
  if (items.length >= 5) {
    feeds.channels[name] = { updatedAt, items };
    if (result.value.hint) feeds.hint = result.value.hint;
    console.log(`${name}: ${items.length} items`);
    return;
  }
  const reason = result.status === 'rejected' ? result.reason?.message : `${items.length} items`;
  const previous = newest(oldFeeds.map((copy) => copy?.channels?.[name]));
  if (previous) feeds.channels[name] = previous;
  warn(
    `${name}: ${reason}; ${previous ? `kept data from ${previous.updatedAt}` : 'no earlier data'}`,
  );
});
if (!feeds.hint && feeds.channels.baidu) {
  feeds.hint = newest(oldFeeds.filter((copy) => copy?.hint && copy.channels?.baidu))?.hint;
}
await writeFile(new URL('feeds.json', OUT_DIR), JSON.stringify(feeds) + '\n');

try {
  const weather = await fetchWeather(updatedAt);
  await writeFile(new URL('weather.json', OUT_DIR), JSON.stringify(weather) + '\n');
  console.log(`weather: ${weather.cities.length} cities`);
} catch (error) {
  const previous = newest(oldWeather);
  if (previous) await writeFile(new URL('weather.json', OUT_DIR), JSON.stringify(previous) + '\n');
  warn(
    `weather: ${error.cause?.code || error.message}; ${previous ? `kept ${previous.updatedAt}` : 'no data'}`,
  );
}
