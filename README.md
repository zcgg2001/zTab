# zTab

zTab 是一个参照 [nav.peptide.ink](https://nav.peptide.ink/) 重建的 Vue 3 学术生活导航页，保留原站的海滩壁纸、侧边分类、时钟搜索、卡片布局和底部快捷栏。源代码可以直接修改，图片保存在本地。

![zTab 桌面预览](docs/screenshots/desktop.png)

## 代码概览

zTab 用 Vue 3 和 TypeScript 实现单页应用，由 Vite 打包成静态站点。书签编辑、搜索建议和个人工具都在浏览器中运行。读代码时，可以沿着一条书签从加载到保存的过程看下去。

1. **加载导航**。`src/main.ts` 先调用 `src/state.ts` 的 `initState()`，再挂载 `App.vue`。初始化时优先恢复浏览器中的数据，首次访问或恢复失败时加载 `src/data/navigation.json`。
2. **排列卡片**。`App.vue` 按 `pageGroup` 归类，按 `sort` 排序。带 `pid` 的书签显示在对应文件夹内。`NavTile.vue` 根据条目类型显示普通书签、文件夹预览或 `WidgetCard.vue` 小组件。
3. **处理操作**。点击卡片时，`App.vue` 的 `activate()` 负责打开网址、展开文件夹或调出工具。设置面板和工具面板按需加载。编辑和拖动排序会修改 `state.links`。
4. **保存修改**。`src/state.ts` 监听状态变化，连续修改停止 200 毫秒后写入 `localStorage`，页面隐藏时立即保存。其他同源标签页通过 `storage` 事件接收更新。待办按 ID 独立保存，多个页面同时添加同名待办也会各自保留。

热搜、天气和公告独立于个人数据。`App.vue` 挂载后，`src/live.ts` 和 `src/announcements.ts` 分别读取 `public/data/` 下的静态 JSON。在线人数由单独部署的 Cloudflare Worker 提供，GitHub Pages 工作流只发布静态站点。

## 启动

需要 Node.js 20.19+ 或 22.12+。

```bash
npm install
npm run dev
```

访问终端显示的本地地址，默认是 `http://127.0.0.1:5173/`。

```bash
npm run build                      # 校验公告、TypeScript 检查与正式构建
npm run check:announcements        # 校验 public/data/announcements.json
npm run check:release              # 本地构建、生成清单、双站离线自检（需要 Python 3.8+，macOS/Linux）
npm run preview                    # 预览 dist 构建产物
node scripts/update-live-data.mjs  # 手动刷新热搜和天气数据
node scripts/announcements.mjs publish <source.json> [target.json]  # 校验并原子替换公告文件
```

`dist/` 可以部署到任意静态网站托管。页面本身仍是静态站点；官方站点的当前在线人数由 `workers/presence/` 中的 Cloudflare Worker 和 Durable Object 提供。

## GitHub Pages

站点地址：[https://ztab.505zc.me/](https://ztab.505zc.me/)。推送到 `main` 后，GitHub Actions 会自动安装依赖、构建并部署 `dist/`。工作流还会在每小时第 23 分钟定时运行：先抓取热搜和天气写入 `public/data/`，再构建部署。

GitHub 的定时任务可能延迟，负载高时偶尔会跳过一次。公开仓库 60 天没有提交时，GitHub 会停用定时任务，需要在 Actions 页面重新启用。

仓库的 Pages 发布源使用 **GitHub Actions**，主站域名为 `ztab.505zc.me`，以仓库的 Pages 设置为准。`public/CNAME` 当前写的是 `ctab.505zc.me`，不是主站域名。双站同步不修改这个文件、DNS 或证书。

项目按自定义域名的根路径部署；更换为 `github.io/zTab/` 子路径时，需要同时调整 Vite 的 `base` 和数据中的资源路径。

发布新版时先上传带哈希的资源（含 `workbox-*.js`），再依次更新 `index.html` 和 `sw.js`。首页、`/index.html`、`/sw.js` 和 `/data/announcements.json` 应返回 `Cache-Control: no-cache`。联网时浏览器向服务器校验首页与公告，断网时 PWA 使用与脚本配套的离线副本及上次有效且未过期的公告。切回旧标签页时会检查入口脚本，若有更新，会等弹窗关闭、编辑结束和搜索框清空后自动重载。

### 发布前自检（不发布）

安装依赖后运行 `npm run check:release`。命令重新构建 `dist/` 并生成 `ztab-release.json`，不抓取实时数据、不访问线上站点、不安装服务。已有构建和清单时，可以单独运行 `python3 scripts/sync-ctab.py check dist`，检查当前产物而不重新生成清单。

- 校验文件集合和 SHA-256，核对首页入口、Workbox 运行时、离线分包、站内图片、PWA 图标及公告、热搜、天气 JSON。数据超过 12 小时会警告，不阻止发布；文件损坏、缺失或误将副站独立文件列入清单时返回非零退出码。
- 在临时目录模拟已有副站，同步后校验内容与再次拉取的差异，再回滚旧入口和 Service Worker，确认副站天气和 `CNAME` 未被改写。
- Pages 工作流在上传产物前执行同一命令，检查失败时停止上传。临时目录演练不能验证实际服务器的权限、定时器和网络，启用副站前仍需在服务器预演。

如已安装 Playwright CLI，可在本地预览启动后，另开终端执行下面的多页回归测试。端口按预览地址调整。脚本在独立浏览器上下文中打开三个标签页，检查同时新增、勾选、删除和刷新后的列表。

```bash
playwright-cli open http://127.0.0.1:4173/
playwright-cli run-code --filename=scripts/check-todo-tabs.js
playwright-cli close
```

### 同步到 ctab（可选，需单独启用）

Pages 工作流在构建后生成 `ztab-release.json`。安装定时器后，`ctab.505zc.me` 每 5 分钟通过 HTTPS 从主站读取清单，只下载有变化的静态文件。脚本检查路径、构建时间、入口依赖和 SHA-256，全部通过才写入。GitHub 不需要服务器 SSH 密钥。`data/weather.json`、`CNAME` 和站点其他非清单文件不参与同步；副站继续独立更新天气。两个域名的浏览器个人数据也不互通。

**分步演练**（可选，macOS/Linux，Python 3.8+）。以下命令只读本地构建，使用临时目录模拟已有副站；`--source-dir` 不可省略，否则会访问主站。`--dry-run` 检查变更、目标目录写权限和独立天气文件是否存在，不改站点文件。

```bash
npm run build
trial=$(mktemp -d)
cp -R dist "$trial/site"
printf '\n' >> "$trial/site/index.html"  # 模拟旧入口
python3 scripts/sync-ctab.py manifest dist
python3 scripts/sync-ctab.py pull "$trial/site" --state "$trial/state" --source-dir dist --dry-run
python3 scripts/sync-ctab.py pull "$trial/site" --state "$trial/state" --source-dir dist
cmp dist/index.html "$trial/site/index.html"
python3 scripts/sync-ctab.py rollback "$trial/site" --state "$trial/state"
```

**以后上线时**，先确认主站已发布清单，并单独备份副站。以下命令仅用于有 systemd 的副站服务器，要求 `/var/www/ctab` 已有 `index.html`、`sw.js` 和独立天气文件。请按实际环境核对服务用户、Python 路径和目录权限：示例使用 `nginx` 用户，需要能在站点及其资源子目录内创建和替换文件。状态目录必须独立于站点目录。

```bash
sudo install -D -m 0644 scripts/sync-ctab.py /usr/local/lib/ztab/sync-ctab.py
sudo install -m 0644 scripts/ztab-sync.service scripts/ztab-sync.timer /etc/systemd/system/
sudo install -d -m 0700 -o nginx -g nginx /var/lib/ztab-sync
sudo systemctl daemon-reload
sudo -u nginx /usr/bin/python3 /usr/local/lib/ztab/sync-ctab.py pull /var/www/ctab --state /var/lib/ztab-sync --dry-run
```

核对预演结果后再执行 `sudo systemctl enable --now ztab-sync.timer`。用 `systemctl list-timers ztab-sync.timer` 查看下次运行时间，`journalctl -u ztab-sync.service -n 30` 查看校验与发布结果。

**回滚**：先停止定时器和服务，避免立即重新拉取。`previous.zip` 仅保存上次版本更新时被覆盖的旧文件，不是全站备份；仅刷新热搜不会挤掉这份备份。脚本保留新增的哈希资源供旧标签页使用。若发布中断，先从 `pending.zip` 恢复到中断前的状态。

```bash
sudo systemctl disable --now ztab-sync.timer
sudo systemctl stop ztab-sync.service
sudo -u nginx /usr/bin/python3 /usr/local/lib/ztab/sync-ctab.py rollback /var/www/ctab --state /var/lib/ztab-sync
```

确认主站重新发布了修复版本，再预演并启用定时器。副站回滚不会更改 GitHub Pages。

## 已实现

- 默认导航包含 8 个分类、271 条书签（含内网分类的 8 条）、13 个文件夹、13 个小组件和 7 个底部快捷入口。
- 「最近打开」在本地最多保留 20 条记录，可一键清空。「内网服务状态」显示浏览器能否收到响应，无法判断服务内部功能是否正常。
- 原站的桌面网格尺寸与排列：60 px 图标、35 px 列间距、12 px 行间距，支持 1×1、1×2、2×2、2×4 卡片。
- 秘塔 AI、百度、Google、必应、Google 学术、PubMed 搜索；本地检索分类、文件夹、书签、工具和 AI 入口，支持常用拼音首字母（如 `fqz` 查番茄钟）。
- 百度、微博、哔哩哔哩、知乎、抖音、今日头条热榜（每个平台最多 50 条），以及 40 个城市的天气和 7 天预报，每小时更新；天气详情可以切换城市。
- 文件夹展开，新增与编辑书签/文件夹/分类，回收站恢复，批量模式拖动排序，编辑窗前移/后移。
- 待办新增/完成/删除、自动保存的记事本、可暂停的番茄钟、阳历和农历日历。
- 同时打开多个标签页时，书签、待办、记事本、番茄钟和设置会自动同步。
- 壁纸上传、预设背景、遮罩与模糊调节、简约模式、图标间距与快捷栏设置。
- JSON 备份导出和导入；导出文件包含上传的壁纸，导入前确认替换，无效数据不会覆盖原有数据。
- 支持安装为 PWA 应用。首次联网访问、Service Worker 接管并完成缓存后，可以断网重载主页、搜索和整理本地书签、打开设置与工具。仅缓存站内素材和数据，不缓存外部网站；远程图标不可用时显示首字或站标。清除站点缓存后需重新联网访问。
- 通知中心和公告条独立读取 `/data/announcements.json`，支持公告置顶、全部/未读筛选、跨标签页同步已读状态，以及点击公告定位并高亮书签。
- 图片格式转换、金额大写转换、电子木鱼、随机选餐。首页 AI 助手面板内可拖动助手排序，点击「管理助手」可置顶、隐藏和添加入口。
- 手机端底部分类栏可左右滑动。在左上角「…」菜单中添加标签、新建文件夹、编辑当前分类、打开回收站和设置。选择「批量编辑」后点按卡片即可修改或移入回收站，不必长按或拖拽。短屏横向使用时收紧时钟和搜索区，收起底部快捷栏。

右键标签进行编辑；右键桌面空白处打开菜单。按 `/` 或 `Ctrl/⌘ + K` 聚焦搜索，空输入时显示最近打开的书签。用 `↑`、`↓` 选择，按 `Enter` 打开；未选择时回车仍使用网页搜索。输入网址可选「直接访问」。按 `Esc` 收起建议或关闭弹窗。

- **搜索**：编辑标签时可填多个别名，用空格、逗号或顿号分隔。结果高亮匹配文字；匹配程度相同时，优先显示最近记录中打开次数更多、访问时间更近的网址。清空「最近打开」也会清除这部分排序依据。
- **整理**：在「批量编辑」中拖到图标左右边缘可排序，拖到另一网站中央可合为文件夹，拖到文件夹中央可加入，拖到侧栏分类可跨分类移动。手机上也可在编辑窗选择分类、文件夹或「不放入文件夹」，用前移、后移调整顺序。
- **撤销**：点击提示条或批量编辑栏中的撤销按钮，或在弹窗、输入框以外按 `Ctrl/⌘ + Z`。仅保留本标签页最近 10 次书签、分类和回收站操作；刷新、导入、恢复快照或收到其他标签页的导航数据后清空。

搜索结果里的「向 AI 提问」会把文字带入助手，不自动发送；已有正文时追加到末尾。模板指令和正文分别编辑，再点一次当前模板可取消。按 `Ctrl/⌘ + Enter` 继续：ChatGPT 短问题通过网址传递，可能进入浏览器历史记录；长文本和其他助手采用「复制并打开」，需手动粘贴。请勿在网址中传递敏感内容。

## 数据和边界

清除站点数据前，请通过「数据管理」导出 JSON 备份。旧版备份可以直接导入，导入时会将旧版素材路径转换为 WebP 路径。

待办首次加载时会从原有列表迁移到按 ID 保存的独立记录。导入与快照恢复会整体替换当前待办列表。升级后请刷新已打开的旧版页面，使各页使用相同的待办保存方式。

「数据管理 → 自动快照」保存修改前的导航数据，常规变动每半小时最多生成一份，导入或恢复前另存当前状态，相邻相同内容不重复保存。仅保留最近 5 份。恢复快照会替换书签、回收站、待办、笔记、计时及设置，但保留当前壁纸。快照与站点数据一起清除，不能代替跨设备、跨域名使用的 JSON 备份。

| 数据 | 浏览器存储位置 | 包含在 JSON 备份中 |
| --- | --- | --- |
| 书签、快捷栏、回收站、笔记、计时和设置 | `localStorage` 的 `academic-navigation:v1` | 是 |
| 待办 | `localStorage` 的 `academic-navigation:v1:todos` 及其下按 ID 保存的记录，完整列表也写入 `academic-navigation:v1` | 是，沿用原有 `todos` 数组 |
| 上传的壁纸 | IndexedDB 的 `ztab` 数据库 | 是，导出时嵌入图片 |
| 本地自动快照 | IndexedDB 的 `ztab` 数据库，键 `snapshots:v1` | 否 |
| 公告已读和公告条关闭状态 | `localStorage` 的 `ztab:announcements:v1` | 否 |
| 最近打开的书签 | `localStorage` 的 `ztab:recent-opened:v1` | 否 |
| AI 入口和上次选择 | `localStorage` 的 `ztab:ai-services:v1` | 否 |
| AI 模板和提问草稿 | `sessionStorage` 的 `ztab:ai-draft:v1`，仅当前标签页 | 否 |

热搜和天气由 GitHub Actions 每小时生成静态 JSON。页面每 30 分钟重新读取一次，标签页在后台超过 30 分钟后切回时也会立即读取。热搜来自各平台公开网页使用的接口，不是官方开放 API；某个平台抓取失败时，保留它上一次成功的数据，超过 12 小时未更新时卡片会注明更新时间。天气来自 [Open-Meteo](https://open-meteo.com/) 的模型预报，天气详情可以打开中国天气网对应城市的页面。

热搜和天气分别加载，请求 8 秒超时。断网时标明缓存状态；没有今天的预报时不以其他日期代替。重新联网会自动刷新，加载失败也可单独重试。要验证离线效果，请使用 `npm run build` 后的 `npm run preview`，开发模式不注册 Service Worker。

时钟与日历在浏览器中实时计算。农历使用预先生成的 1900–2100 年数据表。未接入原站账号系统、云同步、管理后台或 AI 代理服务。

页脚的「今日访问」通过 CountAPI 按北京时间累计页面访问次数，刷新页面会再次计数。「同时在线」每 30 秒发送一次心跳，按最近 90 秒内活跃的随机浏览器标识去重。同一站点的多个标签页共享标识。本地预览默认跳过两项统计。

在线人数 Worker 的 SQLite 表只保存随机标识和最后活跃时间。Cloudflare 仍会处理连接所需的请求元数据。`workers/presence/src/index.ts` 中的来源白名单包含 `https://ztab.505zc.me` 和 `https://ctab.505zc.me`，两个来源共用同一个计数器。

原站的备案号、联系方式、统计脚本和第三方浏览器扩展悬浮按钮不属于本项目。桌面首屏主要布局与原站一致，弹窗使用重新实现的交互，移动端修正了遮挡问题，因此不宣称整个网站的全部行为完全相同。

## 修改位置

| 文件                               | 用途                                             |
| ---------------------------------- | ------------------------------------------------ |
| `src/App.vue`                      | 页面布局、搜索、分类、书签编辑                   |
| `src/search.ts`                    | 本地索引、匹配排序、网址识别和最近访问           |
| `src/bookmarks.ts`                 | 同级排序、拖放判定、文件夹合并和跨分类移动       |
| `src/snapshots.ts`                 | 本地快照的生成、去重、轮换和读取                 |
| `src/ai.ts`、`src/components/AiShortcuts.vue` | AI 草稿、助手偏好和入口管理      |
| `src/style.css`                    | 样式、卡片尺寸、响应式断点                       |
| `src/state.ts`                     | 状态、存储、多标签页同步、导入校验、回收站、计时 |
| `src/tabSync.ts`、`src/todoStore.ts` | 合并多页修改、按 ID 保存待办和迁移旧列表 |
| `src/pageUpdates.ts`               | 生产环境检查入口脚本变化，空闲时重载页面         |
| `src/live.ts`                      | 读取热搜和天气数据、天气描述                     |
| `src/announcements.ts`             | 公告读取、校验、过期筛选、独立已读存储与跨标签同步 |
| `src/components/AnnouncementBanner.vue` | 搜索框下方单行公告条（A）                    |
| `src/components/NotificationCenter.vue` | 右上角通知中心浮层/底部抽屉（B）             |
| `src/lunar.ts`                     | 农历换算                                         |
| `src/lunarData.ts`                 | 1900–2100 年农历数据表（脚本生成）               |
| `src/wallpaperStore.ts`            | 上传壁纸的 IndexedDB 存储                        |
| `src/components/NavTile.vue`       | 书签、文件夹、组件卡片容器                       |
| `src/components/WidgetCard.vue`    | 首页各个小组件                                   |
| `src/components/widgets/`          | 最近打开、内网服务状态及通用组件容器             |
| `src/widgets/recentOpened.ts`      | 最近打开记录的去重、保存和跨标签页同步           |
| `src/components/DailyVisits.vue`   | 页脚当日页面访问次数                             |
| `src/components/OnlineVisitors.vue` | 页脚当前在线人数及浏览器心跳                     |
| `src/components/UtilityPanel.vue`  | 待办、记事本、计时、天气与工具弹窗               |
| `src/components/SettingsPanel.vue` | 外观、数据管理、项目说明                         |
| `src/data/navigation.json`         | 默认分类、书签和 Dock 数据                       |
| `src/data/theme.json`              | 壁纸、Logo 和组件图片路径                        |
| `public/data/`                     | 热搜、天气与公开公告数据（`announcements.json`） |
| `public/assets/reference/`         | 本地图标及壁纸（WebP 和 SVG）                    |
| `vite.config.ts`                   | 构建分包、PWA 清单与缓存规则                     |
| `scripts/announcements.mjs`        | 校验并原子发布公告 JSON                          |
| `scripts/update-live-data.mjs`     | 抓取热搜和天气                                   |
| `scripts/sync-ctab.py`             | 生成发布清单、离线自检、增量同步与回滚           |
| `scripts/ztab-sync.service`、`scripts/ztab-sync.timer` | 副站同步任务和定时器模板           |
| `scripts/generate-lunar.mjs`       | 升级 lunar-typescript 后重新生成农历数据表       |
| `scripts/optimize-images.py`       | 新增图片后转为 WebP 并更新引用（需要 Pillow）    |
| `workers/presence/`                | 在线人数 Worker 与 Durable Object 实现           |

### 如何更新默认书签

修改 `src/data/navigation.json` 后，可用新的浏览器配置文件验证首次访问时的布局。已有用户会优先加载个人数据，单改默认文件不会自动替换他们的书签。

若要让已有用户也收到新增书签，在 `src/state.ts` 的 `DEFAULT_BOOKMARK_ADDITIONS` 中登记唯一的迁移键、分类 ID 和书签 ID。`initState()` 会检查现有书签和回收站，跳过相同 ID 或目标分类内网址重复的条目。修改默认名称时，参考 `DEFAULT_BOOKMARK_RENAMES`，仅更新仍使用旧默认名称的书签。

GitHub 调研见 [docs/开源项目调研.md](docs/开源项目调研.md)，素材来源见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
