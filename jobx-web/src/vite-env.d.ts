/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 后端地址：留空 = 不连后端（默认走演示数据）；`/api` = 走 Vite 反代；生产通常是同源前缀 `/jobx-svr` */
  readonly VITE_API_BASE?: string;
  /** 本壳的应用编码（与 adm_app.code 对齐），跨壳引用判定用 */
  readonly VITE_APP_CODE?: string;
  /** 页面挂载路径前缀（构建期 PUBLIC_BASE 的产物），由 Vite 注入，形如 `/jobx-web/` 或 `/` */
  readonly BASE_URL: string;
  /** `hash` = 用 hash 路由，省掉静态服务器的 SPA 回退配置 */
  readonly VITE_ROUTER?: string;
  /** 认证模式：`required`（缺省）或 `disabled`（仅开发环境免登录） */
  readonly VITE_AUTH_MODE?: "required" | "disabled";
  /** 认证接口前缀，如留空或 `/admrs-svr` */
  readonly VITE_AUTH_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
