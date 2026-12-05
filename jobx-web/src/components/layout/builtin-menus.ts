import type { AdmMenuVo } from "@/lib/types";

/**
 * 内置菜单：与 `jobx/data/menu.jsonl` 保持一致（扁平 5 个叶子）。
 *
 * 只在「演示数据模式 + 权限服务（adm）不可达」时作为兜底，让没有任何后端的
 * 演示环境也能打开页面；live 模式与生产一律以 `/adm/auth/me` 下发的菜单为准，
 * 不走这里。菜单的增删改请在 adm 的菜单管理里做，这里只跟着种子数据同步。
 */
export const BUILTIN_MENUS: AdmMenuVo[] = [
  { id: "builtin-overview", appId: "jobx", treeCode: "001", code: "overview", name: "调度总览", path: "/", component: "overview", linkType: 1, icon: "layout-dashboard", keepAlive: false, visible: true, enabled: true, createrId: "0", createMs: "0", updaterId: "0", updateMs: "0" },
  { id: "builtin-jobs", appId: "jobx", treeCode: "002", code: "jobs", name: "任务计划", path: "/jobs", component: "jobs", linkType: 1, icon: "calendar-clock", keepAlive: false, visible: true, enabled: true, createrId: "0", createMs: "0", updaterId: "0", updateMs: "0" },
  { id: "builtin-groups", appId: "jobx", treeCode: "003", code: "groups", name: "计划分组", path: "/groups", component: "groups", linkType: 1, icon: "folder-open", keepAlive: false, visible: true, enabled: true, createrId: "0", createMs: "0", updaterId: "0", updateMs: "0" },
  { id: "builtin-tasks", appId: "jobx", treeCode: "004", code: "tasks", name: "执行记录", path: "/tasks", component: "tasks", linkType: 1, icon: "activity", keepAlive: false, visible: true, enabled: true, createrId: "0", createMs: "0", updaterId: "0", updateMs: "0" },
  { id: "builtin-executors", appId: "jobx", treeCode: "005", code: "executors", name: "执行器", path: "/executors", component: "executors", linkType: 1, icon: "boxes", keepAlive: false, visible: true, enabled: true, createrId: "0", createMs: "0", updaterId: "0", updateMs: "0" },
];

/**
 * 内置菜单对应的页面权限 URN，与 `jobx/data/route.jsonl` 的前缀一致
 * （任务计划 / 计划分组 / 执行记录三页有门，总览与执行器无门）。
 * 兜底态只给「能打开这几页」的演示权限，任何写操作仍会打到后端并按真实鉴权处理。
 */
export const BUILTIN_PERM_URNS = ["GET:/jobx/job", "GET:/jobx/group", "GET:/jobx/task"];
