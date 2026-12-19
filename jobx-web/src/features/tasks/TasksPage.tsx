import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Activity, CircleSlash, RotateCcw } from "lucide-react";
import {
  Button,
  IconButton,
  Input,
  PageHeader,
  Pagination,
  PanelState,
  SearchInput,
  Select,
  Skeleton,
  Switch,
} from "@/components/ui/primitives";
import { OptionButtons } from "@/components/ui/OptionButtons";
import { SortTh, nextSort, orderByParam, type TableSort } from "@/components/ui/table-sort";
import { TableTools, type TableColumnOption } from "@/components/ui/table-tools";
import { useColumnResize } from "@/lib/table-resize";
import { useTablePrefs } from "@/lib/table-prefs";
import { useToast } from "@/components/ui/overlay";
import { StatusBadge, ExecutorChip } from "@/components/domain";
import { useTaskDetail, useTasksPage } from "@/hooks/use-tasks";
import { useAllJobs } from "@/hooks/use-jobs";
import { useDebounced } from "@/hooks/use-debounce";
import { useNow } from "@/hooks/use-now";
import {
  TASK_STATUS,
  TASK_TYPE,
  setDataMode,
  type Task,
  type TaskStatus,
  type TaskType,
} from "@/lib/api";
import {
  formatCompact,
  formatDuration,
  formatRelative,
  fromDateTimeLocal,
  toDateTimeLocal,
  toMs,
} from "@/lib/time";
import { isStaleTask } from "@/lib/metrics";
import { cn, shortId } from "@/lib/utils";
import { TaskDetailDrawer } from "./TaskDetailDrawer";

const PAGE_SIZE = 25;

type TimeRange = "all" | "1h" | "24h" | "7d" | "custom";

const TIME_RANGES: Array<{ value: TimeRange; label: string; ms?: number }> = [
  { value: "all", label: "全部时间" },
  { value: "1h", label: "1 小时内", ms: 3_600_000 },
  { value: "24h", label: "24 小时内", ms: 24 * 3_600_000 },
  { value: "7d", label: "7 天内", ms: 7 * 24 * 3_600_000 },
  { value: "custom", label: "自定义" },
];

