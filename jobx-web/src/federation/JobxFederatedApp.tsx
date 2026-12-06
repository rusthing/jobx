/**
 * 联邦入口：给 uiam 桌面用的页面级模块（与 adm-web 的 AdmFederatedApp 同构）。
 *
 * 独立入口的 Provider 树（QueryClient/Auth/Toast/Confirm）都在 main.tsx，
 * 这里原样重建一遍，只把 BrowserRouter 换成 MemoryRouter——路由被关在窗口内部，
 * 不碰宿主地址栏。AppRoutes 与独立入口共用，菜单渲染逻辑只有一份。
 *
 * 主题通过 props 传入：React 单例后 props 是最可靠的通道，宿主从 light 切到
 * dark 时这里直接重渲染根节点的 data-theme。
 *
 * 窗口标题必须报后端的菜单名（不是路径末段），且权限异步返回后要再报一次，
 * 否则 uiam 桌面标题栏会一直显示 `jobs` 这类 slug。取名规则见 ./title。
 */
import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { AppRoutes } from "@/App";
import { AuthProvider, useAuth } from "@/auth/AuthContext";
import { ConfirmProvider, ToastProvider } from "@/components/ui/overlay";
import { markFederated } from "@/lib/shell";
import { titleOfPath } from "./title";
import "@/styles.css";
import "./federation.css";

// 联邦窗口：跨壳引用要新开标签，整页跳会把宿主窗口带走。
// 这一行必须在模块加载时执行，组件挂载再写就晚了（首帧点击可能已经发生）。
markFederated();

export interface JobxFederatedProps {
  theme?: "light" | "dark";
  initialPath?: string;
  onRoute?: (path: string, title: string) => void;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 5_000, refetchOnWindowFocus: true },
  },
});

function RouteReporter({ onRoute }: { onRoute?: JobxFederatedProps["onRoute"] }) {
  const { pathname } = useLocation();
  const { authz } = useAuth();
  // 菜单来自 /adm/auth/me：首帧可能还没有，返回后由 title 的变化再报一次。
  const title = titleOfPath(pathname, authz?.menus ?? []);
  useEffect(() => {
    if (pathname === "/login") return; // 登录页不改窗口标题
    onRoute?.(pathname, title);
  }, [pathname, title, onRoute]);
  return null;
}

export default function JobxFederatedApp({
  theme = "light",
  initialPath = "/",
  onRoute,
}: JobxFederatedProps) {
  const entry = initialPath.startsWith("/") ? initialPath : "/";
  return (
    <div className="jobx-federated" data-theme={theme}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[entry]}>
          <AuthProvider>
            <ToastProvider>
              <ConfirmProvider>
                <RouteReporter onRoute={onRoute} />
                <AppRoutes />
              </ConfirmProvider>
            </ToastProvider>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </div>
  );
}
