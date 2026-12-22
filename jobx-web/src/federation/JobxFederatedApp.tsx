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
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { AppRoutes } from "@/App";
import "@/app-navigation";
import { AuthProvider, useAuth } from "@/auth/AuthContext";
import { useScopedAppMenus } from "@/components/layout/use-shell-apps";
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
  /**
   * 宿主拿到的窗口内导航入口。交了就只换页面（保住窗口内的展开状态和草稿），
   * 不交则宿主退回「改 key 重挂」的老办法。
   */
  navRef?: { current: { go: (path: string) => void } | null };
}

const queryClient = new QueryClient({
  defaultOptions: {
    // 与独立入口、母版 adm-web 保持同一套默认值
    queries: { retry: 1, staleTime: 10_000, refetchOnWindowFocus: false },
  },
});

function RouteReporter({ onRoute }: { onRoute?: JobxFederatedProps["onRoute"] }) {
  const { pathname } = useLocation();
  const { authz } = useAuth();
  const { menus: scopedMenus } = useScopedAppMenus(authz?.menus, authz?.ephemeral === true);
  // 菜单来自 /adm/auth/me：首帧可能还没有，返回后由 title 的变化再报一次。
  const title = titleOfPath(pathname, scopedMenus);
  useEffect(() => {
    if (pathname === "/login") return; // 登录页不改窗口标题
    onRoute?.(pathname, title);
  }, [pathname, title, onRoute]);
  return null;
}

/**
 * 把窗口内的 navigate 交给宿主。
 *
 * uiam 标题栏的前进 / 后退优先走这里：只换当前页，窗口里的展开状态、表单草稿都留着。
 * 宿主拿不到这个入口（旧版远端模块，或组件还没挂上）时才退回「改 key 重挂远端组件」。
 * 用 replace 是因为历史由宿主统一记，子应用再 push 一条只会长出一份对不上的栈。
 */
function NavBridge({ navRef }: { navRef?: JobxFederatedProps["navRef"] }) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!navRef) return;
    navRef.current = { go: (path: string) => navigate(path, { replace: true }) };
    return () => {
      navRef.current = null;
    };
  }, [navRef, navigate]);
  return null;
}

export default function JobxFederatedApp({
  theme = "light",
  initialPath = "/",
  onRoute,
  navRef,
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
                <NavBridge navRef={navRef} />
                <AppRoutes />
              </ConfirmProvider>
            </ToastProvider>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </div>
  );
}
