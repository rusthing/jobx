import { describe, expect, it } from "vitest";
import groupsPage from "./groups/GroupsPage.tsx?raw";
import jobsPage from "./jobs/JobsPage.tsx?raw";
import tasksPage from "./tasks/TasksPage.tsx?raw";

const cases = [
  {
    name: "计划分组",
    source: groupsPage,
    condition: "error || isLoading || groups.length === 0",
    colSpan: "colSpan={6}",
    errorTitle: "分组列表加载失败",
  },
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

describe.each(cases)("$name 三态保留表头", ({ source, condition, colSpan, errorTitle }) => {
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
