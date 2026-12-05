import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getDataMode } from "@/lib/api";
import { authApi } from "@/lib/adm-api";
import { BUILTIN_MENUS, BUILTIN_PERM_URNS } from "@/components/layout/builtin-menus";
import {
  SESSION_EXPIRED_EVENT,
  clearAuthz,
  clearSession,
  readAuthz,
  readSession,
  saveAuthz,
  saveSession,
} from "@/lib/auth-storage";
import { loginWithPassword as loginApi, logoutRemote as logoutApi, startSessionWatch } from "@/lib/auth-core";
import type { AdmMeVo, AuthSession, Authz } from "@/lib/types";
import { matchPermUrn } from "@/auth/perm";

interface AuthContextValue {
  session: AuthSession | null;
  authz: Authz | null;
  authzError: string | null;
  /** 非空 = 当前用的是内置兜底菜单，值是失败原因（仅演示数据模式会出现） */
  authzBuiltin: string | null;
  authzLoading: boolean;
  login: (account: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshAuthz: () => Promise<void>;
  hasPerm: (urnPrefix: string) => boolean;
  updateSession: (patch: Partial<AuthSession>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * 把 `/adm/auth/me` 的聚合结果换成前端鉴权视图。
 *
 * `userId` 取自服务端返回的 `me.user`，不从本地 session 拼：一旦令牌与
 * 返回用户不一致（例如网关里残留了上一位用户的会话），立刻判为异常，
 * 而不是把别人的菜单和权限缓存到本地。
 */
async function loadAuthz(expectedUserId: string): Promise<Authz> {
  const me: AdmMeVo = (await authApi.me()) as AdmMeVo;
  if (!me) throw new Error("没有取到账号权限信息，请重新登录");
  if (me.user?.id !== expectedUserId) {
    throw new Error("账号信息与当前登录状态不一致，请重新登录");
  }
  return {
    userId: me.user.id,
    roles: me.roles ?? [],
    perms: me.perms ?? [],
    menus: me.menus ?? [],
    permUrns: me.permUrns ?? [],
    scopes: me.scopes ?? [],
    dashboard: me.dashboard as Authz["dashboard"],
    loadedAt: String(Date.now()),
  };
}

/**
 * 演示数据模式下的兜底：没有任何后端（连 adm 都没起）时，用内置菜单撑起页面，
 * 让「打开就能看」的演示不至于卡在「权限加载失败」。live 模式 / 生产不走这里。
 * `builtinReason` 记下失败原因，AppShell 据此提示而不是假装一切正常。
 */
function builtinAuthz(userId: string, reason: string): Authz {
  return {
    userId,
    roles: [],
    perms: [],
    menus: BUILTIN_MENUS,
    // 只给内置菜单对应页面的权限 URN，让演示态能打开这几页；真实权限仍以 adm 下发为准
    permUrns: BUILTIN_PERM_URNS,
    scopes: [],
    loadedAt: String(Date.now()),
    builtinReason: getDataMode() === "mock" ? reason : undefined,
  };
}

/**
 * 旧版本缓存曾用前端启发式拼权限，缺 menus / scopes 的直接作废；
 * 权限结构改造前的缓存里 `perms[].urn` 是单值、没有 `urns`，也一并作废，
 * 否则个人页会在刷新完成前读到 `undefined.length`。
 */
function cachedAuthzFor(userId: string): Authz | undefined {
  const cached = readAuthz();
  if (!cached || cached.userId !== userId) return undefined;
  if (!Array.isArray(cached.menus) || !Array.isArray(cached.scopes)) return undefined;
  if (!Array.isArray(cached.perms) || !cached.perms.every((perm) => Array.isArray(perm.urns))) {
    return undefined;
  }
  return cached;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [session, setSession] = useState<AuthSession | null>(() => readSession());
  const sessionKey = session?.userId ?? null;

  /**
   * `/me` 只由 React Query 管理：queryKey 带令牌，登录/切换账号天然只请求一次，
   * 不再出现「login 里手动拉一次 + effect 里又拉一次」的重复请求与竞态。
   * localStorage 缓存作为 initialData 先撑住首屏，随后必定后台刷新一次，
   * 保证后端改了授权不必重新登录就能生效。
   */
  const authzQuery = useQuery<Authz>({
    queryKey: ["authz", sessionKey],
    queryFn: async () => {
      try {
        return await loadAuthz(session!.userId);
      } catch (error) {
        if (getDataMode() !== "mock") throw error;
        return builtinAuthz(
          session!.userId,
          error instanceof Error ? error.message : "权限信息加载失败",
        );
      }
    },
    enabled: Boolean(session),
    staleTime: 0,
    initialDataUpdatedAt: 0,
    retry: 0,
    initialData: () => (session ? cachedAuthzFor(session.userId) : undefined),
  });

  const authz = authzQuery.data ?? null;
  const authzError = authzQuery.error
    ? authzQuery.error instanceof Error
      ? authzQuery.error.message
      : "权限信息加载失败"
    : null;
  /** 非空表示当前菜单是内置兜底（演示数据模式 + adm 不可达），不是后端下发的 */
  const authzBuiltin = authz?.builtinReason ?? null;
  const authzLoading = Boolean(session) && authzQuery.isPending && !authz;

  useEffect(() => {
    // 内置兜底菜单不落盘：它是演示态的临时结果，不该污染真正登录后缓存的权限视图
    if (authzQuery.data && !authzQuery.data.builtinReason) saveAuthz(authzQuery.data);
  }, [authzQuery.data]);

  /** 401 / 本地令牌过期：统一清会话、清查询缓存并带原地址回登录页。 */
  useEffect(() => {
    const onExpired = () => {
      if (!session) return;
      clearSession();
      clearAuthz();
      queryClient.clear();
      setSession(null);
      if (location.pathname !== "/login") {
        const returnUrl = `${location.pathname}${location.search}`;
        navigate(`/login?returnUrl=${encodeURIComponent(returnUrl)}`, { replace: true });
      }
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [session, navigate, location.pathname, location.search, queryClient]);

  /** 空闲时也按分钟检查一次过期，避免页面挂着不动时一直显示「已登录」。 */
  useEffect(() => startSessionWatch(), []);

  const login = useCallback(
    async (account: string, password: string) => {
      // 摘要由 auth-core 统一做（SM3），这里只传明文；令牌留在 HttpOnly Cookie 里
      const result = await loginApi(account.trim(), password);
      const next: AuthSession = {
        token: "",
        tokenType: result.tokenType,
        expireMs: result.expireMs,
        userId: result.userId,
        name: result.name,
        nickName: result.nickName,
        loginPswdDefault: result.loginPswdDefault,
        auditPswdSet: result.auditPswdSet,
        loginLogId: result.loginLogId,
      };
      // 切换用户时先清掉上一位用户的权限缓存与所有查询缓存（首页、列表、鉴权视图），
      // 否则 React Query 可能把上一位用户的数据带到新会话里。
      clearAuthz();
      queryClient.clear();
      saveSession(next);
      setSession(next);
      // 不在这里再拉一次 /me：setSession 换掉 queryKey 后由上面的 query 自动拉取。
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await logoutApi();
    } catch {
      /* 令牌已失效时登出接口可能返回业务错误；本地会话仍需清掉 */
    }
    clearSession();
    clearAuthz();
    queryClient.clear();
    // 免登录模式下 clearSession 不清除系统账号会话，这里以 readSession() 为准；
    // 需要登录时它返回 null，界面回到登录页。
    setSession(readSession());
  }, [queryClient]);

  const { refetch: refetchAuthz } = authzQuery;
  const refreshAuthz = useCallback(async () => {
    await refetchAuthz();
  }, [refetchAuthz]);

  const hasPerm = useCallback(
    (urnPrefix: string) => {
      if (!session || !authz) return false;
      // 按路径段边界匹配，避免 GET:/adm/role 误命中 GET:/adm/role-group。
      return matchPermUrn(authz.permUrns, urnPrefix);
    },
    [authz, session],
  );

  const updateSession = useCallback((patch: Partial<AuthSession>) => {
    setSession((current) => {
      if (!current) return current;
      const next = { ...current, ...patch };
      saveSession(next);
      return next;
    });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      authz,
      authzError,
      authzBuiltin,
      authzLoading,
      login,
      logout,
      refreshAuthz,
      hasPerm,
      updateSession,
    }),
    [
      session,
      authz,
      authzError,
      authzBuiltin,
      authzLoading,
      login,
      logout,
      refreshAuthz,
      hasPerm,
      updateSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth 必须在 AuthProvider 内使用");
  return context;
}
