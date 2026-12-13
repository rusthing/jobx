import type { AppConfig, Authz } from "@/lib/app-config";
import { getDataMode } from "@/lib/api";
import { BUILTIN_MENUS, BUILTIN_PERM_URNS } from "@/components/layout/builtin-menus";
import { DataModeBadge } from "@/components/layout/DataModeBadge";

/** jobx 外壳差异；公共 AppShell/AuthProvider 不写演示模式分支。 */
export const appConfig: AppConfig = {
  code: "jobx",
  scopeClass: "jobx-federated",
  brandName: "JobX 调度控制台",
  brandSubtitle: "任务 · 分组 · 执行记录",
  footerName: "JobX",
  footerDescription: "任务计划 · 执行记录 · 执行器",
  commandBrand: "jobx-web",
  shellPrefsKey: "jobx.shell.collapsed",
  renderRootMenu: true,
  homePath: null as string | null,
  authzFallback: (userId: string, reason: string): Authz | null => {
    if (getDataMode() !== "mock") return null;
    return {
      userId,
      roles: [],
      perms: [],
      menus: BUILTIN_MENUS,
      permUrns: BUILTIN_PERM_URNS,
      scopes: [],
      loadedAt: String(Date.now()),
      ephemeral: true,
      reason,
    } as Authz & { reason: string };
  },
  authzNotice: (authz: Authz): string | null => {
    const reason = (authz as Authz & { reason?: string }).reason;
    if (!authz.ephemeral || !reason) return null;
    return `权限服务（adm）不可达：${reason}。演示数据模式下已回退到内置菜单；联调登录与动态菜单请启动 adm-svr。`;
  },
  headerAccessory: DataModeBadge,
  fullBleed: null as ((pathname: string) => boolean) | null,
} as const;
