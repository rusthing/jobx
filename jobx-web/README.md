# jobx-web

JobX 调度控制台的浏览器端。面向的是**正在值班的人**：他需要一眼看出「哪些计划还活着、下一次分派在几秒后、刚才那条为什么失败」，而不是先读一份 API 文档。

它只跟两个后端说话：业务数据走 `jobx-svr`，登录 / 权限 / 菜单走 `adm-svr`（与 adm-web 同一套认证与动态菜单）。

```
jobx-svr (:9001)  ──HTTP──▶  jobx-web  ◀──HTTP──  adm-svr (:9007)
   /jobx/job/*        计划 CRUD + 手动触发              /adm/auth/me        登录态 + 角色 + 权限 URN + 菜单
   /jobx/task/*       执行记录                             /adm/user/*         个人资料、改密码
```

## 快速开始

```bash
pnpm install
pnpm dev          # http://localhost:5180
```

**默认是演示数据**（内存里的 14 条计划 + 24 小时执行历史），因为没配置后端地址时硬发请求只会白屏。
要连本地 `jobx-svr`：

```bash
VITE_API_BASE=/api pnpm dev          # 走 Vite 反代 → 127.0.0.1:9001
# 或指定远端
VITE_API_BASE=http://10.0.0.7:9001 pnpm dev
PROXY 目标不同时：VITE_PROXY_TARGET=http://10.0.0.7:9001 pnpm dev
```

顶栏右侧的数据源开关随时可以切回演示数据；选择记在 `localStorage`，切换时会清空查询缓存，不会把两边的数据混在一起。

### 登录、权限与动态菜单

认证与菜单由 `adm-svr` 提供，结构和 adm-web 完全一致（`lib/auth-core.ts`、`auth/`、`components/layout/nav.ts` 都从那边同步）：

| 变量 | 作用 |
| --- | --- |
| `VITE_AUTH_BASE` | 认证接口前缀；`.env.development` / `.env.production` 均为 `/adm-rs-svr`。开发期 Vite 反代到 `VITE_ADM_PROXY_TARGET`（默认 `127.0.0.1:9007`）并剥掉前缀 |
| `VITE_AUTH_MODE=disabled` | 开发免登录：不弹登录页，`X-User-Id` 固定为 `0`，权限仍从 `/adm/auth/me` 拉 |

- 菜单**不再是前端写死的路由表**：`App.tsx` 按 `/adm/auth/me` 下发的 `menus` 生成侧边栏与路由，页面组件在 `pages/registry.ts` 里按菜单的 `component` 字段登记；菜单的增删改、排序、图标都在 adm 的菜单管理里做。种子数据见 `jobx/data/menu.jsonl`（5 个扁平菜单：overview / jobs / groups / tasks / executors）。
- 页面级权限走 `pages/registry.ts` 的 `PAGE_PERMS`：任务计划 `GET:/jobx/job`、计划分组 `GET:/jobx/group`、执行记录 `GET:/jobx/task`，按 URN 前缀匹配；没有权限时渲染「没有访问权限」而不是白屏。路由 URN 见 `jobx/data/route.jsonl`。
- **兜底**：只有「演示数据模式 + adm-svr 不可达」同时成立时，才退回内置菜单（`components/layout/builtin-menus.ts`，与种子数据一致）并给这几页的演示权限，顶栏会出现黄色提示条说明菜单不是后端下发的；live 模式与生产一律以 adm 下发为准，不回退。
- `authz` 缓存 key 与 adm-web 共用（`adm.auth.authz`），同一浏览器登录另一应用后刷新即可拿到新菜单。

```bash
pnpm build        # 产出 dist/；生产口径写在 .env.production
pnpm preview      # 本地预览构建产物（注意地址是 /jobx-web/，不是站点根）
pnpm test         # cron 解析 / 预览 / 描述的单元测试
pnpm typecheck
```

## 部署到子路径

生产上前端挂在 `/jobx-web`，后端挂在 `/jobx-svr`。**这两件事都要前端配合**，三处配置缺一个就白屏或全 404：

