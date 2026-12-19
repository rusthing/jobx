import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CircleSlash, FolderOpen, Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import {
  Button,
  Field,
  IconButton,
  Input,
  PageHeader,
  PanelState,
  SearchInput,
  Skeleton,
  Textarea,
} from "@/components/ui/primitives";
import { useConfirm, useToast, Drawer } from "@/components/ui/overlay";
import { SortTh, nextSort, type TableSort } from "@/components/ui/table-sort";
import { TableTools, type TableColumnOption } from "@/components/ui/table-tools";
import { useColumnResize } from "@/lib/table-resize";
import { useTablePrefs } from "@/lib/table-prefs";
import { useAllGroups, useGroupMutations } from "@/hooks/use-groups";
import { useAllJobs } from "@/hooks/use-jobs";
import { setDataMode, type Group } from "@/lib/api";
import { formatCompact, formatRelative } from "@/lib/time";
import { cn, shortId } from "@/lib/utils";
import { useNow } from "@/hooks/use-now";

type Editor = { mode: "new" } | { mode: "edit"; group: Group } | null;

interface FormState {
  name: string;
  remark: string;
}

const EMPTY_FORM: FormState = { name: "", remark: "" };

function formOf(group: Group): FormState {
  return { name: group.name, remark: group.remark ?? "" };
}

