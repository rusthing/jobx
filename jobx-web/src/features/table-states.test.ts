import { describe, expect, it } from "vitest";
import groupsManager from "./groups/GroupsManager.tsx?raw";
import jobsPage from "./jobs/JobsPage.tsx?raw";
import tasksPage from "./tasks/TasksPage.tsx?raw";

/** 已迁到母版 SpecTable 的页面：三态走 locale.emptyText，表头由表格统一渲染 */
const specCases = [
  { name: "计划分组", source: groupsManager, errorTitle: "分组列表加载失败" },
  { name: "任务计划", source: jobsPage, errorTitle: "计划列表加载失败" },
  { name: "执行记录", source: tasksPage, errorTitle: "执行记录加载失败" },
];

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