| 配置 | 值 | 决定什么 |
| --- | --- | --- |
| `PUBLIC_BASE`（构建期） | `/jobx-web/` | `index.html` 里 `/assets/*.js` 的引用前缀 |
| 路由 basename | 自动取 `import.meta.env.BASE_URL` | 站内跳转与深链的路径前缀 |
| `VITE_API_BASE`（构建期） | `/jobx-svr` | 请求实际发往 `/jobx-svr/jobx/job/page` |

前两件事是同一个来源：`PUBLIC_BASE` 决定 Vite 的 `base`，`base` 又决定 `BASE_URL`，所以只填一处。默认值写在 `.env.production`（`pnpm build` 自动读取），临时换位置不用改文件：

```bash
PUBLIC_BASE=/jobx-web-test/ VITE_API_BASE=/jobx-svr-test pnpm build
```

nginx（同源部署，推荐）：

```nginx
location /jobx-web/ {
    alias /srv/jobx-web/;                        # dist/ 的内容
    try_files $uri $uri/ /jobx-web/index.html;    # 缺这行，刷新 /jobx-web/jobs 会 404
}

location /jobx-svr/ {
    proxy_pass http://127.0.0.1:9001/;            # 末尾斜杠必须有，见下
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
}

location /adm-rs-svr/ {                           # 登录 / 权限 / 菜单，与 VITE_AUTH_BASE 一致
    proxy_pass http://127.0.0.1:9007/;            # 同样剥掉前缀，后端看到 /adm/auth/me
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
}
```

`proxy_pass` 末尾那个斜杠是这里最容易踩的坑：jobx-svr 的路由本身就是 `/jobx/job/*`，框架的 `WebServerConfig` 没有 context-path 这类配置，服务端根本不认识 `/jobx-svr` 这一层。带斜杠 = 转发时剥掉前缀，后端看到 `/jobx/job/page`；不带斜杠 = 原样透传，后端看到 `/jobx-svr/jobx/job/page`，全站 404。

`alias` 用不利索的话，`root /srv;` + 目录名 `jobx-web` 效果一样。

**页面和后端不同源时**（不同端口或域名），`VITE_API_BASE` 要给绝对地址，并且后端得开 CORS——注意框架默认只放行 `GET/POST/HEAD`，`PUT`/`DELETE` 和 `X-User-Id` 都要显式加，否则预检就挂：

```toml
[web.cors]
allowed-origins = ["http://10.0.0.9:8080"]
allowed-methods = ["GET", "POST", "PUT", "DELETE"]
allowed-headers = ["Content-Type", "X-User-Id"]
```

能同源就别跨域：`X-User-Id` 是自定义头，跨源后每个请求都要多一次预检，而且两套配置容易漂。

**静态服务器配不了 `try_files`**：`VITE_ROUTER=hash pnpm build`，路由退化成 `/jobx-web/#/jobs`，刷新不再 404。hash 模式下 basename 会自动留空（带上去 react-router 匹配不上，整页空白）。

## 这个前端理解到的 JobX

三张表，一条链路：

| 概念 | 说明 |
| --- | --- |
| **计划（jobx_job）** | 「什么任务、谁来执行、多久一次」。`executor_code` 决定消息发到哪个 Redis Stream（`jobx:stream:{code}`）；`job_type` 是手动 / cron / 固定延迟 / 固定频率；`next_assign_ms` 与 `high_freq` 由服务端算，前端只读。 |
| **执行（jobx_task）** | 一次真实执行。调度器会**提前**建单（提前量 = `assign_lead_ms`），所以会看到「已分派但还没开始」的待执行态。 |
| **执行器（executor）** | 不落库，是编码约定；因此「执行器」页面展示的是按 `executor_code` 聚合的执行侧事实，而不是一份注册表。 |

界面按这条链路组织：

