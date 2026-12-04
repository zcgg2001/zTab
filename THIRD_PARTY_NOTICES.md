# 第三方来源

本项目的可编辑 Vue/TypeScript 实现为本次任务编写。参考界面为 [学术生活导航](https://nav.peptide.ink/)，其同源项目是 [mTab](https://github.com/tsxcw/mtab)。

`public/assets/reference/` 中的壁纸、网站图标和组件图片主要来自参考站公开页面。参考站位图已转换为 WebP 并按页面显示尺寸缩小，其 SVG 经 svgo 压缩；新增图标保留 SVG 格式。`docs/asset-sources.json` 逐项记录了原始 URL 与当前本地文件的对应关系。网站标志属于其各自所有者；这些图片不因保存在本项目中而获得新的开源许可。参考站没有提供单独的壁纸或图片授权文件，正式使用时可替换为自己的品牌和壁纸。

Cloud 书签图标来自 [Lucide](https://github.com/lucide-icons/lucide)（ISC）；LaTeX 书签使用 [Ayakaleaf Pro](https://github.com/ayaka-notes/ayakaleaf-pro) 的 favicon（AGPL-3.0）；KPanel 书签图标来自 [KPanel](https://github.com/kejilion/KPanel)（AGPL-3.0）；New API 和 Cloud Mail 图标分别来自 [QuantumNous/new-api](https://github.com/QuantumNous/new-api)（AGPL-3.0）和 [maillab/cloud-mail](https://github.com/maillab/cloud-mail)（MIT）。ChatGPT2API 项目为 [basketikun/chatgpt2api](https://github.com/basketikun/chatgpt2api)（MIT），书签沿用已有 OpenAI 图标。源文件路径见 `docs/asset-sources.json`。

`src/data/navigation.json` 中的站名、链接与描述来自参考站公开导航数据。

`public/data/feeds.json` 由 `scripts/update-live-data.mjs` 每小时生成，其中的标题和热度来自百度、微博、哔哩哔哩、知乎、抖音、今日头条公开网页使用的热榜接口。这些内容归各平台及作者所有，页面只显示标题并链接回原平台。

`public/data/weather.json` 的天气数据来自 [Open-Meteo](https://open-meteo.com/)，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用，天气详情弹窗中标注了来源。城市编号对应中国天气网的城市页面。

`src/components/DailyVisits.vue` 使用托管的 [CountAPI](https://countapi.mileshilliard.com/) 记录每日 PV，参考实现见 [syntaxerror019/countapi](https://github.com/syntaxerror019/countapi)。每次打开页面会请求一个按上海日期区分的公开计数键；请求不带 Cookie，并将来源限制为站点域名。服务端仍可看到连接 IP 和浏览器信息。该计数器没有认证，知道键名的人可以修改计数，服务也未承诺 SLA。

`src/components/OnlineVisitors.vue` 将随机浏览器标识发送到本项目的 Cloudflare Worker。Durable Object 只保存该标识和最后活跃时间，并在 90 秒无心跳后删除；同一浏览器的标签页共用标识。请求不带 Cookie 或页面 Referer，Worker 不读取或保存 IP、User-Agent 等信息。Cloudflare 作为网络服务商仍会处理连接所需的请求元数据。API 仅允许正式站点来源，Cloudflare 服务可用性和数据处理遵循 [Cloudflare 隐私政策](https://www.cloudflare.com/privacypolicy/)。

直接依赖：

- Vue 3：MIT 许可，打包进网页。
- Lucide 图标：ISC 许可，打包进网页。
- Vite、TypeScript、vue-tsc、@vitejs/plugin-vue：MIT 许可，只在构建时使用。
- vite-plugin-pwa 和它生成 Service Worker 所用的 Workbox：MIT 许可，生成的 Service Worker 包含 Workbox 代码。
- lunar-typescript：MIT 许可，只在 `scripts/generate-lunar.mjs` 生成 `src/lunarData.ts` 时使用，不打包进网页。

依赖的完整许可随 npm 包提供。mTab 的仓库许可核对结果见 `docs/开源项目调研.md`；本项目没有复制其 PHP 后端或编译后的 JavaScript。
