import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { LoginShell } from "@/login/LoginShell";
import { resolveSelfLoginReturn } from "@/lib/login-return";

/**
 * # JobX 登录页
 *
 * 视图统一走 `login/LoginShell`；本文件只保留认证调用与跳转（returnUrl 校验统一用 `lib/login-return`）
 * （与 adm-web 的 LoginPage 同构）。业务错误文案由 auth-core 的 AuthError 提供。
 */

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnUrl = resolveSelfLoginReturn(params.get("returnUrl"));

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