- **调度总览**：启用计划数、正在执行、24h 成功率、P95 耗时；按小时的成/败趋势；计划类型构成；即将分派（带倒计时，可直接触发）；最近失败（错误原文来自 `exec_detail`）。
- **任务计划**：搜索 + 状态/类型/执行器/创建时间范围过滤，行内启停、触发、编辑、删除；抽屉里按类型给出不同的调度表单，cron 会实时算「接下来 4 次」。
- **执行记录**：状态/来源/执行器/分派时间范围过滤，5 秒轮询（可关）；详情抽屉给出「分派 → 预计开始 → 开始执行 → 结束」的时间线，每步的间隔都算好了。
- **执行器**：每个编码一张卡，计划数、24h 执行量、成功率、平均耗时、24h 活跃度条。

## 接口约定（照抄后端，不猜）

- 响应统一是 `Ro<T>`：`result` 为 `1` 成功、`-1` 参数错、`-2` 警告、`-3` 失败，业务数据在 `extra`。`http.ts` 统一拆包，非 1 一律抛 `ApiError`；401/403 映射成会话失效/无权限，`-1`/`-3` 在服务端 `msg` 前加固定前缀，缺字段时才退回 `detail`。
- 每个请求必须带 `X-User-Id`（服务端 `get_current_user_id` 按 u64 解析，缺了/非法直接 400）。值来自登录会话里的账号 ID（免登录模式下固定 `0`），写入 `creater_id` / `updater_id`，界面上不再手填。
- 所有 `u64`（雪花 ID、毫秒时间戳）在 JSON 里是**字符串**——19 位超过 `Number.MAX_SAFE_INTEGER`，前端全程按字符串处理，只在展示时格式化。
- 分页参数是 `_page`（从 1 起）/ `_size` / `_keyword` / `_orderBy`（`字段:asc|desc`，字段用数据库列名，如 `next_assign_ms:asc`）；响应是 `PageRx`：`{ pageNum, total, list }`。前端始终以响应里的 `pageNum` 和 `total` 夹取页码，删除/轮询导致越界时自动回到最后一页。
- 过滤字段按 Bean Searcher 语法直传：等值 `field=value`，模糊 `field-op=ct`，范围 `field-op=ge`。时间范围在 UI 上是「24 小时 / 7 天 / 30 天」，请求时翻译成 `create_ms-op=ge`（计划）或 `assign_ms-op=ge`（执行记录）。
- `_keyword` 只对配置了 `like_columns` 的实体生效：计划表匹配 `name` / `executor_code` / `remark`，**cron 不参与**；执行记录表当前没有配置 `like_columns`，因此前端把关键字翻译成「纯数字按 `id` 精确匹配，其余按 `executor_code` 模糊匹配」。后端给 `jobx_task_dao` 补上 `like_columns` 后，这里可以退回 `_keyword`。
- CRUD 是宏生成的：`GET /jobx/job/page`、`GET /jobx/job/list`、`GET /jobx/job/{id}`、`POST /jobx/job`、`PUT /jobx/job`、`DELETE /jobx/job/{id}`、`POST /jobx/job/trigger`。任务侧同构。
- 删除计划受外键 `on delete restrict` 保护：有执行记录就删不掉。界面照实提示，并建议改用「停用」，不假装成功。

## Cron 处理

后端 `cron` crate 是 **6 段（秒在前）**，和运维习惯的 5 段 crontab 不同。`src/lib/cron.ts` 自己实现了解析与预览：

- 接受 5 / 6 段，5 段自动补 `0` 秒，落库前 `normalizeCron()` 统一成 6 段；
- 支持 `*` `?` `a` `a-b` `*/n` `a-b/n` `a/n`、列表、`JAN`/`MON` 缩写、`7`=周日；
- 「接下来 N 次」按天推进 + 命中日展开时/分/秒，不是逐秒试探；
- 人话描述拿不准就返回 `null`（界面显示「自定义节奏」），宁可不说也不猜错；
- 不支持的 Quartz 语法（`L` `W` `#`）直接报错——后端也不支持，预览不该比服务端更乐观。

## 结构

