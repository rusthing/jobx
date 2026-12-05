/**
 * 访问 adm 的接口（`VITE_AUTH_BASE` 前缀）：登录态、个人中心。
 *
 * JobX 业务接口走 `lib/api/http.ts`（`VITE_API_BASE`），两者基址不同，所以单独一份。
 * 响应同样是 `Ro<T>` 包装；401 统一交给 auth-core 清会话。
 */

import { AUTH_BASE, authHeaders, handleUnauthorized } from "@/lib/auth-core";
import type { AdmMeVo, AdmUserVo, Ro } from "@/lib/types";

export class AdmApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AdmApiError";
    this.status = status;
  }
}

async function admRequest<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { method = "GET", body } = init;
  let response: Response;
  try {
    response = await fetch(`${AUTH_BASE}${path}`, {
      method,
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...authHeaders(),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    throw new AdmApiError(`无法连接权限服务（adm）：${error instanceof Error ? error.message : String(error)}`, 0);
  }

  if (response.status === 401) handleUnauthorized();

  const text = await response.text();
  let payload: Ro<T> | undefined;
  try {
    payload = text ? (JSON.parse(text) as Ro<T>) : undefined;
  } catch {
    payload = undefined;
  }
  if (!response.ok || !payload || payload.result !== 1) {
    throw new AdmApiError(payload?.msg || payload?.detail || `HTTP ${response.status}`, response.status);
  }
  return payload.extra as T;
}

export interface ChangePasswordInput {
  /** 旧口令的一次摘要，64 位小写十六进制 */
  oldPswd: string;
  /** 新口令的一次摘要，64 位小写十六进制 */
  newPswd: string;
}

export const authApi = {
  /** 当前用户资料 + 角色 + 权限 + 可见菜单（真实 RBAC 聚合） */
  me: () => admRequest<AdmMeVo>("/adm/auth/me"),
  /** 个人中心改密：不复用 PUT /adm/user */
  changePassword: (body: ChangePasswordInput) =>
    admRequest("/adm/auth/change-password", { method: "POST", body }),
};

/** 个人中心只读 / 改自己；用户管理仍在 adm-web */
export const userApi = {
  get: (id: string) => admRequest<AdmUserVo>(`/adm/user/${encodeURIComponent(id)}`),
  modify: (body: Partial<AdmUserVo>) => admRequest("/adm/user", { method: "PUT", body }),
};
