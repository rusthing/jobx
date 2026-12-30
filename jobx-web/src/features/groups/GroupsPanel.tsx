import { useMemo, useState } from "react";
import { keywordMatcher } from "@/lib/keyword";
import { FolderOpen, Pencil, Plus, Search, Trash2 } from "lucide-react";
import {
  Button,
  Field,
  IconButton,
  Input,
  PanelState,
  SearchInput,
  Textarea,
} from "@/components/ui/primitives";
import { useConfirm, useToast, Drawer } from "@/components/ui/overlay";
import { useAllGroups, useGroupMutations } from "@/hooks/use-groups";
import { useAllJobs } from "@/hooks/use-jobs";
import { type Group } from "@/lib/api";

type Editor = { mode: "new" } | { mode: "edit"; group: Group } | null;

interface FormState {
  name: string;
  remark: string;
}

const EMPTY_FORM: FormState = { name: "", remark: "" };

function formOf(group: Group): FormState {
  return { name: group.name, remark: group.remark ?? "" };
}

export type GroupSelection = "all" | "__ungrouped" | string;

/** 左侧计划分组列表：点选筛选右侧计划，新增 / 编辑 / 删除都在本面板完成（参考 alarm 事件级别）。 */
export function GroupsPanel({
  selected,
  onSelect,
}: {
  selected: GroupSelection;
  onSelect: (value: GroupSelection) => void;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [keyword, setKeyword] = useState("");
  const [editor, setEditor] = useState<Editor>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);

  const { data, isLoading, error, refetch } = useAllGroups();
  const allJobs = useAllJobs();
  const { create, update, remove } = useGroupMutations();

  const groups = useMemo(() => {
    const matches = keywordMatcher(keyword);
    return (data ?? [])
      .filter((group) => matches(`${group.name}\n${group.remark ?? ""}`))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data, keyword]);

  const jobCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const job of allJobs.data ?? []) {
      if (job.groupId) counts.set(job.groupId, (counts.get(job.groupId) ?? 0) + 1);
    }
    return counts;
  }, [allJobs.data]);

  const totalJobs = allJobs.data?.length ?? 0;
  const ungroupedCount = (allJobs.data ?? []).filter((job) => !job.groupId).length;
  const totalGroups = data?.length ?? 0;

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
      onSuccess: () => {
        toast.success("分组已删除", group.name);
        if (selected === group.id) onSelect("all");
      },
      onError: (mutationError) => toast.error("删除失败", mutationError.message),
    });
  };

  return (
    <section
      aria-label="计划分组列表"
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[14px] border border-line bg-surface shadow-panel"
    >
      <header className="flex shrink-0 flex-col gap-2 border-b border-line px-3 py-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold text-ink">计划分组</h2>
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={openNew}>
            新增分组
          </Button>
        </div>
        <p className="text-[12px] text-muted">分组只做归类，不参与调度；点选分组筛选右侧任务计划。</p>
        <SearchInput
          value={keyword}
          onChange={setKeyword}
          placeholder="搜索分组名、备注…"
          ariaLabel="搜索计划分组"
          size="md"
        />
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {error ? (
          <PanelState
            icon={<Search className="size-4" />}
            title="分组列表加载失败"
            description={error.message}
            action={
              <Button size="sm" onClick={() => refetch()}>
                重试
              </Button>
            }
          />
        ) : (
          <ul className="flex flex-col gap-0.5">
            <li>
              <div
                className={`flex items-center gap-0.5 rounded-lg border px-1.5 py-1 transition-colors ${
                  selected === "all"
                    ? "border-accent/40 bg-accent-soft/60"
                    : "border-transparent hover:bg-ink/[0.04]"
                }`}
              >
                <button
                  type="button"
                  aria-pressed={selected === "all"}
                  onClick={() => onSelect("all")}
                  className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded px-1 py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  <span
                    className={`truncate text-[13px] ${
                      selected === "all" ? "font-semibold text-accent-strong" : "font-medium text-ink"
                    }`}
                  >
                    全部计划
                  </span>
                  <span className="tnum shrink-0 font-mono text-[11px] text-muted">{totalJobs}</span>
                </button>
              </div>
            </li>
            <li>
              <div
                className={`flex items-center gap-0.5 rounded-lg border px-1.5 py-1 transition-colors ${
                  selected === "__ungrouped"
                    ? "border-accent/40 bg-accent-soft/60"
                    : "border-transparent hover:bg-ink/[0.04]"
                }`}
              >
                <button
                  type="button"
                  aria-pressed={selected === "__ungrouped"}
                  onClick={() => onSelect("__ungrouped")}
                  className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded px-1 py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  <span
                    className={`truncate text-[13px] ${
                      selected === "__ungrouped" ? "font-semibold text-accent-strong" : "font-medium text-ink"
                    }`}
                  >
                    未分组
                  </span>
                  <span className="tnum shrink-0 font-mono text-[11px] text-muted">{ungroupedCount}</span>
                </button>
              </div>
            </li>
            {isLoading && groups.length === 0 ? (
              <li className="px-2 py-8 text-center text-[12.5px] text-muted">正在加载分组…</li>
            ) : groups.length === 0 ? (
              <li className="px-2 py-8 text-center text-[12.5px] text-muted">
                {keyword.trim() ? "没有匹配的分组" : "还没有分组，点右上角「新增分组」开始"}
              </li>
            ) : (
              groups.map((group) => {
                const active = group.id === selected;
                const count = jobCounts.get(group.id) ?? 0;
                return (
                  <li key={group.id}>
                    <div
                      className={`flex items-center gap-0.5 rounded-lg border px-1.5 py-1 transition-colors ${
                        active
                          ? "border-accent/40 bg-accent-soft/60"
                          : "border-transparent hover:bg-ink/[0.04]"
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={active}
                        title={group.remark ? `${group.name}：${group.remark}` : group.name}
                        onClick={() => onSelect(group.id)}
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded px-1 py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <FolderOpen className="size-3.5 shrink-0 text-accent/70" />
                          <span
                            className={`truncate text-[13px] ${
                              active ? "font-semibold text-accent-strong" : "font-medium text-ink"
                            }`}
                          >
                            {group.name}
                          </span>
                        </span>
                        <span className="tnum shrink-0 font-mono text-[11px] text-muted">{count}</span>
                      </button>
                      <span className="flex shrink-0 items-center">
                        <IconButton label={`编辑分组「${group.name}」`} onClick={() => openEdit(group)}>
                          <Pencil className="size-3.5" />
                        </IconButton>
                        <IconButton
                          label={`删除分组「${group.name}」`}
                          tone="danger"
                          onClick={() => void askDelete(group)}
                        >
                          <Trash2 className="size-3.5" />
                        </IconButton>
                      </span>
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        )}
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-3 py-2 text-[12px] text-muted">
        <span className="tabular-nums">共 {totalGroups} 个分组</span>
        <Button size="sm" variant="ghost" onClick={() => void refetch()} loading={isLoading}>
          刷新
        </Button>
      </footer>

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
    </section>
  );
}