```
src/
├── App.tsx          # 菜单驱动路由：authz.menus → 侧边栏 + 路由（与 adm-web 同构）
├── lib/
│   ├── api/         # types（契约）/ http（Ro + X-User-Id）/ live / mock / index（模式切换）
│   ├── adm-api.ts   # 访问 adm：/me、改密码、个人资料
│   ├── auth-core.ts # auth-storage.ts # 登录态、authz 缓存（与 adm-web 同一份）
│   ├── types.ts     # Ro / PageRx / AdmMenuVo / Authz 等认证侧类型
│   ├── cron.ts      # 解析、next runs、中文描述
│   ├── metrics.ts   # 总览聚合（纯函数）
│   ├── time.ts      # 时间与时长格式化
│   └── utils.ts
├── auth/            # AuthContext（登录 / authz 查询 / 演示兜底）/ RequireAuth / perm（URN 前缀匹配）
├── hooks/           # react-query 封装、useNow、防抖
├── components/
│   ├── ui/          # primitives（Button/Field/Switch/Badge/Panel/Skeleton/StatCard…）/ overlay（Drawer/Toast/Confirm）/ OptionButtons
│   ├── layout/      # AppShell / nav（菜单树 + 图标）/ CommandPalette（⌘K）/ builtin-menus / data-mode
│   ├── charts.tsx   # Sparkline / TrendChart / ActivityStrip（手写 SVG，无图表库）
│   └── domain.tsx   # 类型徽标、执行器 chip、调度节奏
├── pages/           # registry（菜单 component → 页面 + 页面权限）/ LoginPage / NotFoundPage
└── features/        # overview / jobs / groups / tasks / executors
```

`components/ui`、`components/layout`、`auth`、`lib/auth-*.ts` 与 `styles.css` 都从 adm-web 同步过来（作用域类名换成 `jobx-*`），改公共组件先改 adm-web 再同步到这里，不要在 jobx 单独分叉。

展示口径统一在 `src/lib/time.ts`、`src/lib/utils.ts` 和 `src/components/domain.tsx`：空值一律 `--`（不用破折号/空字符串），长 ID 列表内截断并保留完整 `title`，毫秒时间戳按本地时区展示，负数耗时不出负数，24h 成功率在没有已完成样本时显示 `--` 而不是 100%。表格横向滚动时首列固定，键盘用户 Tab 到行后按 Enter/Space 打开详情。

列表页（任务计划 / 执行记录 / 计划分组）走 adm-web 的**满高布局**，新加列表页照这条链写：
页面根 `div.flex.min-h-0.flex-1.flex-col` → 卡片 `section.flex.min-h-0.flex-1.flex-col.overflow-hidden` →
工具栏 `shrink-0` / 表格体 `div.table-head.min-h-0.flex-1.overflow-auto` / 分页 `shrink-0`。
只有表格体在卡片内部滚动，表头由 `.table-head thead th` 吸顶（首末列层级更高，横向滚动不会被邻列盖住）；
空态、加载、错误三态要包进表格槽位里居中，否则撑满后它们会贴在卡片顶部。缺 `min-h-0` 会退化成整页滚动。

技术栈：React 19 + TypeScript + Vite + Tailwind CSS v4 + TanStack Query + Module Federation（远程模块名 `jobx-web`，暴露 `./jobx-app`，可被 adm-web 宿主加载）。没有 UI 组件库和图表库——面板、抽屉、堆叠柱、命令面板都是与 adm-web 共用的自有代码，样式令牌集中在 `styles.css` 的 `@theme` 里。

## 已知边界

- 统计是**浏览器侧聚合**（最近 1200 条执行记录）。后端没有统计接口，界面如实标注口径，不把样本当全量。
- 登录、权限、菜单全部依赖 adm-svr：它不可达时 live 模式会停在「权限加载失败」重试页，只有演示数据模式能靠内置菜单继续浏览（见上）。`jobx-svr` 自身仍按 `X-User-Id` 信任头部，真正的鉴权在网关 / adm 侧完成，这一点与 adm-web 一致。
- 移动端没有侧边栏，改为顶栏下方的横向页面导航；表格右侧操作区在窄屏下保持 36–44px 的触控高度，首列固定便于横向滑动时定位计划（分页用 adm 统一的 `Pagination`，按钮 32px 高）。
- 轮询而非推送。执行记录页 5s、其余 15s，页面隐藏时 `useNow` 停表、React Query 自动暂停。
