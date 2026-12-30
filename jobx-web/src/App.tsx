import type { ReactNode } from "react";
import { createElement, useEffect, useMemo } from "react";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Puzzle } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { ProfilePage } from "@/pages/ProfilePage";
import { appConfig } from "@/app.config";
import { RequireAuth, RequirePerm } from "@/auth/RequireAuth";
import { AppShell } from "@/components/layout/AppShell";
import { useScopedAppMenus } from "@/components/layout/use-shell-apps";
import { Badge, Button, EmptyState, PageHeader, Panel, Spinner } from "@/components/ui/primitives";
import { LoginPage } from "@/pages/LoginPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { PAGE_COMPONENTS, PAGE_PERMS, isRegisteredComponent } from "@/pages/registry";
import { subscribeDataMode } from "@/lib/api";
import { isCrossShell } from "@/lib/shell";
import type { AdmMenuVo } from "@/lib/types";

/**
 * 路由表本体（与 adm-web 的 App.tsx 同构，菜单驱动）：独立入口与联邦入口共用同一份实现。
 * Provider（QueryClient/Auth/Toast/Confirm）与 Router 由各自入口负责包裹。
 *
 * 菜单 `component` → 前端页面组件，登记处见 `pages/registry.ts`。
 * 侧栏只展示已登记组件的内链菜单；这里仍为未登记的 component 保留
 * `UnregisteredPage` 占位，直接访问 URL 时能看出是菜单配置问题。
 */

function UnregisteredPage({ menu }: { menu: AdmMenuVo }) {
  return (
    <div>
      <PageHeader
        title={menu.name}
        subtitle="这个页面暂时还打不开。"
        actions={<Badge tone="warn">未登记页面</Badge>}
      />
      <Panel title="页面暂不可用" description="这个页面暂时打不开，请联系管理员。">
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-warn-soft text-warn">
            <Puzzle size={22} />
          </div>
          <p className="max-w-md text-[12.5px] leading-relaxed text-muted">
            请让管理员核对菜单的组件配置，或升级到包含该页面的前端版本。
            该入口不会出现在侧栏，其余菜单与功能不受影响。
          </p>
          <Link
            to="/"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3.5 text-[13px] font-medium text-ink transition-colors hover:bg-sunken"
          >
            回到调度总览
          </Link>
        </div>
      </Panel>
    </div>
  );
}

function NoMenuPage() {
  return (
    <EmptyState
      title="没有可见菜单"
      description="当前账号还没有 JobX 的菜单，请让管理员在 adm 的「角色 → 授权」里分配。"
    />
  );
}

/** 首次登录/刷新后权限还没返回，避免直接落进 404。 */
function AuthzPendingPage() {
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center">
      <Spinner />
      <p className="text-[12.5px] text-muted">正在加载账号菜单与权限…</p>
    </div>
  );
}

/** 权限加载失败且没有缓存时给出可重试的具体原因，而不是伪装成 404 或空菜单。 */
function AuthzErrorPage({ message, onRetry }: { message?: string | null; onRetry: () => void }) {
  return (
    <EmptyState
      title="账号权限加载失败"
      description={
        message
          ? `无法读取账号权限信息：${message}。页面与菜单暂时不可用，可重试或重新登录。`
          : "无法读取账号权限信息，页面与菜单暂时不可用，可重试或重新登录。"
      }
      action={
        <Button variant="secondary" onClick={onRetry}>
          重新加载
        </Button>
      }
    />
  );
}

function LoginRoute() {
  const { session } = useAuth();
  return session ? <Navigate to="/" replace /> : <LoginPage />;
}

function Guarded({ perm, children }: { perm: string; children: ReactNode }) {
  return <RequirePerm perm={perm}>{children}</RequirePerm>;
}

function renderMenu(menu: AdmMenuVo) {
  const component = menu.component ? PAGE_COMPONENTS[menu.component] : undefined;
  if (!component) return <UnregisteredPage menu={menu} />;
  const page = createElement(component);
  const perm = menu.component ? PAGE_PERMS[menu.component] : undefined;
  return perm ? <Guarded perm={perm}>{page}</Guarded> : page;
}

/** 切换数据源（演示 / 实时）后必须清查询缓存，否则演示数据会混进实时视图 */
function DataModeBridge() {
  const client = useQueryClient();
  useEffect(
    () =>
      subscribeDataMode(() => {
        client.clear();
      }),
    [client],
  );
  return null;
}

