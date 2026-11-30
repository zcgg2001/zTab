<script setup lang="ts">
// type: sun, cloud (sun behind a cloud), overcast, fog, rain, snow or thunder.
const props = defineProps<{ type?: string; size?: number }>();
const sunny = () => !props.type || props.type === 'sun' || props.type === 'cloud';
const light = () => props.type === 'cloud' || props.type === 'fog';
</script>
<template>
  <svg :width="size || 28" :height="size || 28" viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <g v-if="sunny()">
      <g stroke="#ffcf00" stroke-width="1.5">
        <path d="M24 3v5M24 40v5M3 24h5M40 24h5M9 9l4 4M35 35l4 4M9 39l4-4M35 13l4-4" />
      </g>
      <circle cx="24" cy="24" r="11" fill="#ffca24" stroke="#ffad13" stroke-width="2" />
    </g>
    <g v-if="type && type !== 'sun'">
      <path
        d="M11 33a8 8 0 0 1-1-16 10 10 0 0 1 19-3 7 7 0 0 1 10 10 5 5 0 0 1-2 9Z"
        :fill="light() ? '#99e1f4' : '#a9bccd'"
      />
      <path
        d="M10 27a5 5 0 0 1 1-10 9 9 0 0 1 16-3c-4 0-7 5-5 9a5 5 0 0 1-4 4Z"
        :fill="light() ? '#d7f3ff' : '#dfe8f0'"
      />
    </g>
    <path
      v-if="type === 'fog'"
      d="M4 31h40M9 36h29M14 41h18"
      stroke="#56c7e8"
      stroke-width="2"
      stroke-linecap="round"
    />
    <path
      v-else-if="type === 'rain'"
      d="M15 37l-2 6M23 37l-2 6M31 37l-2 6"
      stroke="#3d9be0"
      stroke-width="2.4"
      stroke-linecap="round"
    />
    <g v-else-if="type === 'snow'" fill="#6cc4ef">
      <circle cx="14" cy="39" r="2.2" />
      <circle cx="23" cy="43" r="2.2" />
      <circle cx="32" cy="39" r="2.2" />
    </g>
    <path
      v-else-if="type === 'thunder'"
      d="M24 30l-6 9h5l-3 8 9-11h-5l3-6Z"
      fill="#ffc21a"
      stroke="#f0a400"
      stroke-width="1"
      stroke-linejoin="round"
    />
  </svg>
</template>
