import { afterEach, describe, expect, it, vi } from "vitest";
import { request } from "./http";
import { SESSION_EXPIRED_EVENT } from "../auth-core";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("jobx 领域 HTTP 会话失效", () => {
  it("HTTP 200 的 ADM00005 广播一次失效并保留业务 code", async () => {
    const host = new EventTarget();
    vi.stubGlobal("window", host);
    vi.stubGlobal("localStorage", { removeItem: vi.fn() });
    const expired = vi.fn();
    host.addEventListener(SESSION_EXPIRED_EVENT, expired);
    try {
      vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({
        result: -1,
        code: "ADM00005",
        msg: "登录已失效",
      })));
      await expect(request("/jobx/job/page")).rejects.toMatchObject({
        code: "ADM00005",
        status: 200,
      });
      expect(expired).toHaveBeenCalledTimes(1);
    } finally {
      host.removeEventListener(SESSION_EXPIRED_EVENT, expired);
    }
  });

  it("普通业务错误不触发会话失效", async () => {
    const host = new EventTarget();
    vi.stubGlobal("window", host);
    vi.stubGlobal("localStorage", { removeItem: vi.fn() });
    const expired = vi.fn();
    host.addEventListener(SESSION_EXPIRED_EVENT, expired);
    try {
      vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({
        result: -3,
        code: "JOBX00001",
        msg: "执行失败",
      })));
      await expect(request("/jobx/job/page")).rejects.toMatchObject({
        code: "JOBX00001",
      });
      expect(expired).not.toHaveBeenCalled();
    } finally {
      host.removeEventListener(SESSION_EXPIRED_EVENT, expired);
    }
  });
});
