import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  CircleSlash,
  Folder,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import {
  Badge,
  Button,
  CopyButton,
  IconButton,
  PageHeader,
  PanelState,
  ResetFiltersButton,
  SearchInput,
  Switch,
} from "@/components/ui/primitives";
import { OptionButtons } from "@/components/ui/OptionButtons";
import { orderByParam } from "@/lib/table-sort";
import { SpecTable, specColumnFilterParams, type SpecColumn, type SpecSort } from "@/components/SpecTable";
import { columnValuesLoader } from "@/lib/crud-api";

const loadColumnValues = columnValuesLoader("/jobx/job");
import type { ColumnFilterValues } from "@/components/crud/column-filter";
import { useConfirm, useToast } from "@/components/ui/overlay";
import { ExecutorChip, HighFreqBadge, JobTypeBadge, ScheduleText } from "@/components/domain";
import {
  useAllJobs,
  useJobDetail,
  useJobMutations,
  useJobsPage,
} from "@/hooks/use-jobs";
import { useAllGroups } from "@/hooks/use-groups";
import { useDebounced } from "@/lib/use-debounce";
import { useNow } from "@/hooks/use-now";
import { JOB_TYPE, JOB_TYPE_META, setDataMode, type Job } from "@/lib/api";
import { formatCompact, formatRelative } from "@/lib/time";
import { cn, shortId } from "@/lib/utils";
import { JobFormDrawer } from "./JobFormDrawer";
import { listImportConfig } from "@/lib/list-import";
import { GroupsPanel, type GroupSelection } from "@/features/groups/GroupsPanel";
import { SplitPane } from "@/components/ui/split-pane";

type Editor = { mode: "new" } | { mode: "edit"; job: Job } | null;
type TimeRange = "all" | "24h" | "7d" | "30d";

const PAGE_SIZE = 20;

const TIME_RANGES: Array<{ value: TimeRange; label: string; ms?: number }> = [
  { value: "all", label: "全部时间" },
  { value: "24h", label: "24 小时内", ms: 24 * 3_600_000 },
  { value: "7d", label: "7 天内", ms: 7 * 24 * 3_600_000 },
  { value: "30d", label: "30 天内", ms: 30 * 24 * 3_600_000 },
];

/** 列表导入：经 adm 代理走 IEH，逐行调用 `POST /jobx/job`。 */
const importConfig = listImportConfig({
  prefix: "/jobx/job",
  title: "任务计划",
  columns: [
    { label: "执行器编码", field: "executorCode", required: true },
    { label: "名称", field: "name", required: true },
    { label: "任务分组ID", field: "groupId" },
    { label: "参数", field: "params" },
    { label: "计划类型", field: "jobType", kind: 1, required: true },
    { label: "cron表达式", field: "cron" },
    { label: "固定间隔（毫秒）", field: "intervalDuration", kind: 1 },
    { label: "有效开始时间戳", field: "validBeginMs" },
    { label: "有效结束时间戳", field: "validEndMs" },
    { label: "分派提前毫秒数", field: "assignLeadMs", kind: 1 },
    { label: "Stream长度上限", field: "streamMaxLen", kind: 1 },
    { label: "任务保留时长（毫秒）", field: "taskExpireDuration", kind: 1 },
    { label: "备注", field: "remark" },
    { label: "启用", field: "enabled", kind: 3 },
  ],
});

