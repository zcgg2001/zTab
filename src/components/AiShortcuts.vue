<script setup lang="ts">
import { ref } from 'vue';
import { ArrowUpToLine, Eye, EyeOff, Plus, Trash2 } from 'lucide-vue-next';
import { activeSite, aiSites, moveSite, visibleSites, type AiSite } from '../ai';
import { notify, safeUrl } from '../state';

defineProps<{ manage?: boolean }>();
defineEmits<{ manageSites: [] }>();
const name = ref('');
const address = ref('');
const dragged = ref<AiSite>();
function addSite() {
  if (!name.value.trim() || !safeUrl(address.value)) return notify('请输入名称和完整的 http 或 https 网址');
  const url = new URL(address.value).href;
  if (aiSites.value.some((site) => site.url === url || site.name === name.value.trim())) {
    return notify('已有同名助手或相同网址');
  }
  aiSites.value.unshift({ name: name.value.trim(), url });
  name.value = address.value = '';
  notify('已添加到助手列表');
}
</script>

<template>
  <div v-if="manage" class="ai-manage">
    <div v-for="(site, index) in aiSites" :key="site.url" class="site-row">
      <span :title="site.url">{{ site.name }}</span>
      <button :disabled="!index" :aria-label="`置顶${site.name}`" title="置顶" @click="moveSite(site, aiSites[0])">
        <ArrowUpToLine :size="17" />
      </button>
      <button :disabled="!site.hidden && visibleSites.length === 1" :aria-label="`${site.hidden ? '显示' : '隐藏'}${site.name}`"
        :title="site.hidden ? '显示' : '隐藏'" @click="site.hidden = !site.hidden">
        <component :is="site.hidden ? EyeOff : Eye" :size="17" />
      </button>
      <button v-if="!site.icon" :disabled="!site.hidden && visibleSites.length === 1" :aria-label="`删除${site.name}`"
        title="删除" @click="aiSites.splice(index, 1)"><Trash2 :size="17" /></button>
    </div>
    <form @submit.prevent="addSite">
      <input v-model="name" required maxlength="16" aria-label="助手名称" placeholder="助手名称" />
      <input v-model.trim="address" required type="url" aria-label="助手网址" placeholder="https://…" />
      <button class="primary-button"><Plus :size="16" />添加</button>
    </form>
  </div>
  <div v-else class="ai-services" :class="{ 'ai-scroll': visibleSites.length > 4 }"
    role="group" aria-label="选择提问助手" @contextmenu.prevent.stop="$emit('manageSites')">
    <button
      v-for="site in visibleSites"
      :key="site.url"
      :title="`选择 ${site.name}`"
      :aria-pressed="activeSite.url === site.url"
      draggable="true"
      @dragstart="dragged = site"
      @dragend="dragged = undefined"
      @dragover.prevent
      @drop.prevent="dragged && moveSite(dragged, site)"
      @click="activeSite = site"
    >
      <img v-if="site.icon" :src="`/assets/reference/${site.icon}.webp`" width="26" height="26" alt="" draggable="false" />
      <b v-else aria-hidden="true">{{ Array.from(site.name)[0] }}</b>
      <span>{{ site.name }}</span>
    </button>
  </div>
</template>

<style scoped>
.site-row, .ai-manage form {
  display: flex;
  align-items: center;
  gap: 6px;
  border-bottom: 1px solid #e7edf1;
}
.site-row span {
  flex: 1;
  overflow-wrap: anywhere;
}
.site-row button {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  color: var(--sea);
  border-radius: 12px;
}
.ai-manage form {
  flex-wrap: wrap;
  margin-top: 18px;
  border-bottom: none;
}
.ai-manage input {
  min-width: 0;
  flex: 1 1 120px;
}
.ai-manage button.primary-button {
  background: var(--sea);
}
@media (max-width: 400px) {
  .ai-manage form > * {
    flex: 1 1 100%;
  }
}
.ai-services {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 4px;
  color: #284660;
}
.ai-services button {
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 5px;
  min-height: 62px;
  font-size: 13px;
  font-weight: 500;
  border-radius: 12px;
  transition: background 160ms, color 160ms;
}
.ai-services button span {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ai-services button b {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  background: #d9f2ef;
  color: #10566b;
  border-radius: 8px;
}
.ai-services button[aria-pressed='true'] {
  background: #def4f3;
  box-shadow: inset 0 0 0 1px var(--sea);
}
.ai-services img {
  border-radius: 8px;
  background: white;
}
.ai-services :is(img, svg) {
  transition: transform 180ms ease;
}
.ai-services button:hover, .site-row button:hover {
  background: #e2eff5;
}
.ai-services button:is(:hover, :focus-visible) :is(img, svg) {
  transform: translateY(-2px) rotate(-5deg);
}
.ai-services button:active :is(img, svg) {
  transform: scale(0.92);
}
.ai-services.ai-scroll {
  grid-auto-columns: minmax(84px, 1fr);
  overflow-x: auto;
  scrollbar-width: thin;
  padding-block: 8px;
}
.ai-scroll button:focus-visible {
  outline-offset: -2px;
}
@media (max-width: 360px) {
  .ai-services {
    gap: 0;
  }
  .ai-services button {
    font-size: 11px;
  }
}
</style>
