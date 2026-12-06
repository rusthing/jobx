/**
 * 与 adm-api 的序列化形态一一对应（节选自 adm-web/src/lib/types.ts，只保留鉴权 / 菜单相关）；
 * 所有 u64（ID / 毫秒）在 JSON 里都是字符串。
 *
 * jobx-web 自 2026-12 起与 adm-web 同构：登录、权限、动态菜单全部来自 adm，
 * 本文件只放「认证 + 菜单」所需的类型；JobX 领域类型在 `lib/api/types.ts`。
 */

export type RoResult = 1 | -1 | -2 | -3;

export interface Ro<T = unknown> {
  result: RoResult;
  msg: string;
  timestamp: string;
  extra?: T;
  detail?: string;
  code?: string;
}

export interface PageRx<T> {
  pageNum: string;
  total: string;
  list: T[];
}

export interface AdmLoginVo {
  token: string;
  tokenType: string;
  expireMs: string;
  userId: string;
  name: string;
  nickName?: string;
  loginPswdDefault: boolean;
  /** 当前账号是否已设置审核口令 */
  auditPswdSet: boolean;
  loginLogId: string;
}

export interface AdmLogoutVo {
  logoutMs: string;
  loginLogId: string;
}

export interface AuditFields {
  createrId: string;
  createMs: string;
  updaterId: string;
  updateMs: string;
}

export interface AdmUserVo extends AuditFields {
  id: string;
  personId?: string;
  name: string;
  nickName?: string;
  mobile?: string;
  mobileVerified: boolean;
  email?: string;
  emailVerified: boolean;
  idCard?: string;
  realName?: string;
  realNameVerified: boolean;
  expireMs?: string;
  locked: boolean;
  failCount: number;
  lockUntilMs?: string;
  lastLoginMs?: string;
  remark?: string;
  enabled: boolean;
}

export interface AdmRoleVo extends AuditFields {
  id: string;
  groupId: string;
  name: string;
  sortOrder: number;
  remark?: string;
  enabled: boolean;
}

/** 菜单的 `component` 与前端 `pages/registry.ts` 的键一一对应 */
export interface AdmMenuVo extends AuditFields {
  id: string;
  appId: string;
  treeCode: string;
  code: string;
  name: string;
  path: string;
  component?: string;
  linkType: number;
  icon?: string;
  keepAlive: boolean;
  visible: boolean;
  remark?: string;
  enabled: boolean;
  /** 引用来源菜单 ID：非空表示这一行是聚合应用摘来的引用行 */
  refMenuId?: string;
  /** 引用来源应用 ID / 编码 / 入口前缀 / 菜单编码；非引用行为空 */
  refAppId?: string;
  refAppCode?: string;
  refAppHomeUrl?: string;
  refMenuCode?: string;
}

export interface AdmPermUrnItem {
  id: string;
  urn: string;
  enabled: boolean;
  remark?: string;
}

export interface AdmPermVo extends AuditFields {
  id: string;
  groupId: string;
  /** 权限作用的业务对象，直接存中文名（人员 / 组织 / 用户 / 角色 / 菜单 ...） */
  subject: string;
  opTypeCode: string;
  name: string;
  /** 一条权限可以挂多条 URN，URN 全局唯一（1:1 权限） */
  urns: string[];
  /** URN 明细（含逐条启用状态），供编辑页渲染开关 */
  urnItems: AdmPermUrnItem[];
  sortOrder: number;
  remark?: string;
  enabled: boolean;
}

export interface AdmAppVo extends AuditFields {
  id: string;
  code: string;
  name: string;
  /** 端类型：1-web、2-移动端、3-平板端、4-桌面客户端（`adm-api/src/dic/client_type.rs`） */
  clientType: number;
  homeUrl?: string;
  icon?: string;
  sortOrder: number;
  remark?: string;
  enabled: boolean;
}

export interface AuthSession {
  token: string;
  tokenType: string;
  expireMs: string;
  userId: string;
  name: string;
  nickName?: string;
  loginPswdDefault: boolean;
  /** 当前账号是否已设置审核口令 */
  auditPswdSet: boolean;
  loginLogId: string;
}

/** `GET /adm/auth/me` 的响应体：当前用户 + 角色 + 权限 + 可见菜单。 */
export interface AdmMeVo {
  user: AdmUserVo;
  roles: AdmRoleVo[];
  perms: AdmPermVo[];
  menus: AdmMenuVo[];
  permUrns: string[];
  /** 角色可见范围（领域 / 组织 / 应用三条轴）；后端按此强制过滤 */
  scopes: AdmRoleScopeVo[];
  /** 当前生效的首页配置（adm-web 的工作台用；jobx-web 不消费） */
  dashboard?: unknown;
}

/** 角色可见范围：领域 / 组织 / 应用三条轴各一张表，合并下发。 */
export interface AdmRoleScopeVo {
  id: string;
  roleId: string;
  roleName?: string;
  realmId?: string;
  orgId?: string;
  appId?: string;
  /** `realm` / `org` / `app` */
  scopeType: string;
}

export interface Authz {
  userId: string;
  roles: AdmRoleVo[];
  perms: AdmPermVo[];
  menus: AdmMenuVo[];
  /** 权限 URN，形如 `GET:/jobx/job` */
  permUrns: string[];
  /** 角色可见范围；仅用于展示，过滤由后端 DAO 层统一执行 */
  scopes: AdmRoleScopeVo[];
  dashboard?: unknown;
  loadedAt: string;
  /** 非空 = 这是演示数据模式下的内置兜底菜单（adm 不可达），值是失败原因 */
  builtinReason?: string;
}
