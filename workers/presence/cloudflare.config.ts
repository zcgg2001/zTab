import { bindings, defineConfig, exports } from 'cf/config';
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'ztab-presence',
    compatibilityDate: '2026-12-04',
    entrypoint,
    workersDev: true,
    env: {
      PRESENCE: bindings.durableObject({ worker: 'ztab-presence', exportName: 'Presence' }),
    },
    exports: {
      Presence: exports.durableObject({ storage: 'sqlite' }),
    },
    observability: {
      enabled: true,
      headSamplingRate: 0.05,
      redactQueryString: true,
      logs: { enabled: true, headSamplingRate: 0.05, invocationLogs: false, persist: true },
      traces: { enabled: true, headSamplingRate: 0.01, persist: true },
    },
  },
});