export function TasksPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const now = useNow(1_000);

  const [keywordInput, setKeywordInput] = useState("");
  const keyword = useDebounced(keywordInput, 300);
  const [status, setStatus] = useState<TaskStatus | "all">(() => {
    if (!searchParams.has("status")) return "all";
    const raw = Number(searchParams.get("status"));
    return raw === 0 || raw === 1 || raw === 2 ? (raw as TaskStatus) : "all";
  });
  const [taskType, setTaskType] = useState<TaskType | "all">("all");
  const [executor, setExecutor] = useState("all");
  const [range, setRange] = useState<TimeRange>("all");
  const [rangeStart, setRangeStart] = useState<number | null>(null);
  const [rangeEnd, setRangeEnd] = useState<number | null>(null);
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [page, setPage] = useState(1);
  const { prefs, hidden, setHidden } = useTablePrefs("tasks");
  // 列宽拖拽：手柄自动挂到表头，宽度按业务列下标存在本地。
  const tableRef = useColumnResize("tasks");
  const [fullscreen, setFullscreen] = useState(false);

  // 列设置只暴露业务列；colN 是表格里的第 N 个单元格（序号列固定第 1 个）
  const HIDEABLE_COLUMNS: TableColumnOption[] = [
    { key: "col3", label: "状态" },
    { key: "col4", label: "执行器" },
    { key: "col5", label: "分派时间" },
    { key: "col6", label: "执行开始" },
    { key: "col7", label: "耗时" },
  ];
  const [auto, setAuto] = useState(true);
  const [selected, setSelected] = useState<Task | null>(null);
  const [sort, setSort] = useState<TableSort | null>(null);

  const changeSort = (field: string) => {
    setSort((current) => nextSort(current, field));
    setPage(1);
  };

  const changeRange = (next: TimeRange) => {
    setRange(next);
    if (next === "custom") {
      // 从当前快选窗口接着改；查询条件先撤掉，等用户点「应用」再生效，上界留空表示「至今」
      setCustomStart(toDateTimeLocal(rangeStart));
      setCustomEnd(toDateTimeLocal(rangeEnd));
      setRangeStart(null);
      setRangeEnd(null);
    } else {
      const span = TIME_RANGES.find((item) => item.value === next)?.ms;
      setRangeStart(span ? Date.now() - span : null);
      setRangeEnd(null);
    }
    setPage(1);
  };

  const applyCustomRange = () => {
    const start = fromDateTimeLocal(customStart);
    const rawEnd = fromDateTimeLocal(customEnd);
    // datetime-local 默认只到分钟；上界补到该分钟最后一秒，避免整分钟的记录被漏掉
    const end = rawEnd ? String(Number(rawEnd) + 59_999) : null;
    if (start && end && Number(start) > Number(end)) {
      toast.error("时间范围无效", "开始时间不能晚于结束时间");
      return;
    }
    setRangeStart(start ? Number(start) : null);
    setRangeEnd(end ? Number(end) : null);
    setPage(1);
  };

  // 重置：条件、时间窗口、排序一次清掉，页码回到第 1 页（「查询」在 jobx 是即时查询，故只留重置）
  const resetFilters = () => {
    setKeywordInput("");
    setStatus("all");
    setTaskType("all");
    setExecutor("all");
    setRange("all");
    setRangeStart(null);
    setRangeEnd(null);
    setCustomStart("");
    setCustomEnd("");
    setSort(null);
    setPage(1);
  };

  // 深链参数消费后只删除 status，避免把同时存在的其它参数（如 job）一并冲掉
  useEffect(() => {
    if (!searchParams.has("status")) return;
    const raw = Number(searchParams.get("status"));
    if (raw === 0 || raw === 1 || raw === 2) setStatus(raw as TaskStatus);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("status");
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

  const query = useMemo(
    () => ({
      keyword: keyword || undefined,
      status: status === "all" ? undefined : status,
      taskType: taskType === "all" ? undefined : taskType,
      executorCode: executor === "all" ? undefined : executor,
      // 时间基准在切换时固定，自动刷新不会让窗口一直向前滑动
      assignAfterMs: rangeStart ? String(rangeStart) : undefined,
      assignBeforeMs: rangeEnd ? String(rangeEnd) : undefined,
      page,
      size: PAGE_SIZE,
      orderBy: orderByParam(sort, "assign_ms:desc"),
    }),
    [keyword, status, taskType, executor, rangeStart, rangeEnd, page, sort],
  );

  const { data, isLoading, isFetching, error, refetch, dataUpdatedAt } = useTasksPage(query, {
    poll: auto,
  });
  const allJobs = useAllJobs();

  const detail = useTaskDetail(selected?.id ?? null);
  const jobById = useMemo(
    () => new Map((allJobs.data ?? []).map((job) => [job.id, job])),
    [allJobs.data],
  );

  const executors = useMemo(
    () => [...new Set((allJobs.data ?? []).map((job) => job.executorCode))].sort(),
    [allJobs.data],
  );

  const total = Number(data?.total ?? 0);
  const pageNum = Number(data?.pageNum ?? page);

  // 自动刷新会把「最后一页的最后几条」刷走，页码可能越界；夹回有效范围避免空白页
  useEffect(() => {
    if (!data) return;
    const pages = Math.max(1, Math.ceil(Number(data.total) / PAGE_SIZE));
    if (page > pages) setPage(pages);
  }, [data, page]);

  const filtered =
    keyword || status !== "all" || taskType !== "all" || executor !== "all" || range !== "all";

  const openDetail = (task: Task) => setSelected(task);
  // 抽屉是 memo 化的，onClose 必须是稳定引用（页面每秒会 tick 一次）
  const closeDetail = useCallback(() => setSelected(null), []);

  return (
    // 满高列：PageHeader 自然高，列表卡片吃满剩余高度（adm-web 列表页高度链）
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="执行记录"
        subtitle={
          <>
            每条 task 对应一次真实执行 · 共{" "}
            <span className="tnum font-mono text-ink-soft">{total}</span> 条记录
            {auto && (
              <span className="ml-2 inline-flex items-center gap-1.5 text-[11.5px] text-muted">
                <span className="relative flex size-1.5">
                  <span className="live-dot relative size-1.5 rounded-full bg-success" />
                </span>
                每 5s 刷新
              </span>
            )}
            {dataUpdatedAt ? (
              <span className="ml-2 text-[11.5px] text-muted/80">
                · 更新于 {formatCompact(dataUpdatedAt)}
              </span>
            ) : null}
          </>
        }
        actions={
          <>
            <label className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5">
              <span className="text-[11.5px] text-ink-soft">自动刷新</span>
              <Switch
                size="sm"
                checked={auto}
                onChange={(value) => {
                  setAuto(value);
                  if (value) toast.info("自动刷新已开启", "运行中的记录每 5 秒更新");
                }}
                label="自动刷新"
              />
            </label>
          </>
        }
      />

      {/* 列表卡片：工具栏 / 表格体 / 分页三段，只有表格体内部滚动 */}
      <section
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-hidden rounded-[14px] border border-line bg-surface shadow-panel",
          fullscreen && "fixed inset-0 z-[70] rounded-none",
        )}
      >
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-sunken/40 px-3 py-2.5">
          <SearchInput
            value={keywordInput}
            onChange={(value) => {
              setKeywordInput(value);
              setPage(1);
            }}
            placeholder="搜索执行编号或执行器名称…"
            ariaLabel="搜索执行记录"
            size="md"
            className="min-w-[200px] flex-1"
          />

          <OptionButtons
            ariaLabel="按执行状态筛选"
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            options={[
              { value: "all", label: "全部" },
              { value: TASK_STATUS.running, label: "运行中" },
              { value: TASK_STATUS.success, label: "成功" },
              { value: TASK_STATUS.failed, label: "失败" },
              { value: TASK_STATUS.skipped, label: "跳过" },
            ]}
          />

          <OptionButtons
            ariaLabel="按来源筛选"
            value={taskType}
            onChange={(value) => {
              setTaskType(value);
              setPage(1);
            }}
            options={[
              { value: "all", label: "全部来源" },
              { value: TASK_TYPE.immediate, label: "立即执行" },
              { value: TASK_TYPE.scheduled, label: "计划执行" },
            ]}
          />

          <Select
            value={executor}
            onChange={(event) => {
              setExecutor(event.target.value);
              setPage(1);
            }}
            className="h-9 shrink-0 basis-[142px] font-mono text-[12px]"
          >
            <option value="all">全部执行器</option>
            {executors.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </Select>

          <OptionButtons
            ariaLabel="按分派时间筛选"
            value={range}
            onChange={changeRange}
            options={TIME_RANGES.map((item) => ({ value: item.value, label: item.label }))}
          />

          {range === "custom" && (
            <div className="flex items-center gap-1.5">
              <Input
                type="datetime-local"
                value={customStart}
                onChange={(event) => setCustomStart(event.target.value)}
                aria-label="分派时间起始"
                title="分派时间起始（本地时间）"
                className="h-9 shrink-0 basis-[164px] text-[12px]"
              />
              <span className="text-[11px] text-muted">至</span>
              <Input
                type="datetime-local"
                value={customEnd}
                onChange={(event) => setCustomEnd(event.target.value)}
                aria-label="分派时间截止"
                title="分派时间截止（本地时间），留空表示至今"
                className="h-9 shrink-0 basis-[164px] text-[12px]"
              />
              <Button size="sm" onClick={applyCustomRange}>
                应用
              </Button>
            </div>
          )}

          <button
            type="button"
            onClick={resetFilters}
            aria-label="重置关键字与筛选条件"
            title="重置关键字与筛选条件"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-transparent text-muted transition-colors hover:bg-sunken hover:text-ink"
          >
            <RotateCcw size={15} />
          </button>

          <div className="ml-auto flex shrink-0 items-center gap-2.5 border-l border-line/70 pl-3">
            <TableTools
              columns={HIDEABLE_COLUMNS}
              hidden={hidden}
              onHiddenChange={setHidden}
              onRefresh={() => void refetch()}
              refreshing={isFetching}
              fullscreen={fullscreen}
              onToggleFullscreen={() => setFullscreen((current) => !current)}
              density={prefs.density}
            />
          </div>
        </div>

        {/* 表头与工具条始终保留；空 / 载 / 错三态只占用表体状态行。 */}
        <div
          className="table-head min-h-0 flex-1 overflow-auto"
          tabIndex={0}
          role="region"
          aria-label="执行记录表格，可横向滚动"
        >
            <table
              ref={tableRef}
                className="w-full min-w-[940px] border-separate border-spacing-0 text-left"
                data-density={prefs.density}
                data-hide={hidden.join(" ")}
              >
              <thead>
                <tr className="text-[11px] text-ink-soft">
                  <th className="col-seq px-2 py-2 font-semibold">序号</th>
                  <th className="col-sticky px-3 py-2 font-semibold">任务计划</th>
                  <SortTh className="px-4" label="状态" field="status" sort={sort} onSort={changeSort} />
                  <SortTh label="执行器" field="executor_code" sort={sort} onSort={changeSort} />
                  <SortTh label="分派时间" field="assign_ms" sort={sort} onSort={changeSort} />
                  <SortTh label="执行开始" field="exec_start_ms" sort={sort} onSort={changeSort} />
                  <th className="w-[92px] px-3 py-2 font-semibold">耗时</th>
                  <th className="col-sticky-right w-[96px] px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {error || isLoading || !data || data.list.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="border-b border-line px-3 py-2">
                      <div className="flex min-h-[240px] items-center justify-center">
                        {error ? (
                          <PanelState
                            icon={<CircleSlash className="size-4" />}
                            title="执行记录加载失败"
                            description={error.message}
                            action={
                              <div className="flex gap-2">
                                <Button size="sm" onClick={() => refetch()}>重试</Button>
                                <Button size="sm" variant="primary" onClick={() => setDataMode("mock")}>
                                  切换到演示数据
                                </Button>
                              </div>
                            }
                          />
                        ) : isLoading || !data ? (
                          <div className="w-full space-y-2 p-4">
                            {Array.from({ length: 8 }).map((_, index) => (
                              <Skeleton key={index} className="h-11" />
                            ))}
                          </div>
                        ) : (
                          <PanelState
                            icon={<Activity className="size-4" />}
                            title="没有执行记录"
                            description={
                              filtered
                                ? "当前筛选条件下没有匹配的执行记录，换个条件或清空筛选再试。"
                                : "还没有分派过任务。"
                            }
                            action={
                              filtered ? (
                                <Button
                                  size="sm"
                                  onClick={() => {
                                    setStatus("all");
                                    setTaskType("all");
                                    setExecutor("all");
                                    setRange("all");
                                    setRangeStart(null);
                                    setRangeEnd(null);
                                    setCustomStart("");
                                    setCustomEnd("");
                                    setKeywordInput("");
                                    setPage(1);
                                  }}
                                >
                                  清空筛选
                                </Button>
                              ) : undefined
                            }
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ) : data.list.map((task, index) => {
                  const job = task.jobId ? jobById.get(task.jobId) : undefined;
                  const start = toMs(task.execStartMs);
                  const end = toMs(task.execEndMs);
                  const duration = start !== null && end !== null ? end - start : null;
                  const queued = task.status === TASK_STATUS.running && start === null;
                  const stale = isStaleTask(task, now);

                  return (
                    <tr
                      key={task.id}
                      tabIndex={0}
                      aria-label={`查看执行记录 ${task.id} 的详情`}
                      onClick={() => openDetail(task)}
                      onKeyDown={(event) => {
                        // 行内的详情按钮自己会处理键盘，避免 Space/Enter 被行再拦一次
                        if (event.target !== event.currentTarget) return;
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openDetail(task);
                        }
                      }}
                      className="cursor-pointer transition-colors duration-150 hover:bg-row-hover focus-visible:bg-row-hover"
                    >
                      <td className="col-seq px-2 py-2.5">{index + 1}</td>
                      <td className="col-sticky max-w-[240px] px-3 py-2.5">
                        <div className="truncate text-[12.5px] font-medium text-ink">
                          {job?.name ??
                            (task.jobId ? (
                              <span title={task.jobId}>#{shortId(task.jobId)}</span>
                            ) : (
                              "-- 未关联计划"
                            ))}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-muted">
                          <span title={task.id}>#{shortId(task.id)}</span>
                          <span className="text-line-strong">·</span>
                          <span>{task.taskType === TASK_TYPE.immediate ? "立即" : "计划"}</span>
                        </div>
                      </td>

                      <td className="px-4 py-2.5">
                        <StatusBadge task={task} />
                      </td>

                      <td className="px-3 py-2.5">
                        <ExecutorChip code={task.executorCode} />
                        {task.executorInstance && (
                          <div className="mt-1 max-w-[170px] truncate font-mono text-[10px] text-muted">
                            {task.executorInstance}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5 text-right">
                        <div className="tnum text-[11.5px] text-ink-soft">
                          {formatCompact(task.assignMs)}
                        </div>
                        <div className="text-[10px] text-muted">
                          {formatRelative(task.assignMs, now)}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 text-right">
                        <div className="tnum text-[11.5px] text-ink-soft">
                          {start === null ? "--" : formatCompact(start)}
                        </div>
                        {task.scheduledExecStartMs && (
                          <div className="text-[10px] text-muted">
                            计划 {formatCompact(task.scheduledExecStartMs)}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5 text-right">
                        <span
                          className={cn(
                            "tnum font-mono text-[11.5px]",
                            duration !== null
                              ? "text-ink"
                              : stale
                                ? "text-danger"
                                : "text-muted",
                          )}
                          title={
                            stale
                              ? "状态长时间没有推进，执行器可能已经失联，系统会按设定自动回收"
                              : undefined
                          }
                        >
                          {duration !== null
                            ? formatDuration(duration)
                            : queued
                              ? stale
                                ? "待执行 · 已超时"
                                : "待执行"
                              : start !== null
                                ? formatDuration(now - start)
                                : "--"}
                        </span>
                      </td>

                      <td className="col-sticky-right w-[96px] px-4 py-2.5 text-right">
                        <IconButton
                          label="查看详情"
                          onClick={(event) => {
                            event.stopPropagation();
                            openDetail(task);
                          }}
                        >
                          <Activity className="size-3.5" />
                        </IconButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
        </div>

        {data && Number(data.total) > 0 && (
          <div className="shrink-0">
            <Pagination
              page={pageNum}
              size={PAGE_SIZE}
              total={Number(data.total)}
              onChange={setPage}
            />
          </div>
        )}
      </section>

      <TaskDetailDrawer
        task={detail.data ?? selected}
        job={
          (detail.data ?? selected)?.jobId
            ? jobById.get((detail.data ?? selected)?.jobId as string)
            : undefined
        }
        onClose={closeDetail}
      />
    </div>
  );
}
