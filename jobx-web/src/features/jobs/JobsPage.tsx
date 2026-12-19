import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  CircleSlash,
  Folder,
  FolderCog,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import {
  Badge,
  Button,
  CopyButton,
  IconButton,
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
import { useConfirm, useToast } from "@/components/ui/overlay";
import { ExecutorChip, HighFreqBadge, JobTypeBadge, ScheduleText } from "@/components/domain";
import {
  useAllJobs,
  useJobDetail,
  useJobMutations,
  useJobsPage,
} from "@/hooks/use-jobs";
import { useAllGroups } from "@/hooks/use-groups";
import { useDebounced } from "@/hooks/use-debounce";
import { useNow } from "@/hooks/use-now";
import {
  JOB_TYPE,
  JOB_TYPE_META,
  setDataMode,
  type Job,
  type JobType,
} from "@/lib/api";
import { formatCompact, formatRelative } from "@/lib/time";
import { cn, shortId } from "@/lib/utils";
import { JobFormDrawer } from "./JobFormDrawer";

type Editor = { mode: "new" } | { mode: "edit"; job: Job } | null;
type EnabledFilter = "all" | "enabled" | "disabled";
type TimeRange = "all" | "24h" | "7d" | "30d";

const PAGE_SIZE = 20;

const TIME_RANGES: Array<{ value: TimeRange; label: string; ms?: number }> = [
  { value: "all", label: "全部时间" },
  { value: "24h", label: "24 小时内", ms: 24 * 3_600_000 },
  { value: "7d", label: "7 天内", ms: 7 * 24 * 3_600_000 },
  { value: "30d", label: "30 天内", ms: 30 * 24 * 3_600_000 },
];

export function JobsPage() {
  const toast = useToast();
  const now = useNow(1_000);
  const [searchParams, setSearchParams] = useSearchParams();

  const [keywordInput, setKeywordInput] = useState("");
  const keyword = useDebounced(keywordInput, 300);
  const [type, setType] = useState<JobType | "all">("all");
  const [enabled, setEnabled] = useState<EnabledFilter>("all");
  const [executor, setExecutor] = useState(() => searchParams.get("executor") ?? "all");
  // 分组管理页的「计划数」深链进来：/jobs?group=<id>
  const [group, setGroup] = useState(() => searchParams.get("group") ?? "all");
  const [range, setRange] = useState<TimeRange>("all");
  const [rangeStart, setRangeStart] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<TableSort | null>(null);
  const { prefs, hidden, setHidden } = useTablePrefs("jobs");
  // 列宽拖拽：手柄自动挂到表头，宽度按业务列下标存在本地。
  const tableRef = useColumnResize("jobs");
  const [fullscreen, setFullscreen] = useState(false);

  // 列设置只暴露业务列；colN 是表格里的第 N 个单元格（序号列固定第 1 个）
  const HIDEABLE_COLUMNS: TableColumnOption[] = [
    { key: "col3", label: "分组" },
    { key: "col4", label: "执行器" },
    { key: "col5", label: "调度" },
    { key: "col6", label: "下次分派" },
    { key: "col7", label: "状态" },
  ];

  const changeRange = (next: TimeRange) => {
    setRange(next);
    const span = TIME_RANGES.find((item) => item.value === next)?.ms;
    setRangeStart(span ? Date.now() - span : null);
    setPage(1);
  };

  const [editor, setEditor] = useState<Editor>(null);
  const confirm = useConfirm();

  const query = useMemo(
    () => ({
      keyword: keyword || undefined,
      jobType: type === "all" ? undefined : type,
      enabled: enabled === "all" ? undefined : enabled === "enabled",
      executorCode: executor === "all" ? undefined : executor,
      groupId: group === "all" ? undefined : group,
      // 时间范围在切换时取一次基准，避免轮询把「7 天内」变成滑动的窗口
      createdAfterMs: rangeStart ? String(rangeStart) : undefined,
      page,
      size: PAGE_SIZE,
      orderBy: orderByParam(sort, "update_ms:desc"),
    }),
    [keyword, type, enabled, executor, group, rangeStart, page, sort],
  );

  const { data, isLoading, isFetching, error, refetch } = useJobsPage(query);

  // 重置：关键字、筛选、时间窗口、排序一次清掉，页码回第 1 页（jobx 是即时查询，只需要重置）
  const resetFilters = () => {
    setKeywordInput("");
    setType("all");
    setEnabled("all");
    setExecutor("all");
    setGroup("all");
    setRange("all");
    setRangeStart(null);
    setSort(null);
    resetPage();
  };
  const allJobs = useAllJobs();
  const allGroups = useAllGroups();
  const { create, update, remove, trigger, setEnabled: toggleEnabledMutation } = useJobMutations();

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
      setExecutor(executorParam);
      setPage(1);
    }
    if (groupParam) {
      setGroup(groupParam);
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

  const total = Number(data?.total ?? 0);
  const pageNum = Number(data?.pageNum ?? page);

  /*
   * 「状态」列是第二个右固定列，right 偏移必须等于操作列的真实宽度。
   * 操作列按钮会随权限/状态增减，写死 132 在列被撑宽时会让开关列压到操作列下面，
   * 所以用 ResizeObserver 量列头宽度，表头与单元格共用同一个值。
   */
  const [actionWidth, setActionWidth] = useState(132);
  const actionHeadRef = useRef<HTMLTableCellElement | null>(null);
  useEffect(() => {
    const head = actionHeadRef.current;
    if (!head) return;
    const sync = () => setActionWidth(Math.round(head.getBoundingClientRect().width));
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(head);
    return () => observer.disconnect();
  }, [data?.list.length]);

  const changeSort = (field: string) => {
    setSort((current) => nextSort(current, field));
    setPage(1);
  };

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

  const filtered =
    keyword ||
    type !== "all" ||
    enabled !== "all" ||
    executor !== "all" ||
    group !== "all" ||
    range !== "all";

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
    // 满高列：PageHeader 自然高，列表卡片吃满剩余高度（adm-web 列表页高度链）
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
              resetPage();
            }}
            placeholder="搜索名称、执行器、备注…"
            ariaLabel="搜索任务计划"
            size="md"
            className="min-w-[200px] flex-1"
          />

          <Select
            aria-label="按启用状态筛选"
            value={enabled}
            onChange={(event) => {
              setEnabled(event.target.value as EnabledFilter);
              resetPage();
            }}
            className="h-9 shrink-0 basis-[108px] text-[12.5px]"
          >
            <option value="all">全部状态</option>
            <option value="enabled">已启用</option>
            <option value="disabled">已停用</option>
          </Select>

          <Select
            aria-label="按计划类型筛选"
            value={String(type)}
            onChange={(event) => {
              const raw = event.target.value;
              setType(raw === "all" ? "all" : (Number(raw) as JobType));
              resetPage();
            }}
            className="h-9 shrink-0 basis-[124px] text-[12.5px]"
          >
            <option value="all">全部类型</option>
            {Object.entries(JOB_TYPE_META).map(([value, meta]) => (
              <option key={value} value={value}>
                {meta.label}
              </option>
            ))}
          </Select>

          <Select
            value={executor}
            onChange={(event) => {
              setExecutor(event.target.value);
              resetPage();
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

          <Select
            value={group}
            onChange={(event) => {
              setGroup(event.target.value);
              resetPage();
            }}
            className="h-9 shrink-0 basis-[132px] text-[12.5px]"
            title="按分组筛选（只筛具体分组；未归组的计划在「全部」里）"
          >
            <option value="all">全部分组</option>
            {groups.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>

          <OptionButtons
            ariaLabel="按创建时间筛选"
            value={range}
            onChange={changeRange}
            options={TIME_RANGES.map((item) => ({ value: item.value, label: item.label }))}
          />

          <Link
            to="/groups"
            title="管理分组：新建、改名、删除"
            className="flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2 text-[12px] text-muted transition-colors hover:border-line-strong hover:text-ink"
          >
            <FolderCog className="size-3" />
            管理分组
          </Link>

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
          aria-label="任务计划表格，可横向滚动"
        >
            <table
              ref={tableRef}
                className="w-full min-w-[1200px] border-separate border-spacing-0 text-left"
                data-density={prefs.density}
                data-hide={hidden.join(" ")}
              >
              <thead>
                <tr className="text-[11px] text-ink-soft">
                  <th className="col-seq px-2 py-2 font-semibold">序号</th>
                  <SortTh className="col-sticky px-4" label="计划" field="name" sort={sort} onSort={changeSort} />
                  <SortTh label="分组" field="group_id" sort={sort} onSort={changeSort} />
                  <SortTh label="执行器" field="executor_code" sort={sort} onSort={changeSort} />
                  <th className="w-[168px] px-3 py-2 font-semibold">调度</th>
                  <SortTh
                    className="w-[120px]"
                    label="下次分派"
                    field="next_assign_ms"
                    sort={sort}
                    onSort={changeSort}
                  />
                  <th
                    className="col-sticky-right-offset w-[92px] px-3 py-2 font-semibold"
                    style={{ right: actionWidth }}
                  >
                    状态
                  </th>
                  <th
                    ref={actionHeadRef}
                    className="col-sticky-right w-px whitespace-nowrap px-4 py-2 font-semibold"
                  >
                    操作
                  </th>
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
                            title="计划列表加载失败"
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
                            {Array.from({ length: 6 }).map((_, index) => (
                              <Skeleton key={index} className="h-12" />
                            ))}
                          </div>
                        ) : (
                          <PanelState
                            icon={<Search className="size-4" />}
                            title={filtered ? "没有符合条件的计划" : "还没有任务计划"}
                            description={
                              filtered
                                ? "换个关键词或清空筛选条件再试。"
                                : "创建第一条计划：选定执行器编码，再用 cron 或固定间隔描述它该多久跑一次。"
                            }
                            action={
                              filtered ? (
                                <Button
                                  size="sm"
                                  onClick={() => {
                                    setKeywordInput("");
                                    setType("all");
                                    setEnabled("all");
                                    setExecutor("all");
                                    setGroup("all");
                                    setRange("all");
                                    setRangeStart(null);
                                    setPage(1);
                                  }}
                                >
                                  清空筛选
                                </Button>
                              ) : (
                                <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={openNew}>
                                  新建计划
                                </Button>
                              )
                            }
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ) : data.list.map((job, index) => {
                  const next = job.nextAssignMs;
                  const disabled = !job.enabled;
                  return (
                    <tr
                      key={job.id}
                      className={cn(
                        "group transition-colors hover:bg-row-hover",
                        disabled && "opacity-[0.72]",
                      )}
                    >
                      <td className="col-seq px-2 py-2.5">{index + 1}</td>
                      <td className="col-sticky max-w-[190px] px-4 py-2.5 md:max-w-[300px]">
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
                          <span
                            className="shrink-0 whitespace-nowrap font-mono text-[10px] text-muted/80"
                            title={job.id}
                          >
                            #{shortId(job.id)}
                          </span>
                          <CopyButton value={job.id} label="复制编号" />
                          {job.remark && (
                            <span className="truncate text-[10.5px] text-muted/80">
                              · {job.remark}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="max-w-[120px] px-3 py-2.5">
                        {job.groupId ? (
                          <Badge tone="neutral" className="max-w-full">
                            <Folder className="size-2.5 shrink-0 opacity-70" />
                            <span className="truncate">
                              {/* 分组被删掉时后端外键会拦住，取不到名字说明数据在别处被改过，直接露 ID */}
                              {groupNames.get(job.groupId) ?? job.groupId}
                            </span>
                          </Badge>
                        ) : (
                          <span className="text-[11.5px] text-muted/70">未分组</span>
                        )}
                      </td>

                      <td className="px-3 py-2.5">
                        <ExecutorChip code={job.executorCode} />
                      </td>

                      <td className="max-w-[220px] px-3 py-2.5">
                        <div className="flex items-start gap-2">
                          <JobTypeBadge type={job.jobType} short />
                          <ScheduleText job={job} dense />
                        </div>
                      </td>

                      <td className="px-3 py-2.5 text-right">
                        {next ? (
                          <>
                            <div className="tnum font-mono text-[12px] text-ink">
                              {formatRelative(next, now)}
                            </div>
                            <div className="text-[10px] text-muted">{formatCompact(next)}</div>
                          </>
                        ) : (
                          <span className="text-[11.5px] text-muted">
                            {job.jobType === JOB_TYPE.manual ? "手动" : "--"}
                          </span>
                        )}
                      </td>

                      <td
                        className="col-sticky-right-offset w-[92px] px-3 py-2.5"
                        style={{ right: actionWidth }}
                      >
                        <Switch
                          size="sm"
                          checked={job.enabled}
                          onChange={() => toggleEnabled(job)}
                          disabled={
                            toggleEnabledMutation.isPending &&
                            toggleEnabledMutation.variables?.id === job.id
                          }
                          label={`${job.enabled ? "停用" : "启用"} ${job.name}`}
                          onText="启用"
                          offText="停用"
                        />
                      </td>

                      <td className="col-sticky-right w-px whitespace-nowrap px-4 py-2.5">
                        <div className="flex items-center justify-end gap-0.5 opacity-70 transition-opacity group-hover:opacity-100">
                          <IconButton
                            label="立即触发"
                            disabled={!job.enabled || trigger.isPending}
                            onClick={() => handleTrigger(job)}
                          >
                            <Play className="size-3.5" />
                          </IconButton>
                          <IconButton label="编辑" onClick={() => openEdit(job)}>
                            <Pencil className="size-3.5" />
                          </IconButton>
                          <IconButton label="删除" tone="danger" onClick={() => void askDelete(job)}>
                            <Trash2 className="size-3.5" />
                          </IconButton>
                        </div>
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

      <p className="mt-3 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] leading-relaxed text-muted/80">
        <Badge tone="neutral" mono>
          next_assign_ms
        </Badge>
        由调度器按 cron / 间隔与有效窗口计算；停用或手动分派的计划该字段为空。
      </p>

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
