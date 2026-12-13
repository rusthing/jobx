import type { ComponentType } from "react";
import { ExecutorsPage } from "@/features/executors/ExecutorsPage";
import { GroupsPage } from "@/features/groups/GroupsPage";
import { JobsPage } from "@/features/jobs/JobsPage";
import { OverviewPage } from "@/features/overview/OverviewPage";
import { TasksPage } from "@/features/tasks/TasksPage";

/**
 * 菜单 `component` → 前端页面组件（与 adm-web 同构）。
 *
 * - 这里是唯一登记处：路由（App.tsx）与侧栏（layout/nav.ts）共用。
 * - 键与 `jobx/data/menu.jsonl` 的 `c` 字段一一对应；未登记的 component 不会出现在侧栏，
 *   直接访问 URL 时由 App 渲染 `UnregisteredPage` 占位，便于排查菜单配置。
 * - 新增页面：在这里登记组件，再到 adm 的菜单管理里配一条菜单（或补种子数据）。
 */
export const PAGE_COMPONENTS: Record<string, ComponentType> = {
  overview: OverviewPage,
  jobs: JobsPage,
  groups: GroupsPage,
  tasks: TasksPage,
  executors: ExecutorsPage,
};

/**
 * 页面级权限前缀（URN 形如 `GET:/jobx/job`）；后端菜单已按角色过滤，这里再做一层界面兜底。
 * 总览 / 执行器走白名单接口 `GET /jobx/overview/summary`，不设门。
 */
export const PAGE_PERMS: Record<string, string> = {
  jobs: "GET:/jobx/job/page",
  groups: "GET:/jobx/group/page",
  tasks: "GET:/jobx/task/page",
};

export const PAGE_PERM_EXCEPTIONS: Record<string, string> = {
  overview: "调度总览使用 GET:/jobx/overview/summary 聚合统计，无单一资源列表 URN",
  executors: "执行器不是独立资源，页面使用 GET:/jobx/overview/summary 的 executors 聚合；无单独 executor 查询 URN，复核：后端提供独立执行器查询或明确复用 overview 权限后",
};

/** 组件是否已注册；空 component（目录节点）不算。 */
export function isRegisteredComponent(component: string | undefined): boolean {
  return Boolean(component && PAGE_COMPONENTS[component]);
}