export function GroupsPage() {
  const toast = useToast();
  const now = useNow(60_000);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [keywordInput, setKeywordInput] = useState("");
  // 即时查询 + 重置：jobx 不再有「查询」按钮，重置把关键字与排序一次清掉

  const [sort, setSort] = useState<TableSort | null>(null);
  const [editor, setEditor] = useState<Editor>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const confirm = useConfirm();

  const { data, isLoading, isFetching, error, refetch } = useAllGroups();
  const { prefs, hidden, setHidden } = useTablePrefs("groups");
  // 列宽拖拽：手柄自动挂到表头，宽度按业务列下标存在本地。
  const tableRef = useColumnResize("groups");
  const [fullscreen, setFullscreen] = useState(false);

  // 列设置只暴露业务列；colN 是表格里的第 N 个单元格（序号列固定第 1 个）
  const HIDEABLE_COLUMNS: TableColumnOption[] = [
    { key: "col3", label: "备注" },
    { key: "col4", label: "计划数" },
    { key: "col5", label: "更新时间" },
  ];
  const allJobs = useAllJobs();
  const { create, update, remove } = useGroupMutations();

  // 深链：/groups?new=1 直接打开新建
  const urlNew = searchParams.get("new");
  useEffect(() => {
    if (urlNew === "1") {
      setEditor({ mode: "new" });
      setForm(EMPTY_FORM);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("new");
          return next;
        },
        { replace: true },
      );
    }
  }, [urlNew, setSearchParams]);

  /* 分组数量少，搜索直接在已拉全量的客户端做，不值得为此走后端分页 */
  const groups = useMemo(() => {
    const needle = keywordInput.trim().toLowerCase();
    const sorted = [...(data ?? [])];
    // 分组是客户端全量列表，排序也在客户端做；默认按名称，与原先口径一致
    const field = sort?.field ?? "name";
    const sign = sort?.dir === "desc" ? -1 : 1;
    sorted.sort((a, b) => {
      if (field === "update_ms") return (Number(a.updateMs) - Number(b.updateMs)) * sign;
      return a.name.localeCompare(b.name, "zh-Hans-CN") * sign;
    });
    if (!needle) return sorted;
    return sorted.filter(
      (group) =>
        group.name.toLowerCase().includes(needle) ||
        (group.remark ?? "").toLowerCase().includes(needle),
    );
  }, [data, keywordInput, sort]);

  /*
   * 计划数不冗余到分组上，浏览器侧按全量计划聚合：分组改名数字照旧准确，
   * 代价是和计划列表一样吃 500 条的量级上限 —— 分组是人工维护的，够用。
   */
  const jobCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const job of allJobs.data ?? []) {
      if (job.groupId) counts.set(job.groupId, (counts.get(job.groupId) ?? 0) + 1);
    }
    return counts;
  }, [allJobs.data]);

  const resetFilters = () => {
    setKeywordInput("");
    setSort(null);
  };

  const openNew = () => {
    setForm(EMPTY_FORM);
    setEditor({ mode: "new" });
  };

  const openEdit = (group: Group) => {
    setForm(formOf(group));
    setEditor({ mode: "edit", group });
  };

  const submit = () => {
    const input = {
      name: form.name.trim(),
      remark: form.remark.trim() ? form.remark.trim() : null,
    };
    if (!input.name) {
      toast.error("名称不能为空", "分组名 1–50 个字符");
      return;
    }
    const isEdit = editor?.mode === "edit";
    const mutation = isEdit ? update : create;
    mutation.mutate(isEdit ? { id: (editor as { group: Group }).group.id, ...input } : input, {
      onSuccess: (saved) => {
        toast.success(isEdit ? "分组已更新" : "分组已创建", `${saved.name} · #${saved.id}`);
        setEditor(null);
      },
      onError: (mutationError) => toast.error("保存失败", mutationError.message),
    });
  };

  // adm-web 的确认流程：confirm() 关掉对话框后再发请求，结果用 toast 回报
  const askDelete = async (group: Group) => {
    const ok = await confirm({
      title: `删除分组「${group.name}」？`,
      description: (
        <>
          服务端外键为 <code className="font-mono text-[11px]">on delete restrict</code>，
          若该分组下仍有计划，删除会被拒绝。
        </>
      ),
      confirmText: "删除",
      tone: "danger",
      audit: true,
    });
    if (!ok) return;
    remove.mutate(group.id, {
      onSuccess: () => toast.success("分组已删除", group.name),
      onError: (mutationError) => toast.error("删除失败", mutationError.message),
    });
  };

  const total = data?.length ?? 0;

  return (
    // 满高列：PageHeader 自然高，列表卡片吃满剩余高度（adm-web 列表页高度链）
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="计划分组"
        subtitle={
          <>
            只是归类维度，不参与调度计算 · 共{" "}
            <span className="tnum font-mono text-ink-soft">{total}</span> 个
          </>
        }
        actions={
          <>
            <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={openNew}>
              新建分组
            </Button>
          </>
        }
      />

      {/* 列表卡片：工具栏 / 表格体两段，表格体内部滚动 */}
      <section
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-hidden rounded-[14px] border border-line bg-surface shadow-panel",
          fullscreen && "fixed inset-0 z-[70] rounded-none",
        )}
      >
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-sunken/40 px-3 py-2.5">
          <SearchInput
            value={keywordInput}
            onChange={setKeywordInput}
            placeholder="搜索分组名、备注…"
            ariaLabel="搜索计划分组"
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
          aria-label="计划分组表格，可横向滚动"
        >
            <table
              ref={tableRef}
                className="w-full min-w-[900px] border-separate border-spacing-0 text-left"
                data-density={prefs.density}
                data-hide={hidden.join(" ")}
              >
              <thead>
                <tr className="text-[11px] text-ink-soft">
                  <th className="col-seq px-2 py-2 font-semibold">序号</th>
                  <SortTh
                    className="col-sticky px-4"
                    label="分组"
                    field="name"
                    sort={sort}
                    onSort={(field) => setSort((current) => nextSort(current, field))}
                  />
                  <th className="px-3 py-2 font-semibold">备注</th>
                  <th className="px-3 py-2 font-semibold">计划数</th>
                  <SortTh
                    label="更新时间"
                    field="update_ms"
                    sort={sort}
                    onSort={(field) => setSort((current) => nextSort(current, field))}
                  />
                  <th className="col-sticky-right w-px whitespace-nowrap px-4 py-2 font-semibold">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody>
                {error || isLoading || groups.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="border-b border-line px-3 py-2">
                      <div className="flex min-h-[240px] items-center justify-center">
                        {error ? (
                          <PanelState
                            icon={<CircleSlash className="size-4" />}
                            title="分组列表加载失败"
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
                        ) : isLoading ? (
                          <div className="w-full space-y-2 p-4">
                            {Array.from({ length: 4 }).map((_, index) => (
                              <Skeleton key={index} className="h-12" />
                            ))}
                          </div>
                        ) : (
                          <PanelState
                            icon={<Search className="size-4" />}
                            title={keywordInput.trim() ? "没有符合条件的分组" : "还没有分组"}
                            description={
                              keywordInput.trim()
                                ? "换个关键词再试。"
                                : "建几个分组（如「订单与库存」「报表与账单」），再在计划里归组，列表即可按组筛选。"
                            }
                            action={
                              keywordInput.trim() ? (
                                <Button size="sm" onClick={() => setKeywordInput("")}>清空搜索</Button>
                              ) : (
                                <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={openNew}>
                                  新建分组
                                </Button>
                              )
                            }
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ) : groups.map((group, index) => {
                  const count = jobCounts.get(group.id) ?? 0;
                  return (
                    <tr key={group.id} className="group transition-colors hover:bg-row-hover">
                      <td className="col-seq px-2 py-2.5">{index + 1}</td>
                      <td className="col-sticky max-w-[260px] px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => openEdit(group)}
                          className="flex items-center gap-1.5 text-[13px] font-medium text-ink hover:text-accent"
                        >
                          <FolderOpen className="size-3.5 shrink-0 text-accent/70" />
                          <span className="truncate">{group.name}</span>
                        </button>
                        <div className="mt-0.5 font-mono text-[10px] text-muted/80" title={group.id}>
                          #{shortId(group.id)}
                        </div>
                      </td>
                      <td className="max-w-[280px] px-3 py-2.5">
                        {group.remark ? (
                          <span className="line-clamp-2 text-[12px] text-ink-soft">{group.remark}</span>
                        ) : (
                          <span className="text-[11.5px] text-muted/70">--</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {count > 0 ? (
                          <button
                            type="button"
                            onClick={() => navigate(`/jobs?group=${group.id}`)}
                            className="tnum rounded-md px-1.5 py-0.5 font-mono text-[12px] text-accent-strong hover:bg-accent-soft"
                            title="在计划列表中查看该分组"
                          >
                            {count}
                          </button>
                        ) : (
                          <span className="tnum font-mono text-[12px] text-muted/70">0</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="tnum font-mono text-[12px] text-ink">
                          {formatRelative(group.updateMs, now)}
                        </div>
                        <div className="text-[10px] text-muted">{formatCompact(group.updateMs)}</div>
                      </td>
                      <td className="col-sticky-right w-px whitespace-nowrap px-4 py-2.5">
                        <div className="flex items-center justify-end gap-0.5 opacity-70 transition-opacity group-hover:opacity-100">
                          <IconButton label="编辑" onClick={() => openEdit(group)}>
                            <Pencil className="size-3.5" />
                          </IconButton>
                          <IconButton
                            label="删除"
                            tone="danger"
                            onClick={() => void askDelete(group)}
                          >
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

        {/* 条数统一放在列表左下角，工具条不再重复显示 */}
        <div className="flex shrink-0 items-center border-t border-line px-3 py-2 text-[12px] text-muted">
          <span className="tnum">共 {groups.length} 条</span>
        </div>
      </section>

      <p className="mt-3 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] leading-relaxed text-muted/80">
        删除受外键保护：分组下仍有计划时服务端会拒绝（<code className="font-mono text-[11px]">on delete restrict</code>），
        先把计划移到别的组或归为未分组。
      </p>

      <Drawer
        open={editor !== null}
        onClose={() => setEditor(null)}
        title={editor?.mode === "edit" ? "编辑分组" : "新建分组"}
        description="分组只用于归类，改名不影响调度"
        width="w-full max-w-[420px]"
        footer={
          <div className="flex justify-end gap-2">
            <Button size="sm" onClick={() => setEditor(null)}>
              取消
            </Button>
            <Button
              size="sm"
              variant="primary"
              loading={create.isPending || update.isPending}
              onClick={submit}
            >
              保存
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="名称" required hint="1–50 个字符，同库内唯一">
            <Input
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              placeholder="例：订单与库存"
              maxLength={50}
              autoFocus
            />
          </Field>
          <Field label="备注" hint="说明文字，选填，最多 50 字">
            <Textarea
              value={form.remark}
              onChange={(event) => setForm((prev) => ({ ...prev, remark: event.target.value }))}
              placeholder="例：电商域的同步与对账类计划"
              rows={3}
              maxLength={50}
            />
          </Field>
        </div>
      </Drawer>
    </div>
  );
}
