import { describe, expect, it } from "vitest";
import groupsPage from "./groups/GroupsPage.tsx?raw";
import jobsPage from "./jobs/JobsPage.tsx?raw";
import tasksPage from "./tasks/TasksPage.tsx?raw";

/** 已迁到母版 SpecTable 的页面：三态走 locale.emptyText，表头由表格统一渲染 */
const specCases = [{ name: "计划分组", source: groupsPage, errorTitle: "分组列表加载失败" }];

describe.each(specCases)("$name 三态不整表替换", ({ source, errorTitle }) => {
  it("使用 SpecTable，错误态可重试", () => {
    expect(source).toMatch(/<SpecTable</);
    expect(source).toContain("onReload={() => void refetch()}");
    expect(source).toContain("emptyText:");
    expect(source).toContain(errorTitle);
    expect(source).toContain("onClick={() => refetch()}");
    expect(source).not.toContain("<tbody");
  });
});

const legacyCases = [
  {
    name: "任务计划",
    source: jobsPage,
    condition: "error || isLoading || !data || data.list.length === 0",
    colSpan: "colSpan={8}",
    errorTitle: "计划列表加载失败",
  },
  {
    name: "执行记录",
    source: tasksPage,
    condition: "error || isLoading || !data || data.list.length === 0",
    colSpan: "colSpan={8}",
    errorTitle: "执行记录加载失败",
  },
];

describe.each(legacyCases)("$name 三态保留表头", ({ source, condition, colSpan, errorTitle }) => {
  it("状态分支位于 tbody，表格与 thead 不被整表替换", () => {
    const conditionAt = source.indexOf(condition);
    expect(conditionAt).toBeGreaterThan(source.indexOf("<tbody>"));
    expect(source.indexOf("<thead>")).toBeLessThan(conditionAt);
    expect(source).toContain(colSpan);
    expect(source).toContain(errorTitle);
    expect(source).toContain("onRefresh={() => void refetch()}");
    expect(source.slice(conditionAt).slice(0, 1600)).toContain("onClick={() => refetch()}");
  });
});
