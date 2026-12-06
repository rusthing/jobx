/**
 * `data/page-components.json` 与 `PAGE_COMPONENTS` 必须一致。
 *
 * 这份清单是给 `perm-sync` 用的：Rust 那边读不到前端的注册表，只能读数据文件。
 * 加了页面却忘了跑 `npm run manifest`，`perm-sync` 就会把合法菜单判成「组件没登记」，
 * 反过来删了页面又忘了更新，死链就会漏过去。所以用一条测试把它钉死：
 * 红了就 `npm run manifest`。
 */
import { describe, expect, it } from "vitest";
import { PAGE_COMPONENTS } from "./registry";
// `?raw` 而不是 node:fs：本仓 tsconfig 只声明了 vite/client 类型，没有 @types/node
import raw from "../../../data/page-components.json?raw";

interface Manifest {
  app: string;
  components: string[];
}

describe("页面组件清单", () => {
  const manifest = JSON.parse(raw) as Manifest;

  it("描述的是本壳（jobx）", () => {
    expect(manifest.app).toBe("jobx");
  });

  it("与 PAGE_COMPONENTS 的键完全一致（顺序无关）", () => {
    expect([...manifest.components].sort()).toEqual(Object.keys(PAGE_COMPONENTS).sort());
  });

  it("没有重复项", () => {
    expect(new Set(manifest.components).size).toBe(manifest.components.length);
  });
});