export function JobsPage() {
  const toast = useToast();
  const now = useNow(1_000);
  const [searchParams, setSearchParams] = useSearchParams();

  const [keywordInput, setKeywordInput] = useState("");
  const keyword = useDebounced(keywordInput, 300);
  // 状态 / 类型 / 执行器 / 分组都是列筛选：表头漏斗一处维护，工具条不再重复出现
  const [colFilters, setColFilters] = useState<ColumnFilterValues>(() => {
    const preset = searchParams.get("executor");
    const presetGroup = searchParams.get("group");
    const initial: ColumnFilterValues = {};
    if (preset) initial.executor_code = { kind: "enum", values: [preset] };
    if (presetGroup) initial.group_id = { kind: "enum", values: [presetGroup] };
    return initial;
  });
  const [range, setRange] = useState<TimeRange>("all");
  const [rangeStart, setRangeStart] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [sorts, setSorts] = useState<SpecSort[]>([]);

  const changeRange = (next: TimeRange) => {
    setRange(next);
    const span = TIME_RANGES.find((item) => item.value === next)?.ms;
    setRangeStart(span ? Date.now() - span : null);
    setPage(1);
  };

  const [editor, setEditor] = useState<Editor>(null);
  const confirm = useConfirm();

  const allJobs = useAllJobs();
  const allGroups = useAllGroups();
  const { create, update, remove, trigger, setEnabled: toggleEnabledMutation } = useJobMutations();

  const executors = useMemo(
    () => [...new Set((allJobs.data ?? []).map((job) => job.executorCode))].sort(),
    [allJobs.data],
  );

  /*
   * 分组名走自己的全量查询再按 ID 映射，而不是让计划接口内联分组信息：
   * 后者会让每条计划都带一份分组快照，分组改名后同一页里能看到新旧两种叫法。
   */
  const groups = useMemo(() => allGroups.data ?? [], [allGroups.data]);
  const groupNames = useMemo(
    () => new Map(groups.map((item) => [item.id, item.name])),
    [groups],
  );

  /** 左侧分组选中项直接从表头列筛选派生，两处永远同一口径。 */
  const selectedGroup = useMemo<GroupSelection>(() => {
    const filter = colFilters.group_id;
    if (!filter) return "all";
    if (filter.kind === "empty" && filter.mode === "blank") return "__ungrouped";
    if (filter.kind === "enum" && filter.values.length === 1) return filter.values[0];
    return "all";
  }, [colFilters.group_id]);

  const selectGroup = (key: GroupSelection) => {
    setPage(1);
    setColFilters((prev) => {
      const next = { ...prev };
      if (key === "all") delete next.group_id;
      else if (key === "__ungrouped") next.group_id = { kind: "empty", mode: "blank" };
      else next.group_id = { kind: "enum", values: [key] };
      return next;
    });
  };

  /** 列声明：状态 / 类型 / 执行器 / 分组都在表头筛，工具条只留关键字与时间范围 */
  const columns: SpecColumn<Job>[] = [
    {
      key: "name",
      title: "计划",
      sortField: "name",
      render: (_value, job) => (
        <>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => openEdit(job)}
              className="truncate text-[13px] font-medium text-ink hover:text-accent"
            >
              {job.name}
            </button>
            {job.highFreq && <HighFreqBadge />}
          </div>
          <div className="mt-0.5 flex min-w-0 items-center gap-1">
            <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-muted/80" title={job.id}>#{shortId(job.id)}</span>
            <CopyButton value={job.id} label="复制编号" />
            {job.remark && <span className="truncate text-[10.5px] text-muted/80">· {job.remark}</span>}
          </div>
        </>
      ),
      filter: { field: "name", type: "text" },
    },
    {
      key: "group_id",
      title: "分组",
      sortField: "group_id",
      render: (_value, job) =>
        job.groupId ? (
          <Badge tone="neutral" className="max-w-full">
            <Folder className="size-2.5 shrink-0 opacity-70" />
            <span className="truncate">{groupNames.get(job.groupId) ?? job.groupId}</span>
          </Badge>
        ) : (
          <span className="text-[11.5px] text-muted/70">未分组</span>
        ),
      filter: { field: "group_id", type: "id", options: groups.map((item) => ({ value: item.id, label: item.name })), dbValues: true },
    },
    {
      key: "executor_code",
      title: "执行器",
      sortField: "executor_code",
      render: (_value, job) => <ExecutorChip code={job.executorCode} />,
      filter: { field: "executor_code", type: "code", options: executors.map((code) => ({ value: code, label: code })), dbValues: true },
    },
    {
      key: "job_type",
      title: "调度",
      render: (_value, job) => (
        <div className="flex items-start gap-2">
          <JobTypeBadge type={job.jobType} short />
          <ScheduleText job={job} dense />
        </div>
      ),
      filter: {
        field: "job_type",
        type: "number",
        options: Object.entries(JOB_TYPE_META).map(([value, meta]) => ({ value, label: meta.label })),
      },
    },
    {
      key: "next_assign_ms",
      title: "下次分派",
      sortField: "next_assign_ms",
      align: "right",
      render: (_value, job) => {
        const next = job.nextAssignMs;
        if (!next) {
          return <span className="text-[11.5px] text-muted">{job.jobType === JOB_TYPE.manual ? "手动" : "--"}</span>;
        }
        return (
          <>
            <div className="tnum font-mono text-[12px] text-ink">{formatRelative(next, now)}</div>
            <div className="text-[10px] text-muted">{formatCompact(next)}</div>
          </>
        );
      },
      filter: { field: "next_assign_ms", type: "datetime", precision: "datetime" },
    },
    {
      key: "enabled",
      title: "状态",
      fixed: "right",
      toggle: {},
      render: (_value, job) => (
        <Switch
          size="sm"
          checked={job.enabled}
          onChange={() => toggleEnabled(job)}
          disabled={toggleEnabledMutation.isPending && toggleEnabledMutation.variables?.id === job.id}
          label={`${job.enabled ? "停用" : "启用"} ${job.name}`}
          onText="启用"
          offText="停用"
        />
      ),
      filter: { field: "enabled", type: "boolean" },
    },
    {
      key: "ops",
      title: "操作",
      fixed: "right",
      render: (_value, job) => (
        <div className="flex items-center justify-end gap-0.5 opacity-70 transition-opacity group-hover:opacity-100">
          <IconButton label="立即触发" disabled={!job.enabled || trigger.isPending} onClick={() => handleTrigger(job)}>
            <Play className="size-3.5" />
          </IconButton>
          <IconButton label="编辑" onClick={() => openEdit(job)}>
            <Pencil className="size-3.5" />
          </IconButton>
          <IconButton label="删除" tone="danger" onClick={() => void askDelete(job)}>
            <Trash2 className="size-3.5" />
          </IconButton>
        </div>
      ),
    },
  ];


  const query = useMemo(
    () => ({
      keyword: keyword || undefined,
      ...specColumnFilterParams(columns, colFilters),
      // 时间范围在切换时取一次基准，避免轮询把「7 天内」变成滑动的窗口
      createdAfterMs: rangeStart ? String(rangeStart) : undefined,
      page,
      size: PAGE_SIZE,
      orderBy: orderByParam(sorts, "update_ms:desc"),
    }),
    [columns, colFilters, keyword, rangeStart, page, sorts],
  );

  const { data, isLoading, error, refetch } = useJobsPage(query);

  // 重置：关键字、筛选、时间窗口、排序一次清掉，页码回第 1 页（jobx 是即时查询，只需要重置）
  const resetFilters = () => {
    setKeywordInput("");
    setColFilters({});
    setRange("all");
    setRangeStart(null);
    setSorts([]);
    resetPage();
  };

  const urlJobId = searchParams.get("job");
  const detail = useJobDetail(urlJobId);

  /*
   * 深链：/jobs?new=1 打开新建；/jobs?job=<id> 打开编辑；/jobs?executor=&group= 预置筛选。
   * 只删除「本次已消费」的 key，不能一把清空 URL：/jobs?job=123&executor=x 里 job 的
   * 详情请求还在路上，清空会把 job 参数提前抹掉，编辑面板永远打不开。
   */
  useEffect(() => {
    const executorParam = searchParams.get("executor");
    const groupParam = searchParams.get("group");
    const isNew = searchParams.get("new") === "1";
    if (!executorParam && !groupParam && !isNew) return;

    if (executorParam) {
      setColFilters((prev) => ({ ...prev, executor_code: { kind: "enum", values: [executorParam] } }));
      setPage(1);
    }
    if (groupParam) {
      setColFilters((prev) => ({ ...prev, group_id: { kind: "enum", values: [groupParam] } }));
      setPage(1);
    }
    if (isNew) setEditor({ mode: "new" });

    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("executor");
        next.delete("group");
        next.delete("new");
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!urlJobId || !detail.data) return;
    setEditor({ mode: "edit", job: detail.data });
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("job");
        return next;
      },
      { replace: true },
    );
  }, [urlJobId, detail.data, setSearchParams]);

  // 删除最后一页最后一条、或从深链带着越界页码进来时，把页码夹回有效范围
  useEffect(() => {
    if (!data) return;
    const pages = Math.max(1, Math.ceil(Number(data.total) / PAGE_SIZE));
    if (page > pages) setPage(pages);
  }, [data, page]);

  const total = Number(data?.total ?? 0);
  const pageNum = Number(data?.pageNum ?? page);

  const resetPage = () => setPage(1);

  const openNew = () => setEditor({ mode: "new" });
  const openEdit = (job: Job) => setEditor({ mode: "edit", job });

  const handleSubmit = (input: Parameters<typeof create.mutate>[0]) => {
    const isEdit = "id" in input && Boolean(input.id);
    const mutation = isEdit ? update : create;
    mutation.mutate(input, {
      onSuccess: (saved) => {
        toast.success(isEdit ? "计划已更新" : "计划已创建", `${saved.name} · #${saved.id}`);
        setEditor(null);
      },
      onError: (mutationError) => toast.error("保存失败", mutationError.message),
    });
  };

  const handleTrigger = (job: Job) => {
    trigger.mutate(job.id, {
      onSuccess: (task) => toast.success(`已分派「${job.name}」`, `执行记录 #${task.id}`),
      onError: (mutationError) => toast.error("触发失败", mutationError.message),
    });
  };

  const toggleEnabled = (job: Job) => {
    toggleEnabledMutation.mutate(job, {
      onSuccess: (saved) =>
        toast.success(saved.enabled ? "已启用" : "已停用", saved.name),
      onError: (mutationError) => toast.error("切换失败", mutationError.message),
    });
  };

  // adm-web 的确认流程：confirm() 关掉对话框后再发请求，结果用 toast 回报
  const askDelete = async (job: Job) => {
    const ok = await confirm({
      title: `删除计划「${job.name}」？`,
      description: (
        <>
          服务端外键为 <code className="font-mono text-[11px]">on delete restrict</code>，
          若该计划已产生执行记录，删除会被拒绝 —— 那种情况下更合适的做法是停用。
        </>
      ),
      confirmText: "删除",
      tone: "danger",
      audit: true,
    });
    if (!ok) return;
    remove.mutate(job.id, {
      onSuccess: () => toast.success("计划已删除", job.name),
      onError: (mutationError) => toast.error("删除失败", mutationError.message),
    });
  };

  const filtered = Boolean(keyword) || Object.keys(colFilters).length > 0 || range !== "all";

  /*
   * JobFormDrawer 是 memo 化的（页面上有一个每秒 tick 的 now），所以传给它的回调必须引用
   * 稳定。`create` / `update` / `trigger` 这些 mutation 对象每次渲染都是新引用，直接
   * useCallback 会白搭 —— 用 ref 转发到最新的那个处理函数。
   */
  const editorRef = useRef<Editor>(null);
  const submitRef = useRef(handleSubmit);
  const triggerRef = useRef(handleTrigger);
  // 渲染期不写 ref，提交后再同步，避免并发渲染下读到中间态
  useEffect(() => {
    editorRef.current = editor;
    submitRef.current = handleSubmit;
    triggerRef.current = handleTrigger;
  });

  const closeEditor = useCallback(() => setEditor(null), []);
  const submitEditor = useCallback(
    (input: Parameters<typeof handleSubmit>[0]) => submitRef.current(input),
    [],
  );
  const isEditMode = editor?.mode === "edit";
  const triggerEditor = useMemo(() => {
    if (!isEditMode) return undefined;
    return () => {
      const current = editorRef.current;
      if (current?.mode === "edit") triggerRef.current(current.job);
    };
  }, [isEditMode]);

  return (
    // 满高列：PageHeader 自然高，左右分栏吃满剩余高度
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="任务计划"
        subtitle={
          <>
            每条计划绑定一个执行器编码与一种调度策略 · 共{" "}
            <span className="tnum font-mono text-ink-soft">{total}</span> 条
            {filtered ? "（已过滤）" : ""}
          </>
        }
        actions={
          <>
            <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={openNew}>
              新建计划
            </Button>
          </>
        }
      />

      <SplitPane
        direction="horizontal"
        storageKey="jobx-jobs-split-h"
        initial={280}
        min={220}
        max={420}
        label="调整计划分组与任务计划的宽度"
        className="min-h-0 flex-1"
        first={<GroupsPanel selected={selectedGroup} onSelect={selectGroup} />}
        second={
          <div className="flex min-h-0 flex-1 flex-col">
      {/* 列表卡片：工具栏 / 表格体 / 分页三段，只有表格体内部滚动 */}
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[14px] border border-line bg-surface shadow-panel">
        <SpecTable<Job>
          pageKey="jobs"
          importConfig={importConfig}
          minWidth={1200}
          columns={columns}
          dataSource={data?.list ?? []}
          rowKey="id"
          loading={isLoading}
          onReload={() => void refetch()}
          sorts={sorts}
          onSortsChange={(next) => { setPage(1); setSorts(next); }}
          columnFilters={colFilters}
          onColumnFiltersChange={(next) => { setPage(1); setColFilters(next); }}
          loadColumnValues={loadColumnValues}
          rowClassName={(job) => cn("group transition-colors hover:bg-row-hover", !job.enabled && "opacity-[0.72]")}
          toolbarLeft={
            <>
              <SearchInput
                value={keywordInput}
                onChange={(value) => { setKeywordInput(value); resetPage(); }}
                placeholder="搜索名称、执行器、备注…"
                ariaLabel="搜索任务计划"
                size="md"
                className="min-w-[200px] flex-1"
              />
              <OptionButtons
                ariaLabel="按创建时间筛选"
                value={range}
                onChange={changeRange}
                options={TIME_RANGES.map((item) => ({ value: item.value, label: item.label }))}
              />
              <ResetFiltersButton onReset={resetFilters} />
            </>
          }
          pagination={{ current: pageNum, pageSize: PAGE_SIZE, total: Number(data?.total ?? 0), onChange: (next) => setPage(next) }}
          locale={{
            emptyText: error ? (
              <PanelState
                icon={<CircleSlash className="size-4" />}
                title="计划列表加载失败"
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
                icon={<Search className="size-4" />}
                title={filtered ? "没有符合条件的计划" : "还没有任务计划"}
                description={
                  filtered
                    ? "换个关键词、清掉表头列筛选或扩大时间范围再试。"
                    : "创建第一条计划：选定执行器编码，再用 cron 或固定间隔描述它该多久跑一次。"
                }
                action={
                  filtered ? (
                    <Button size="sm" onClick={resetFilters}>清空筛选</Button>
                  ) : (
                    <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={openNew}>新建计划</Button>
                  )
                }
              />
            ),
          }}
        />
      </section>

      <p className="mt-3 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] leading-relaxed text-muted/80">
        <Badge tone="neutral" mono>
          next_assign_ms
        </Badge>
        由调度器按 cron / 间隔与有效窗口计算；停用或手动分派的计划该字段为空。
      </p>
          </div>
        }
      />

      <JobFormDrawer
        open={editor !== null}
        job={editor?.mode === "edit" ? editor.job : null}
        executors={executors}
        groups={groups}
        submitting={create.isPending || update.isPending}
        onClose={closeEditor}
        onSubmit={submitEditor}
        onTrigger={triggerEditor}
      />
    </div>
  );
}
