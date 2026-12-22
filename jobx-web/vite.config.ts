/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { federation } from "@module-federation/vite";
import { fileURLToPath, URL } from "node:url";
import { scopeUtilities } from "./vite-plugin-scope-utilities.mjs";

/**
 * 开发期把 `/api` 反代到 JobX 服务端（默认 127.0.0.1:9001，见 jobx-svr.toml 的 web.port），
 * 并去掉 `/api` 前缀 —— 后端真实路径是 `/jobx/job/list` 这类，不带 `/api`。
 *
 * 登录、权限、动态菜单来自 adm（`VITE_AUTH_BASE`），开发期走 `/adm-rs-svr` 反代到
 * adm-svr（默认 127.0.0.1:9007），与生产环境的前缀一致。
 *
 * 换后端地址：VITE_PROXY_TARGET=http://10.0.0.7:9001 pnpm dev
 * 换权限服务：VITE_ADM_PROXY_TARGET=http://10.0.0.7:9007 pnpm dev
 *
 * 部署到子路径（例如 http://host/jobx-web/）时必须给 `PUBLIC_BASE`，它决定 index.html 里
 * 资源引用的前缀，必须和 nginx 的 location 一字不差，否则 `/assets/*.js` 全部 404：
 *   PUBLIC_BASE=/jobx-web/ pnpm build
 * 生产值写在 `.env.production`，`pnpm build` 会自动读取；临时覆盖用命令行环境变量（优先级更高）。
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const base = env.PUBLIC_BASE?.trim() || "/";
  const sharedReact = { singleton: true, allowNodeModulesSuffixMatch: true } as const;

  return {
    base,
    plugins: [
      // 联邦只暴露一个页面级模块；独立站照常 createRoot，两者共用 AppRoutes。
      federation({
        name: "jobx-web",
        filename: "remoteEntry.js",
        exposes: { "./jobx-app": "./src/federation/JobxFederatedApp.tsx" },
        shared: {
          react: sharedReact,
          "react/jsx-runtime": sharedReact,
          "react-dom": sharedReact,
          "react-dom/client": sharedReact,
        },
        // Tailwind 生成的 @theme 变量在页面样式里，必须随暴露模块一起出。
        bundleAllCSS: true,
        manifest: true,
        dts: false,
        // 不生成 @mf-types 类型包：同一 workspace 内各端直接引用源码类型，运行时不消费该 zip；
        // 构建容器里没有 zip 命令，插件只会留下 0 字节 @mf-types.zip 并让 mf-manifest 指向它。
      }),
      react(),
      tailwindcss(),
      // 把工具类作用域限制在 .jobx-federated 内，避免多联邦应用同名类互相覆盖
      scopeUtilities(".jobx-federated"),
    ],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    server: {
      port: 5180,
      // dev 下联邦 runtime 要用绝对地址取 remoteEntry.js，否则 uiam 会去自己的
      // 端口找，拿到 uiam 的 index.html。
      origin: env.VITE_DEV_ORIGIN?.trim() || "http://localhost:5180",
      proxy: {
        "/api": {
          target: env.VITE_PROXY_TARGET?.trim() || "http://127.0.0.1:9001",
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ""),
        },
        // 认证 / 菜单：/adm-rs-svr/adm/auth/me → adm-svr 的 /adm/auth/me
        "/adm-rs-svr": {
          target: env.VITE_ADM_PROXY_TARGET?.trim() || "http://127.0.0.1:9007",
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/adm-rs-svr/, ""),
        },
      },
    },
    preview: {
      port: 4180,
    },
    build: {
      target: "es2022",
      sourcemap: false,
    },
    test: {
      environment: "node",
      include: ["src/**/*.test.{ts,tsx}"],
    },
  };
});
