<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ClipboardList,
  Eye,
  Feather,
  LocateFixed,
  Sparkles,
  Image,
  ArrowLeftRight,
} from 'lucide-vue-next';
import theme from '../data/theme.json';
import { lunarToday, now, state, timerLabel } from '../state';
import {
  cityLabel,
  cityWeather,
  describeWeather,
  feeds,
  feedsLoading,
  forecast,
  isStale,
  offline,
  refreshFeeds,
  refreshWeather,
  todayForecast as today,
  updatedLabel,
  weather,
  weatherLoading,
} from '../live';
import WeatherIcon from './WeatherIcon.vue';
import type { Bookmark } from '../types';
import RecentOpenedWidget from './widgets/RecentOpenedWidget.vue';
import IntranetStatusWidget from './widgets/IntranetStatusWidget.vue';
const props = defineProps<{ item: Bookmark; editing?: boolean }>();
const emit = defineEmits<{
  activate: [];
  edit: [item: Bookmark];
  remove: [item: Bookmark];
}>();
const channel = ref('baidu');
const channels = [
  { id: 'baidu', name: '百度', url: 'https://top.baidu.com/board?tab=realtime' },
  { id: 'weibo', name: '微博', url: 'https://s.weibo.com/top/summary' },
  { id: 'bilibili', name: '哔站', url: 'https://www.bilibili.com/v/popular/rank/all' },
  { id: 'zhihu', name: '知乎', url: 'https://www.zhihu.com/hot' },
  { id: 'douyin', name: '抖音', url: 'https://www.douyin.com/hot' },
  { id: 'toutiao', name: '头条', url: 'https://www.toutiao.com/' },
];
const current = computed(() => channels.find((x) => x.id === channel.value)!);
const channelData = computed(() => feeds.value?.channels[channel.value]);
const headlines = computed(() => channelData.value?.items || []);
const dayOfYear = computed(() =>
  Math.floor(
    (Date.UTC(now.value.getFullYear(), now.value.getMonth(), now.value.getDate()) -
      Date.UTC(now.value.getFullYear(), 0, 0)) /
      86400000,
  ),
);
const nextDays = computed(() => forecast.value.filter((day) => day !== today.value).slice(0, 5));
const weatherTitle = computed(() => {
  const updated = updatedLabel(weather.value?.updatedAt);
  if (!updated) return '点击查看天气详情';
  return `天气更新于 ${updated}${isStale(weather.value?.updatedAt) ? '（数据较旧）' : ''}，点击查看详情`;
});
function openWeather() {
  if (!cityWeather.value && !offline.value && !weatherLoading.value) void refreshWeather();
  emit('activate');
}
const todos = computed(() => state.todos.filter((x) => !x.done).slice(0, 3));
const hot = (value: number | undefined) => (value ? `${(value / 10000).toFixed(1)}万` : '');
</script>

