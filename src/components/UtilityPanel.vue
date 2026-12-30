<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import {
  Play,
  Pause,
  RotateCcw,
  Plus,
  Trash2,
  Check,
  ExternalLink,
  Download,
  ImagePlus,
  ChevronLeft,
  ChevronRight,
  NotebookPen,
  ListChecks,
  MapPinned,
  Lightbulb,
  Languages,
  ScrollText,
  FilePenLine,
  BookOpen,
  Copy,
  SlidersHorizontal,
} from 'lucide-vue-next';
import { activeSite, aiDraft, chatGptUrl, draftInMemory } from '../ai';
import { lunarDayName, toLunar } from '../lunar';
import { state, now, timerLabel, toggleTimer, resetTimer, notify, openLink } from '../state';
import {
  cityLabel,
  cityWeather,
  describeAir,
  describeWeather,
  forecast,
  isStale,
  offline,
  refreshWeather,
  todayForecast,
  updatedLabel,
  weather,
  weatherLoading,
} from '../live';
import theme from '../data/theme.json';
import WeatherIcon from './WeatherIcon.vue';
import AiShortcuts from './AiShortcuts.vue';
const props = defineProps<{ kind: string }>();
defineEmits<{ manageSites: [] }>();
const todoInput = ref('');
function addTodo() {
  const text = todoInput.value.trim();
  if (text) {
    state.todos.push({ id: crypto.randomUUID(), text, done: false });
    todoInput.value = '';
  }
}
const food = ref('今天吃什么？');
const meals = [
  '番茄鸡蛋面',
  '牛肉饭',
  '馄饨',
  '饺子',
  '寿司',
  '麻辣烫',
  '炒饭',
  '三明治',
  '清蒸鱼',
  '重庆小面',
  '煲仔饭',
  '蔬菜沙拉',
  '烤肉饭',
  '螺蛳粉',
  '小笼包',
  '咖喱鸡饭',
];
function chooseFood() {
  food.value = meals[Math.floor(Math.random() * meals.length)];
}
const monthOffset = ref(0);
const calendarDate = computed(
  () => new Date(now.value.getFullYear(), now.value.getMonth() + monthOffset.value, 1),
);
const calendarDays = computed(() => {
  const d = calendarDate.value;
  const start = new Date(d.getFullYear(), d.getMonth(), 1).getDay();
  const days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return [...Array(start).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
});
function lunarDay(day: number) {
  const date = toLunar(calendarDate.value.getFullYear(), calendarDate.value.getMonth() + 1, day);
  return date ? lunarDayName(date.day) : '';
}
const air = computed(() => describeAir(cityWeather.value?.current.pm25));
const cities = computed(() => weather.value?.cities || []);
const amount = ref('');
const uppercase = computed(() => {
  const text = amount.value.trim();
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(text))
    return text ? '请输入不超过 12 位、最多两位小数的非负金额' : '';
  const digits = '零壹贰叁肆伍陆柒捌玖',
    units = ['', '拾', '佰', '仟'],
    groups = ['', '万', '亿'];
  const [whole, decimal = ''] = text.split('.');
  let n = Number(whole),
    result = '',
    pendingZero = false;
  const chunks: number[] = [];
  while (n > 0) {
    chunks.push(n % 10000);
    n = Math.floor(n / 10000);
  }
  for (let index = chunks.length - 1; index >= 0; index--) {
    const chunk = chunks[index];
    if (!chunk) {
      if (result) pendingZero = true;
      continue;
    }
    if (result && (pendingZero || chunk < 1000)) result += '零';
    pendingZero = false;
    let part = '',
      zero = false;
    for (let power = 3; power >= 0; power--) {
      const digit = Math.floor(chunk / 10 ** power) % 10;
      if (digit) {
        if (zero && part) part += '零';
        part += digits[digit] + units[power];
        zero = false;
      } else if (part) zero = true;
    }
    result += part + groups[index];
  }
  result = (result || '零') + '元';
  const jiao = Number(decimal[0] || 0),
    fen = Number(decimal[1] || 0);
  return (
    result +
    (jiao ? digits[jiao] + '角' : '') +
    (fen ? (!jiao && Number(whole) > 0 ? '零' : '') + digits[fen] + '分' : '') +
    (!jiao && !fen ? '整' : '')
  );
});
function copyAmount() {
  navigator.clipboard
    .writeText(uppercase.value)
    .then(() => notify('已复制大写金额'))
    .catch(() => notify('复制失败，请手动选择文字复制'));
}
const imageFile = ref<File | null>(null);
const imageFormat = ref('image/png');
const converting = ref(false);
async function convertImage() {
  if (!imageFile.value) return;
  converting.value = true;
  const url = URL.createObjectURL(imageFile.value);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (image.width * image.height > 40000000)
      throw new Error('图片尺寸过大，请选择 4000 万像素以内的图片');
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    if (imageFormat.value === 'image/jpeg') {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(image, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, imageFormat.value, 0.92),
    );
    if (!blob) throw new Error('当前浏览器不支持转换成此格式');
    const converted = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = converted;
    a.download =
      imageFile.value.name.replace(/\.[^.]+$/, '') + '.' + imageFormat.value.split('/')[1];
    a.click();
    setTimeout(() => URL.revokeObjectURL(converted), 1000);
    notify('图片已转换并下载');
  } catch (error) {
    notify(error instanceof Error ? error.message : '图片转换失败');
  } finally {
    URL.revokeObjectURL(url);
    converting.value = false;
  }
}
function pickImage(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) imageFile.value = file;
}
const promptInput = ref<HTMLTextAreaElement>();
const manualCopy = ref<HTMLTextAreaElement>();
const copyBlocked = ref(false);
const busy = ref(false);
const promptIdeas = [
  { label: '论文润色', icon: FilePenLine, text: '请润色以下学术文本，保持原意、术语和数据不变，列出主要修改及理由。' },
  { label: '文献总结', icon: BookOpen, text: '请根据以下文献总结研究问题、方法、主要发现与局限，不补充原文未提供的信息。' },
  { label: '中英互译', icon: Languages, text: '请将以下内容在中英文之间翻译，保留段落结构、专业术语和引文标记。' },
  { label: '写作提纲', icon: ScrollText, text: '请根据以下主题和材料拟写分层提纲，列出各节的核心论点和需要补充的证据。' },
  { label: '写周报', icon: NotebookPen, text: '请把下面的工作记录整理成周报，分为本周进展、遇到的问题和下周计划。\n' },
  { label: '写方案', icon: ListChecks, text: '请根据以下需求写一份方案，列出目标、实施步骤和时间安排。\n' },
  { label: '做攻略', icon: MapPinned, text: '请根据以下目的地、天数和预算安排行程，包含交通和用餐建议。\n' },
  { label: '起名字', icon: Lightbulb, text: '请根据下面的描述想出五个名字，并分别说明寓意。\n' },
];
const question = computed(() => [aiDraft.value.instruction.trim(), aiDraft.value.body.trim()].filter(Boolean).join('\n\n'));
const useClipboard = computed(() => activeSite.value.url !== chatGptUrl || question.value.length > 1500);
const primaryLabel = computed(() => {
  if (!aiDraft.value.body.trim()) return `打开 ${activeSite.value.name}`;
  return useClipboard.value ? `复制并打开 ${activeSite.value.name}` : '在 ChatGPT 中继续';
});
onMounted(() => {
  if (props.kind === 'ai' && matchMedia('(pointer: fine)').matches) promptInput.value?.focus();
});
function applyPrompt(idea: typeof promptIdeas[number]) {
  const toggleOff = aiDraft.value.template === idea.label;
  aiDraft.value.template = toggleOff ? '' : idea.label;
  aiDraft.value.instruction = toggleOff ? '' : idea.text.trim();
  promptInput.value?.focus();
}
async function continueWithAi(copyOnly = false) {
  if (busy.value) return;
  const url = activeSite.value.url;
  if (!aiDraft.value.body.trim()) {
    if (!copyOnly) openLink(url);
    return;
  }
  if (!copyOnly && !useClipboard.value) {
    openLink(`${chatGptUrl}?q=${encodeURIComponent(question.value)}`);
    return;
  }
  busy.value = true;
  try {
    await navigator.clipboard.writeText(question.value);
    copyBlocked.value = false;
    notify(copyOnly ? '已复制完整问题' : '已复制问题，请在助手中粘贴');
    if (!copyOnly) openLink(url);
  } catch {
    copyBlocked.value = true;
    await nextTick();
    manualCopy.value?.select();
  } finally {
    busy.value = false;
  }
}
function submitShortcut(event: KeyboardEvent) {
  if (event.isComposing || !(event.ctrlKey || event.metaKey)) return;
  event.preventDefault();
  if (!event.repeat) void continueWithAi();
}
</script>