export function AppRoutes() {
  const { authz, authzError, authzLoading, refreshAuthz } = useAuth();
  const {
    menus: scopedMenus,
    pending: appsPending,
    error: appsError,
    retry: retryApps,
  } = useScopedAppMenus(authz?.menus, authz?.ephemeral === true);

  // 路由以后端菜单为准：外链 / 停用菜单不注册，且同一路径只保留一条。
  // JobX 只有一个应用，按 treeCode 稳定排序后去重，结果可复现。
  // 根路径菜单（调度总览，path = "/"）不在这里注册：它由下面的 index 路由直接渲染，
  // 否则 `path=""` 与 `<Route index>` 同时匹配 "/"，解析结果取决于排序细节。
  const menuRoutes = useMemo(() => {
    const seen = new Set<string>();
    const routes: Array<{ path: string; menu: AdmMenuVo }> = [];
    const sorted = [...scopedMenus].sort(
      (a, b) => a.treeCode.localeCompare(b.treeCode) || a.id.localeCompare(b.id),
    );
    for (const menu of sorted) {
      if (!menu.component || menu.linkType !== 1 || menu.enabled === false) continue;
      // 跨壳引用行由侧栏直接拼地址跳过去，不注册本壳路由：注册出来只是一条必然
      // 渲染成占位页的路由，还会把 defaultPath 抢走。
      if (isCrossShell(menu)) continue;
      const path = menu.path.startsWith("/") ? menu.path.slice(1) : menu.path;
      if (!path || seen.has(path)) continue;
      seen.add(path);
      routes.push({ path, menu });
    }
    return routes;
  }, [scopedMenus]);

  const rootMenu = useMemo(
    () =>
      scopedMenus.find(
        (menu) =>
          menu.path === "/" &&
          menu.linkType === 1 &&
          menu.enabled !== false &&
          !isCrossShell(menu),
      ) ?? null,
    [scopedMenus],
  );

  // 没配根菜单时，首页落到第一个已登记的非根页面，避免落到占位页。
  const defaultPath =
    menuRoutes
      .filter(({ menu }) => isRegisteredComponent(menu.component))
      .map(({ menu }) => menu.path)
      .find((path) => path && path !== "/") ?? null;

  // 权限未返回或失败且无缓存时，直接访问任意深链都不应显示 404。
  const pendingFallback = (authzLoading && !authz) || appsPending;
  const errorFallback = (Boolean(authzError) && !authz) || Boolean(appsError);
  const scopeErrorMessage = appsError instanceof Error ? appsError.message : undefined;
  const retryScope = () => {
    if (appsError) retryApps();
    else refreshAuthz();
  };

  const indexElement = pendingFallback ? (
    <AuthzPendingPage />
  ) : errorFallback ? (
    <AuthzErrorPage message={scopeErrorMessage ?? authzError} onRetry={retryScope} />
  ) : rootMenu && appConfig.renderRootMenu ? (
    renderMenu(rootMenu)
  ) : defaultPath ? (
    <Navigate to={appConfig.homePath ?? defaultPath} replace />
  ) : (
    <NoMenuPage />
  );

  // 目录未就绪/失败时不能挂载静态业务路由或权限门，否则会抢先显示 404/拒绝页。
  const scopeGate = appsPending ? (
    <AuthzPendingPage />
  ) : appsError ? (
    <AuthzErrorPage message={scopeErrorMessage ?? authzError} onRetry={retryScope} />
  ) : null;
  if (scopeGate) return scopeGate;

  return (
    <>
      <DataModeBridge />
      <Routes>
        <Route path="/login" element={<LoginRoute />} />

        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route index element={indexElement} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="groups" element={<Navigate to="/jobs?groups=1" replace />} />
          {menuRoutes.map(({ path, menu }) => (
            <Route key={menu.id} path={path} element={renderMenu(menu)} />
          ))}
          <Route
            path="*"
            element={
              pendingFallback ? (
                <AuthzPendingPage />
              ) : errorFallback ? (
                <AuthzErrorPage message={scopeErrorMessage ?? authzError} onRetry={retryScope} />
              ) : (
                <NotFoundPage />
              )
            }
          />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}

/** 独立入口：Provider 与 Router 都在 main.tsx，这里只渲染路由表。 */
export function App() {
  return <AppRoutes />;
}
