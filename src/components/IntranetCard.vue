<script setup lang="ts">
import { Network, Link2 } from 'lucide-vue-next';

defineProps<{ serviceCount: number }>();
</script>

<template>
  <aside class="nav-tile tile-2x2 intranet-card" aria-label="内网访问提示">
    <div class="tile-surface">
      <div class="widget intranet-widget">
        <div class="intranet-card-heading">
          <span class="intranet-card-icon"><Network :size="19" aria-hidden="true" /></span>
          <strong>内网服务</strong>
        </div>
        <p>连接局域网或 VPN 后访问</p>
        <div class="intranet-card-footer">
          <Link2 :size="14" aria-hidden="true" />
          <span>{{ serviceCount }} 个快捷入口</span>
        </div>
      </div>
    </div>
  </aside>
</template>
