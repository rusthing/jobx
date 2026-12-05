import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { LoginShell } from "@/login/LoginShell";

/**
 * # JobX 登录页
 *
 * 视图统一走 `login/LoginShell`；本文件只保留 returnUrl 安全校验、认证调用与跳转
 * （与 adm-web 的 LoginPage 同构）。业务错误文案由 auth-core 的 AuthError 提供。
 */

/** 只接受应用内绝对路径：拒绝 //host、反斜杠变形、控制字符，以及 /login 自跳转 */
function safeReturnUrl(raw: string | null): string {
  if (
    !raw ||
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.includes("\\") ||
    /[\u0000-\u001f]/.test(raw) ||
    raw.split(/[?#]/)[0] === "/login"
  ) {
    return "/";
  }
  return raw;
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnUrl = safeReturnUrl(params.get("returnUrl"));

  async function submit(account: string, password: string) {
    try {
      await login(account, password);
    } catch (reason) {
      throw reason instanceof Error ? reason : new Error("登录失败，请稍后重试");
    }
    navigate(returnUrl, { replace: true });
  }

  return <LoginShell brand="jobx" onSubmit={submit} />;
}
