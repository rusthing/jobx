import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Activity, CircleSlash, RotateCcw } from "lucide-react";
import {
  Button,
  IconButton,
  PageHeader,
  PanelState,
  SearchInput,
  Switch,
} from "@/components/ui/primitives";
import { orderByParam } from "@/components/ui/table-sort";
import { SpecTable, specColumnFilterParams, type SpecColumn, type SpecSort } from "@/components/SpecTable";
import type { ColumnFilterValues } from "@/components/crud/column-filter";
import { useToast } from "@/components/ui/overlay";
import { StatusBadge, ExecutorChip } from "@/components/domain";
import { useTaskDetail, useTasksPage } from "@/hooks/use-tasks";
import { useAllJobs } from "@/hooks/use-jobs";
import { useDebounced } from "@/hooks/use-debounce";
import { useNow } from "@/hooks/use-now";
import { TASK_STATUS, TASK_TYPE, setDataMode, type Task } from "@/lib/api";
import {
  formatCompact,
  formatDuration,
  formatRelative,
  toMs,
} from "@/lib/time";
import { isStaleTask } from "@/lib/metrics";
import { cn, shortId } from "@/lib/utils";
import { TaskDetailDrawer } from "./TaskDetailDrawer";

const PAGE_SIZE = 25;

export function TasksPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const now = useNow(1_000);

  const [keywordInput, setKeywordInput] = useState("");
  const keyword = useDebounced(keywordInput, 300);
  // 状态 / 来源 / 执行器 / 分派时间都是列筛选；深链 ?status=N 预置成枚举条件
  const [colFilters, setColFilters] = useState<ColumnFilterValues>(() => {
    if (!searchParams.has("status")) return {};
    const raw = Number(searchParams.get("status"));
    const initial: ColumnFilterValues = {};
    if (raw === 0 || raw === 1 || raw === 2) initial.status = { kind: "enum", values: [String(raw)] };
    return initial;
  });
  const [page, setPage] = useState(1);
  const [auto, setAuto] = useState(true);
  const [selected, setSelected] = useState<Task | null>(null);
  const [sort, setSort] = useState<SpecSort | null>(null);

  // 重置：条件、时间窗口、排序一次清掉，页码回到第 1 页（「查询」在 jobx 是即时查询，故只留重置）
  const resetFilters = () => {
    setKeywordInput("");
    setColFilters({});
    setSort(null);
    setPage(1);
  };

  // 深链参数消费后只删除 status，避免把同时存在的其它参数（如 job）一并冲掉
  useEffect(() => {
    if (!searchParams.has("status")) return;
    const raw = Number(searchParams.get("status"));
    if (raw === 0 || raw === 1 || raw === 2) {
      setColFilters((prev) => ({ ...prev, status: { kind: "enum", values: [String(raw)] } }));
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("status");
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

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

  /** 列声明：状态 / 来源 / 执行器 / 分派时间都在表头筛，工具条只留关键字 */
  const columns: SpecColumn<Task>[] = [
    {
      key: "job",
      title: "任务计划",
      render: (_value, task) => {
        const job = task.jobId ? jobById.get(task.jobId) : undefined;
        return (
          <>
            <div className="truncate text-[12.5px] font-medium text-ink">
              {job?.name ??
                (task.jobId ? <span title={task.jobId}>#{shortId(task.jobId)}</span> : "-- 未关联计划")}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-muted">
              <span title={task.id}>#{shortId(task.id)}</span>
              <span className="text-line-strong">·</span>
              <span>{task.taskType === TASK_TYPE.immediate ? "立即" : "计划"}</span>
            </div>
          </>
        );
      },
      filter: { field: "keyword", type: "text" },
    },
    {
      key: "status",
      title: "状态",
      sortField: "status",
      render: (_value, task) => <StatusBadge task={task} />,
      filter: {
        field: "status",
        type: "number",
        options: [
          { value: String(TASK_STATUS.running), label: "运行中" },
          { value: String(TASK_STATUS.success), label: "成功" },
          { value: String(TASK_STATUS.failed), label: "失败" },
          { value: String(TASK_STATUS.skipped), label: "跳过" },
        ],
      },
    },
    {
      key: "executor_code",
      title: "执行器",
      sortField: "executor_code",
      render: (_value, task) => (
        <>
          <ExecutorChip code={task.executorCode} />
          {task.executorInstance && (
            <div className="mt-1 max-w-[170px] truncate font-mono text-[10px] text-muted">{task.executorInstance}</div>
          )}
        </>
      ),
      filter: { field: "executor_code", type: "code", options: executors.map((code) => ({ value: code, label: code })) },
    },
    {
      key: "assign_ms",
      title: "分派时间",
      sortField: "assign_ms",
      align: "right",
      render: (_value, task) => (
        <>
          <div className="tnum text-[11.5px] text-ink-soft">{formatCompact(task.assignMs)}</div>
          <div className="text-[10px] text-muted">{formatRelative(task.assignMs, now)}</div>
        </>
      ),
      filter: { field: "assign_ms", type: "datetime", precision: "datetime" },
    },
    {
      key: "exec_start_ms",
      title: "执行开始",
      sortField: "exec_start_ms",
      align: "right",
      render: (_value, task) => {
        const start = toMs(task.execStartMs);
        return (
          <>
            <div className="tnum text-[11.5px] text-ink-soft">{start === null ? "--" : formatCompact(start)}</div>
            {task.scheduledExecStartMs && (
              <div className="text-[10px] text-muted">计划 {formatCompact(task.scheduledExecStartMs)}</div>
            )}
          </>
        );
      },
      filter: { field: "exec_start_ms", type: "datetime", precision: "datetime" },
    },
    {
      key: "duration",
      title: "耗时",
      align: "right",
      render: (_value, task) => {
        const start = toMs(task.execStartMs);
        const end = toMs(task.execEndMs);
        const duration = start !== null && end !== null ? end - start : null;
        const queued = task.status === TASK_STATUS.running && start === null;
        const stale = isStaleTask(task, now);
        return (
          <span
            className={cn(
              "tnum font-mono text-[11.5px]",
              duration !== null ? "text-ink" : stale ? "text-danger" : "text-muted",
            )}
            title={stale ? "状态长时间没有推进，执行器可能已经失联，系统会按设定自动回收" : undefined}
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
        );
      },
    },
    {
      key: "ops",
      title: "操作",
      width: 72,
      render: (_value, task) => (
        <IconButton label="查看详情" onClick={(event) => { event.stopPropagation(); openDetail(task); }}>
          <Activity className="size-3.5" />
        </IconButton>
      ),
    },
  ];

  const query = useMemo(
    () => ({
      keyword: keyword || undefined,
      // 分派时间范围也由列筛选给出（两端都在时是 bt），自动刷新不会让窗口向前滑动
      ...specColumnFilterParams(columns, colFilters),
      page,
      size: PAGE_SIZE,
      orderBy: orderByParam(sort, "assign_ms:desc"),
    }),
    [columns, colFilters, keyword, page, sort],
  );

  const { data, isLoading, error, refetch, dataUpdatedAt } = useTasksPage(query, { poll: auto });
  const total = Number(data?.total ?? 0);
  const pageNum = Number(data?.pageNum ?? page);

  // 自动刷新会把「最后一页的最后几条」刷走，页码可能越界；夹回有效范围避免空白页
  useEffect(() => {
    if (!data) return;
    const pages = Math.max(1, Math.ceil(Number(data.total) / PAGE_SIZE));
    if (page > pages) setPage(pages);
  }, [data, page]);

  const filtered = Boolean(keyword) || Object.keys(colFilters).length > 0;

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
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[14px] border border-line bg-surface shadow-panel">
        <SpecTable<Task>
          pageKey="tasks"
          minWidth={940}
          columns={columns}
          dataSource={data?.list ?? []}
          rowKey="id"
          loading={isLoading}
          onReload={() => void refetch()}
          sort={sort}
          onSortChange={(next) => { setPage(1); setSort(next); }}
          columnFilters={colFilters}
          onColumnFiltersChange={(next) => { setPage(1); setColFilters(next); }}
          rowClassName={() => "cursor-pointer transition-colors duration-150 hover:bg-row-hover focus-visible:bg-row-hover"}
          onRow={(task) => ({ onClick: () => openDetail(task) })}
          toolbarLeft={
            <>
              <SearchInput
                value={keywordInput}
                onChange={(value) => { setKeywordInput(value); setPage(1); }}
                placeholder="搜索执行编号或执行器名称…"
                ariaLabel="搜索执行记录"
                size="md"
                className="min-w-[200px] flex-1"
              />
              <button
                type="button"
                onClick={resetFilters}
                aria-label="重置关键字与筛选条件"
                title="重置关键字与筛选条件"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-transparent text-muted transition-colors hover:bg-sunken hover:text-ink"
              >
                <RotateCcw size={15} />
              </button>
            </>
          }
          pagination={{ current: pageNum, pageSize: PAGE_SIZE, total: Number(data?.total ?? 0), onChange: (next) => setPage(next) }}
          locale={{
            emptyText: error ? (
              <PanelState
                icon={<CircleSlash className="size-4" />}
                title="执行记录加载失败"
                description={error.message}
                action={
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => refetch()}>重试</Button>
                    <Button size="sm" variant="primary" onClick={() => setDataMode("mock")}>切换到演示数据</Button>
                  </div>
                }
              />
            ) : (
              <PanelState
                icon={<Activity className="size-4" />}
                title="没有执行记录"
                description={filtered ? "当前筛选条件下没有匹配的执行记录，换个条件或清空筛选再试。" : "还没有分派过任务。"}
                action={filtered ? <Button size="sm" onClick={resetFilters}>清空筛选</Button> : undefined}
              />
            ),
          }}
        />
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