<template>
  <RecentOpenedWidget
    v-if="item.name_en === 'recentOpened'"
    :editing="props.editing"
    @edit="emit('edit', item)"
    @remove="emit('remove', item)"
  />
  <IntranetStatusWidget
    v-else-if="item.name_en === 'intranetStatus'"
    :editing="props.editing"
    @edit="emit('edit', item)"
    @remove="emit('remove', item)"
  />
  <div
    v-else-if="item.name_en === 'topSearch'"
    class="widget hot-widget"
    :style="{ backgroundImage: `url(${theme.hotBackground})` }"
  >
    <div class="hot-tabs" role="group" aria-label="热搜平台">
      <button
        v-for="c in channels"
        :key="c.id"
        :aria-pressed="channel === c.id"
        :class="{ selected: channel === c.id }"
        :title="
          feeds?.channels[c.id]
            ? `${c.name}热榜 · 更新于 ${updatedLabel(feeds.channels[c.id]!.updatedAt)}`
            : `${c.name}热榜`
        "
        @click="channel = c.id"
      >
        {{ c.name }}
      </button>
    </div>
    <ol v-if="headlines.length" class="hot-list">
      <li v-if="offline || isStale(channelData?.updatedAt)" class="hot-stale">
        {{ offline ? '离线榜单' : '榜单' }}更新于 {{ updatedLabel(channelData?.updatedAt) }}
      </li>
      <li v-for="(entry, index) in headlines" :key="`${index}-${entry.url}`">
        <span class="hot-rank" :class="`rank-${index + 1}`">{{ index + 1 }}</span
        ><a :href="entry.url" target="_blank" rel="noopener noreferrer" :title="entry.title">{{
          entry.title
        }}</a
        ><span v-if="entry.hot" class="hot-count">{{ hot(entry.hot) }}</span>
      </li>
    </ol>
    <div v-else class="hot-empty" role="status">
      {{ feedsLoading ? '正在加载榜单…' : offline ? '离线，暂无缓存榜单' : '暂无榜单数据' }}
      <button v-if="!offline && !feedsLoading" @click="refreshFeeds">重新加载</button>
      <a v-if="!offline" :href="current.url" target="_blank" rel="noopener noreferrer"
        >查看{{ current.name }}热榜 ↗</a
      >
    </div>
  </div>
  <button
    v-else-if="item.name_en === 'weather'"
    class="widget weather-widget"
    :title="weatherTitle"
    @click="openWeather"
  >
    <template v-if="cityWeather && today">
      <div class="weather-city">
        {{ cityLabel(cityWeather) }} <LocateFixed :size="12" />
        <span v-if="offline || isStale(weather?.updatedAt)">{{ offline ? '离线' : '数据较旧' }} · {{ updatedLabel(weather?.updatedAt) }}</span>
      </div>
      <div class="weather-now">
        <strong>{{ Math.round(cityWeather.current.temp) }}°</strong>
        <div class="weather-high">
          <WeatherIcon :type="describeWeather(cityWeather.current.code).icon" :size="32" /><span
            >最高{{ today.max }}°C ～ 最低{{ today.min }}°C</span
          >
        </div>
      </div>
      <div class="weather-forecast">
        <div v-for="day in nextDays" :key="day.date">
          <span>{{ day.label }}</span
          ><WeatherIcon :type="describeWeather(day.code).icon" :size="24" /><span
            >{{ day.max }}° {{ day.min }}°</span
          >
        </div>
      </div>
    </template>
    <div v-else-if="cityWeather" class="weather-empty">
      <strong>{{ cityLabel(cityWeather) }}</strong>
      <span>{{ forecast.length ? '暂无今天的预报' : '预报已过期' }} · {{ updatedLabel(weather?.updatedAt) }} 更新</span>
      <span>{{ offline ? '联网后自动刷新' : '查看天气详情' }}</span>
    </div>
    <div v-else class="weather-empty">
      {{ weatherLoading ? '正在加载天气…' : offline ? '离线，暂无缓存天气' : '暂时无法获取天气，点击重试' }}
    </div>
  </button>
  <button
    v-else-if="item.name_en === 'pomodoro'"
    class="widget pomodoro-widget"
    @click="emit('activate')"
  >
    <div class="pomodoro-info">
      <b>番茄钟</b>
      <div>
        <strong>{{ state.timer.count }}</strong
        ><span> 个番茄</span>
      </div>
      <span class="pomodoro-status">{{
        state.timer.endAt
          ? '专注中'
          : state.timer.remaining < state.timer.duration * 60
            ? '已暂停'
            : '待开始'
      }}</span
      ><small>POMODORO TIMER</small>
    </div>
    <div class="pomodoro-clock">
      <span>{{ timerLabel }}</span>
    </div>
  </button>
  <button
    v-else-if="item.name_en === 'ai'"
    class="widget ai-widget"
    aria-label="打开 AI 助手"
    aria-haspopup="dialog"
    @click="emit('activate')"
  >
    <div class="ai-heading">
      <b>AI助手</b><img v-if="theme.aiIcon" :src="theme.aiIcon" alt="" /><Sparkles
        v-else
        :size="21"
      />
    </div>
    <div class="ai-message">写周报，写方案，做攻略，起名字...</div>
  </button>
  <button
    v-else-if="item.name_en === 'todo'"
    class="widget todo-widget"
    :style="{ backgroundImage: `url(${theme.todoBackground})` }"
    @click="emit('activate')"
  >
    <b><ClipboardList :size="16" /> 待办</b>
    <div v-if="!todos.length" class="todo-empty"><span>暂无待办事项</span></div>
    <ul v-else class="todo-preview">
      <li v-for="todo in todos" :key="todo.id">○ {{ todo.text }}</li>
    </ul>
  </button>
  <button
    v-else-if="item.name_en === 'noteApp'"
    class="widget note-widget"
    @click="emit('activate')"
  >
    <div class="note-heading"><Feather :size="20" /><b>记事本</b><Eye :size="17" /></div>
    <p>{{ state.note }}</p>
  </button>
  <button
    v-else-if="item.name_en === 'calendar'"
    class="widget calendar-widget"
    @click="emit('activate')"
  >
    <div class="calendar-month">{{ now.getFullYear() }}年{{ now.getMonth() + 1 }}月</div>
    <strong>{{ now.getDate() }}</strong
    ><span
      >第{{ dayOfYear }}天 第{{
        Math.ceil((dayOfYear + new Date(now.getFullYear(), 0, 1).getDay()) / 7)
      }}周</span
    >
    <p>{{ lunarToday.label }} 周{{ '日一二三四五六'[now.getDay()] }}</p>
  </button>
  <button v-else-if="item.name_en === 'food'" class="widget food-widget" @click="emit('activate')">
    <b>今天吃什么？</b><span class="food-illustration">🍜</span><span class="food-start">开始</span>
  </button>
  <button v-else-if="item.name_en === 'muyu'" class="widget wood-widget" @click="emit('activate')">
    <img :src="theme.wood || item.src" alt="电子木鱼" /><span>心静 · 自然安</span>
  </button>
  <button v-else class="widget utility-widget" @click="emit('activate')">
    <Image v-if="item.name_en === 'imageConversion'" :size="42" /><ArrowLeftRight
      v-else
      :size="32"
    /><span>{{ item.name }}</span>
  </button>
</template>
