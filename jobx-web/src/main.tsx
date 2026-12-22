import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, HashRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/auth/AuthContext";
import { ConfirmProvider, ToastProvider } from "@/components/ui/overlay";
import { App } from "@/App";
import "@/app-navigation";
import "./styles.css";

/*
 * 静态服务器不方便配 SPA 回退（`try_files $uri /jobx-web/index.html`）时，
 * 用 `VITE_ROUTER=hash` 退化成 hash 路由，刷新不会 404 —— 路径永远停在目录首页，
 * 路由挂在 `#` 后面。
 *
 * 部署在子路径时（PUBLIC_BASE=/jobx-web/），路由必须跟着挂同样的前缀，
 * 否则 `/jobx-web/jobs` 会被当成外部路径。hash 模式下 basename 必须留空。
 */
const basename = import.meta.env.VITE_ROUTER === "hash" ? "" : import.meta.env.BASE_URL.replace(/\/$/, "") || "/";
const useHashRouter = import.meta.env.VITE_ROUTER === "hash";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      // 与母版 adm-web 一致：10s 内复用缓存，窗口重新聚焦不自动重取（列表页频繁闪烁的来源）
      staleTime: 10_000,
      refetchOnWindowFocus: false,
    },
  },
});

/** AuthProvider 必须用 useNavigate / useLocation 处理 401，所以放在 Router 内层。 */
const tree = (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <ToastProvider>
        <ConfirmProvider>
          <App />
        </ConfirmProvider>
      </ToastProvider>
    </AuthProvider>
  </QueryClientProvider>
);

// 独立站根节点带上联邦作用域类：Tailwind 工具类收进了 @scope (.jobx-federated)，
// 独立入口也必须落在这个作用域内，样式才生效。
document.getElementById("root")!.classList.add("jobx-federated");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {useHashRouter ? <HashRouter>{tree}</HashRouter> : <BrowserRouter basename={basename}>{tree}</BrowserRouter>}
  </StrictMode>,
);
