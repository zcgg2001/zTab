// Trending lists and weather are generated hourly by scripts/update-live-data.mjs.
import { computed, ref } from 'vue';
import { DEFAULT_CITY, now, safeUrl, state } from './state';

export interface Headline {
  title: string;
  hot?: number;
  url: string;
}
export interface Channel {
  updatedAt: string;
  items: Headline[];
}
export interface Feeds {
  updatedAt: string;
  hint?: string;
  channels: Record<string, Channel | undefined>;
}
export interface DayForecast {
  date: string;
  code: number;
  max: number;
  min: number;
}
export interface CityWeather {
  id: string;
  province: string;
  name: string;
  current: { temp: number; humidity: number; code: number; pm25?: number };
  daily: DayForecast[];
}
export interface Weather {
  updatedAt: string;
  cities: CityWeather[];
}

export const feeds = ref<Feeds | null>(null);
export const weather = ref<Weather | null>(null);
export const liveFailed = ref(false);
const REFRESH = 30 * 60 * 1000;
let lastLoad = 0;

async function load<T>(name: string): Promise<T | null> {
  try {
    const response = await fetch(`/data/${name}.json`, { cache: 'no-cache' });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}
function cleanFeeds(data: Feeds | null): Feeds | null {
  if (!data || typeof data.updatedAt !== 'string' || !data.channels) return null;
  const channels: Feeds['channels'] = {};
  for (const [name, channel] of Object.entries(data.channels)) {
    if (!channel || !Array.isArray(channel.items)) continue;
    channels[name] = {
      updatedAt: String(channel.updatedAt),
      items: channel.items.filter((x) => typeof x?.title === 'string' && safeUrl(x.url)),
    };
  }
  return { ...data, channels };
}
export async function refreshLiveData() {
  lastLoad = Date.now();
  const [nextFeeds, nextWeather] = await Promise.all([
    load<Feeds>('feeds'),
    load<Weather>('weather'),
  ]);
  const cleaned = cleanFeeds(nextFeeds);
  if (cleaned) feeds.value = cleaned;
  if (nextWeather && Array.isArray(nextWeather.cities)) weather.value = nextWeather;
  liveFailed.value = !feeds.value && !weather.value;
}
export function startLiveData() {
  void refreshLiveData();
  const timer = setInterval(refreshLiveData, REFRESH);
  const onVisible = () => {
    if (document.visibilityState === 'visible' && Date.now() - lastLoad > REFRESH) {
      void refreshLiveData();
    }
  };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** Data older than this many hours is labelled as not current. */
export function isStale(iso: string | undefined, hours = 12) {
  const time = iso ? Date.parse(iso) : NaN;
  return !Number.isFinite(time) || now.value.getTime() - time > hours * 3600000;
}
export function updatedLabel(iso: string | undefined) {
  const time = iso ? new Date(iso) : null;
  if (!time || Number.isNaN(time.getTime())) return '';
  const clock = time.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return time.toDateString() === now.value.toDateString()
    ? `今天 ${clock}`
    : `${time.getMonth() + 1}月${time.getDate()}日 ${clock}`;
}

export const cityWeather = computed(() => {
  const cities = weather.value?.cities || [];
  return (
    cities.find((x) => x.id === state.preferences.city) ||
    cities.find((x) => x.id === DEFAULT_CITY) ||
    cities[0] ||
    null
  );
});
export const cityLabel = (city: CityWeather | null) =>
  city ? `${city.province} · ${city.name}` : '天气';

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
/** Forecast days from today onward, with labels such as 今天、明天、周五. */
export const forecast = computed(() => {
  const today = localDate(now.value);
  const tomorrow = localDate(
    new Date(now.value.getFullYear(), now.value.getMonth(), now.value.getDate() + 1),
  );
  return (cityWeather.value?.daily || [])
    .filter((day) => day.date >= today)
    .map((day) => {
      const [y, m, d] = day.date.split('-').map(Number);
      const week = '日一二三四五六'[new Date(y, m - 1, d).getDay()];
      const label = day.date === today ? '今天' : day.date === tomorrow ? '明天' : `周${week}`;
      return { ...day, label, week: `星期${week}` };
    });
});

const WEATHER: [number[], string, string][] = [
  [[0], '晴', 'sun'],
  [[1], '晴间多云', 'cloud'],
  [[2], '多云', 'cloud'],
  [[3], '阴', 'overcast'],
  [[45], '雾', 'fog'],
  [[48], '雾凇', 'fog'],
  [[51, 53, 55], '毛毛雨', 'rain'],
  [[56, 57], '冻毛毛雨', 'rain'],
  [[61], '小雨', 'rain'],
  [[63], '中雨', 'rain'],
  [[65], '大雨', 'rain'],
  [[66, 67], '冻雨', 'rain'],
  [[71], '小雪', 'snow'],
  [[73], '中雪', 'snow'],
  [[75], '大雪', 'snow'],
  [[77], '雪粒', 'snow'],
  [[80, 81], '阵雨', 'rain'],
  [[82], '强阵雨', 'rain'],
  [[85, 86], '阵雪', 'snow'],
  [[95], '雷阵雨', 'thunder'],
  [[96, 99], '雷阵雨伴冰雹', 'thunder'],
];
/** Chinese description and icon name for a WMO weather code. */
export function describeWeather(code: number) {
  const match = WEATHER.find(([codes]) => codes.includes(code));
  return { text: match?.[1] || '未知', icon: match?.[2] || 'cloud' };
}
// China's PM2.5 breakpoints (HJ 633-2012).
const AIR: [number, string, string][] = [
  [35, '优', '空气质量令人满意，基本无空气污染。'],
  [75, '良', '空气质量可接受，但某些污染物可能对极少数异常敏感人群健康有较弱影响。'],
  [115, '轻度污染', '易感人群症状有轻度加剧，健康人群出现刺激症状，建议减少长时间户外锻炼。'],
  [150, '中度污染', '易感人群症状进一步加剧，可能对健康人群心脏、呼吸系统有影响。'],
  [250, '重度污染', '心脏病和肺病患者症状显著加剧，建议停留在室内，减少户外活动。'],
  [Infinity, '严重污染', '健康人群运动耐受力降低，建议避免户外活动。'],
];
export function describeAir(pm25: number | undefined) {
  if (pm25 === undefined) return null;
  const [, level, tips] = AIR.find(([limit]) => pm25 <= limit)!;
  return { level, tips };
}