<template>
  <div v-if="kind === 'todo'" class="todo-panel">
    <p class="muted">{{ state.todos.filter((x) => !x.done).length }} 项待完成 · 给每一天一点秩序</p>
    <form class="inline-form" @submit.prevent="addTodo">
      <input
        v-model="todoInput"
        aria-label="新的待办事项"
        placeholder="添加一件要做的事…"
        maxlength="200"
        autofocus
      /><button class="primary-button" :disabled="!todoInput.trim()" aria-label="添加待办">
        <Plus :size="18" />
      </button>
    </form>
    <div v-if="!state.todos.length" class="empty-state">
      <Check :size="36" />
      <p>暂时没有待办，享受轻松的一刻。</p>
    </div>
    <ul class="todo-list">
      <li v-for="todo in state.todos" :key="todo.id">
        <label :class="{ done: todo.done }"
          ><input v-model="todo.done" type="checkbox" />{{ todo.text }}</label
        ><button
          class="icon-button"
          :aria-label="`删除待办：${todo.text}`"
          @click="state.todos = state.todos.filter((x) => x.id !== todo.id)"
        >
          <Trash2 :size="16" />
        </button>
      </li>
    </ul>
  </div>
  <div v-else-if="kind === 'noteApp'" class="note-panel">
    <textarea
      v-model="state.note"
      aria-label="笔记内容"
      placeholder="在这里写下想法、灵感，或今天的小事…"
      autofocus
    />
    <div class="note-status">
      <span>自动保存到本机</span><span>{{ state.note.length }} 字</span>
    </div>
  </div>
  <div v-else-if="kind === 'pomodoro'" class="timer-panel">
    <p class="muted">一次只做一件事，把专注留给当下。</p>
    <div class="large-timer" :class="{ running: state.timer.endAt }">{{ timerLabel }}</div>
    <p>今天已完成 {{ state.timer.count }} 个番茄</p>
    <div class="button-row centered">
      <button class="secondary-button" aria-label="重置番茄钟" @click="resetTimer">
        <RotateCcw :size="18" /></button
      ><button class="primary-button" @click="toggleTimer">
        <Pause v-if="state.timer.endAt" :size="18" /><Play v-else :size="18" />{{
          state.timer.endAt ? '暂停专注' : '开始专注'
        }}
      </button>
    </div>
    <label class="timer-duration"
      >专注时长
      <select
        v-model.number="state.timer.duration"
        :disabled="!!state.timer.endAt"
        @change="resetTimer"
      >
        <option :value="15">15 分钟</option>
        <option :value="25">25 分钟</option>
        <option :value="45">45 分钟</option>
        <option :value="60">60 分钟</option>
      </select></label
    >
  </div>
  <div v-else-if="kind === 'calendar'" class="calendar-panel">
    <div class="calendar-toolbar">
      <button class="icon-button" aria-label="上个月" @click="monthOffset--">
        <ChevronLeft :size="20" />
      </button>
      <h3>{{ calendarDate.getFullYear() }}年 {{ calendarDate.getMonth() + 1 }}月</h3>
      <button class="icon-button" aria-label="下个月" @click="monthOffset++">
        <ChevronRight :size="20" />
      </button>
    </div>
    <div class="calendar-grid">
      <b v-for="label in ['日', '一', '二', '三', '四', '五', '六']" :key="label">{{ label }}</b>
      <div
        v-for="(day, i) in calendarDays"
        :key="i"
        :class="{ today: day === now.getDate() && monthOffset === 0 }"
      >
        <template v-if="day"
          ><strong>{{ day }}</strong
          ><small>{{ lunarDay(day) }}</small></template
        >
      </div>
    </div>
    <button class="secondary-button" @click="monthOffset = 0">回到今天</button>
  </div>
  <div v-else-if="kind === 'weather'" class="weather-panel">
    <template v-if="cityWeather">
      <div class="weather-toolbar">
        <p class="muted">
          更新于 {{ updatedLabel(weather?.updatedAt)
          }}<span v-if="offline" class="stale-note"> · 离线</span><span v-else-if="isStale(weather?.updatedAt)" class="stale-note"> · 数据较旧</span>
        </p>
        <label class="weather-city-select"
          ><span class="sr-only">选择城市</span
          ><select :value="cityWeather.id" aria-label="选择城市" @change="state.preferences.city = ($event.target as HTMLSelectElement).value">
            <option v-for="city in cities" :key="city.id" :value="city.id">
              {{ cityLabel(city) }}
            </option>
          </select></label
        >
      </div>
      <div v-if="todayForecast" class="weather-details">
        <WeatherIcon :type="describeWeather(cityWeather.current.code).icon" :size="72" /><strong
          >{{ Math.round(cityWeather.current.temp) }}°</strong
        >
        <div>
          {{ cityWeather.name }} · {{ describeWeather(cityWeather.current.code).text }}<br /><small
            >湿度 {{ cityWeather.current.humidity }}%<template v-if="air">
              · PM2.5 {{ cityWeather.current.pm25 }} · 空气{{ air.level }}</template
            ></small
          >
        </div>
      </div>
      <p v-else class="weather-expired" role="status">暂无今天的预报。{{ offline ? '联网后自动刷新。' : '请稍后重试。' }}</p>
      <p v-if="todayForecast && air" class="body-copy">{{ air.tips }}</p>
      <div v-if="forecast.length" class="forecast-detail">
        <div v-for="day in forecast.slice(0, 6)" :key="day.date" :title="describeWeather(day.code).text">
          <span>{{ day.label === '今天' || day.label === '明天' ? day.label : day.week }}</span
          ><WeatherIcon :type="describeWeather(day.code).icon" /><span
            >{{ day.max }}° / {{ day.min }}°</span
          >
        </div>
      </div>
      <div v-if="!offline" class="button-row">
        <button v-if="!todayForecast || isStale(weather?.updatedAt)" class="secondary-button" :disabled="weatherLoading" @click="refreshWeather">
          {{ weatherLoading ? '加载中…' : '重新加载' }}
        </button>
        <a
          class="primary-button"
          :href="`https://www.weather.com.cn/weather/${cityWeather.id}.shtml`"
          target="_blank"
          rel="noopener noreferrer"
          >查看中国天气网预报 <ExternalLink :size="15"
        /></a>
      </div>
      <p class="hint">
        天气数据：<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer"
          >Open-Meteo.com</a
        >（CC BY 4.0），每小时更新。
      </p>
    </template>
    <template v-else>
      <p class="muted" role="status">{{ weatherLoading ? '正在加载天气…' : offline ? '暂无缓存天气，联网后自动刷新。' : '暂时无法获取天气，请稍后再试。' }}</p>
      <button v-if="!offline && !weatherLoading" class="secondary-button" @click="refreshWeather">重新加载</button>
    </template>
  </div>
  <div v-else-if="kind === 'ai'" class="ai-panel" @keydown.enter="submitShortcut">
    <div class="ai-ideas" role="group" aria-label="选择提问模板">
      <button
        v-for="idea in promptIdeas"
        :key="idea.label"
        :aria-pressed="aiDraft.template === idea.label"
        @click="applyPrompt(idea)"
      >
        <component :is="idea.icon" :size="16" aria-hidden="true" />{{ idea.label }}
      </button>
    </div>
    <div class="ai-editor">
      <textarea v-if="aiDraft.template" v-model="aiDraft.instruction" class="ai-instruction"
        rows="2" aria-label="模板指令" placeholder="输入模板指令" />
      <textarea
        ref="promptInput"
        v-model="aiDraft.body"
        aria-label="想问 AI 的问题"
        :placeholder="aiDraft.template ? '输入或粘贴需要处理的内容…' : '今天想聊些什么？'"
      />
      <div class="ai-draft-line">
        <span>{{ aiDraft.body ? (draftInMemory ? '刷新后草稿将丢失' : '草稿仅保留在本标签页') : 'Ctrl / ⌘ + Enter 继续' }}</span>
        <button v-if="aiDraft.body || aiDraft.template" @click="aiDraft = { template: '', instruction: '', body: '' }">清空</button>
      </div>
    </div>
    <div class="ai-service-label">
      选择助手
      <button @click="$emit('manageSites')"><SlidersHorizontal :size="15" />管理助手</button>
    </div>
    <AiShortcuts @manage-sites="$emit('manageSites')" />
    <div class="ai-submit">
      <button class="secondary-button" :disabled="busy || !aiDraft.body.trim()" @click="continueWithAi(true)"><Copy :size="16" />复制</button>
      <button class="primary-button" :disabled="busy" aria-keyshortcuts="Control+Enter Meta+Enter" @click="continueWithAi()">
        {{ primaryLabel }} <ExternalLink :size="15" aria-hidden="true" />
      </button>
    </div>
    <div v-if="copyBlocked && question" class="ai-copy-fallback">
      <p role="alert">无法访问剪贴板，请手动复制完整问题。</p>
      <textarea ref="manualCopy" readonly aria-label="完整问题" :value="question" />
      <button class="secondary-button" @click="openLink(activeSite.url)">打开 {{ activeSite.name }}</button>
    </div>
  </div>
  <div v-else-if="kind === 'food'" class="food-panel">
    <span class="big-food">🍜</span>
    <h3>{{ food }}</h3>
    <p class="muted">把选择交给一点点运气。</p>
    <button class="primary-button" @click="chooseFood">
      {{ food === '今天吃什么？' ? '帮我选一个' : '再换一道' }}
    </button>
  </div>
  <div v-else-if="kind === 'muyu'" class="wood-panel">
    <p class="muted">木鱼一敲，烦恼丢掉</p>
    <button class="wood-hit" aria-label="敲木鱼" @click="state.woodCount++">
      <img :src="theme.wood!" alt="木鱼" />
    </button>
    <h3>功德 +{{ state.woodCount }}</h3>
    <p class="hint">点击木鱼，留一点安静给自己。</p>
  </div>
  <div v-else-if="kind === 'imageConversion'">
    <p class="body-copy">在浏览器中转换图片格式，图片不会上传到服务器。</p>
    <label class="image-drop"
      ><ImagePlus :size="32" /><span>{{ imageFile?.name || '选择一张图片' }}</span
      ><input type="file" accept="image/*" @change="pickImage" /></label
    ><label class="form-label"
      >输出格式<select v-model="imageFormat">
        <option value="image/png">PNG · 无损</option>
        <option value="image/jpeg">JPEG · 适合照片</option>
        <option value="image/webp">WebP · 更小体积</option>
      </select></label
    ><button
      class="primary-button full-width"
      :disabled="!imageFile || converting"
      @click="convertImage"
    >
      <Download :size="17" />{{ converting ? '正在转换…' : '转换并下载' }}
    </button>
  </div>
  <div v-else-if="kind === 'amountConversion'">
    <p class="body-copy">将数字金额转换为人民币大写。</p>
    <label class="form-label"
      >金额（元）<input v-model="amount" inputmode="decimal" placeholder="例如：12345.67" /></label
    ><output class="currency-output">{{ uppercase || '请输入金额' }}</output
    ><button class="primary-button" :disabled="!amount" @click="copyAmount">复制结果</button>
  </div>
</template>
