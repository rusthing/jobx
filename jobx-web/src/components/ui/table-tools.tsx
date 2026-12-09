import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Columns3, Maximize2, Minimize2, RefreshCw, RotateCcw, Rows3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { overlayPortalTarget } from "@/components/ui/overlay";
import { Button } from "@/components/ui/primitives";
import { setTableDensity, TABLE_DENSITIES, type TablePrefs } from "@/lib/table-prefs";
import type { TableSort } from "@/components/ui/table-sort";

/**
 * 列表卡片右上角的统一工具条：刷新 → 紧凑程度 → 列设置 → 全屏。
 *
 * 与 adm-web 同一顺序、同一语汇：图标按钮 28×28、只描不填、hover 才出底色，
 * 面板走 Portal（工具栏本身横向可滚，面板留在原地会被裁掉）。
 * 列表页只负责传「在哪刷新、哪些列可以隐藏」，不自己画这排图标。
 */

function ToolButton({
  label,
  icon,
  onClick,
  active = false,
  disabled = false,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active || undefined}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex size-7 items-center justify-center rounded-md border border-transparent text-muted transition-colors",
        "hover:bg-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted",
        active && "bg-accent-soft text-accent-strong hover:bg-accent-soft hover:text-accent-strong",
      )}
    >
      {icon}
    </button>
  );
}

function ToolPopover({
  label,
  panelLabel,
  icon,
  width = 272,
  disabled = false,
  children,
}: {
  label: string;
  panelLabel: string;
  icon: React.ReactNode;
  width?: number;
  disabled?: boolean;
  children: (close: () => void) => React.ReactNode;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ right: number; top?: number; bottom?: number } | null>(null);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };

  const openPanel = () => {
    const node = triggerRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const right = Math.max(8, window.innerWidth - rect.right);
    const below = rect.bottom + 6;
    const flip = below + 360 > window.innerHeight && rect.top > 380;
    setPosition(flip ? { right, bottom: Math.max(8, window.innerHeight - rect.top + 6) } : { right, top: below });
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => panelRef.current?.focus({ preventScroll: true }), 0);
    const inside = (target: EventTarget | null) => {
      const node = target as Node | null;
      return Boolean(node && panelRef.current?.contains(node));
    };
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    };
    const onDismiss = (event: Event) => {
      if (inside(event.target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onDismiss);
    window.addEventListener("scroll", onDismiss, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onDismiss);
      window.removeEventListener("scroll", onDismiss, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => (open ? close() : openPanel())}
        className={cn(
          "inline-flex size-7 items-center justify-center rounded-md border border-transparent text-muted transition-colors",
          "hover:bg-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted",
          open && "bg-sunken text-ink",
        )}
      >
        {icon}
      </button>
      {open &&
        position &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={panelLabel}
            tabIndex={-1}
            style={{ ...position, width }}
            className="fixed z-[80] rounded-xl border border-line bg-surface p-2.5 shadow-[var(--shadow-float)] outline-none"
          >
            {children(close)}
          </div>,
          overlayPortalTarget(),
        )}
    </>
  );
}

export interface TableColumnOption {
  key: string;
  label: string;
}

export function TableTools({
  columns,
  hidden,
  onHiddenChange,
  onRefresh,
  refreshing = false,
  fullscreen,
  onToggleFullscreen,
  density,
  className,
}: {
  columns: TableColumnOption[];
  hidden: string[];
  onHiddenChange: (next: string[]) => void;
  onRefresh: () => void;
  refreshing?: boolean;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  density: TablePrefs["density"];
  className?: string;
}) {
  // jobx 的列设置不暴露身份列：传进来的 columns 已经是可隐藏的列
  const hideable = columns;
  const visibleCount = hideable.filter((column) => !hidden.includes(column.key)).length;

  const toggle = (key: string) => {
    if (hidden.includes(key)) {
      onHiddenChange(hidden.filter((item) => item !== key));
      return;
    }
    // 至少保留一列：最后一列可见时不允许再取消
    if (hideable.some((column) => !hidden.includes(column.key) && column.key !== key)) {
      onHiddenChange([...hidden, key]);
    }
  };

  return (
    <div className={cn("flex shrink-0 items-center gap-0.5", className)} role="toolbar" aria-label="表格工具">
      <ToolButton
        label="刷新表格"
        icon={<RefreshCw size={14} className={cn(refreshing && "animate-spin")} />}
        onClick={onRefresh}
        disabled={refreshing}
      />

      <ToolPopover label="紧凑程度" panelLabel="选择表格紧凑程度" icon={<Rows3 size={14} />} width={252}>
        {(close) => (
          <div className="space-y-2">
            <div role="group" aria-label="表格紧凑程度" className="flex items-center gap-1">
              {TABLE_DENSITIES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={density === option.value}
                  onClick={() => {
                    setTableDensity(option.value);
                    close();
                  }}
                  className={cn(
                    "h-7 flex-1 rounded-md border text-[12px] transition-colors",
                    density === option.value
                      ? "border-accent/40 bg-accent-soft text-accent-strong"
                      : "border-line text-ink-soft hover:bg-sunken",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="text-[10.5px] leading-4 text-muted">只调整行高与内边距，字号不变。</p>
          </div>
        )}
      </ToolPopover>

      <ToolPopover
        label="列设置"
        panelLabel="列设置"
        icon={<Columns3 size={14} />}
        width={264}
        disabled={hideable.length === 0}
      >
        {(close) => (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-[11.5px] font-medium text-ink-soft">展示列</span>
              <span className="text-[11px] text-muted tabular-nums">
                {visibleCount}/{hideable.length}
              </span>
            </div>
            <div className="max-h-[248px] overflow-y-auto pr-0.5" role="list">
              {hideable.map((column) => {
                const visible = !hidden.includes(column.key);
                const lastVisible = visible && visibleCount === 1;
                return (
                  <button
                    key={column.key}
                    type="button"
                    role="listitem"
                    aria-pressed={visible}
                    disabled={lastVisible}
                    onClick={() => toggle(column.key)}
                    className={cn(
                      "flex h-7 w-full items-center gap-2 rounded-md px-1 text-left text-[12px] transition-colors",
                      visible ? "text-ink-soft" : "text-muted",
                      lastVisible ? "cursor-not-allowed" : "hover:bg-sunken",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-3.5 shrink-0 items-center justify-center rounded-[4px] border",
                        visible ? "border-accent bg-accent text-on-accent" : "border-line-strong bg-surface",
                      )}
                    >
                      {visible ? <Check size={10} strokeWidth={3} /> : null}
                    </span>
                    <span className="truncate">{column.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="px-1 text-[10.5px] leading-4 text-muted">
              第一列、启用列与操作列固定显示；改动立即生效并记住。
            </p>
            <div className="flex items-center justify-end border-t border-line pt-2">
              <Button
                size="xs"
                variant="ghost"
                icon={<RotateCcw size={12} />}
                onClick={() => {
                  onHiddenChange([]);
                  close();
                }}
              >
                重置
              </Button>
            </div>
          </div>
        )}
      </ToolPopover>

      <ToolButton
        label={fullscreen ? "退出全屏" : "全屏"}
        icon={fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        onClick={onToggleFullscreen}
        active={fullscreen}
      />
    </div>
  );
}

/**
 * 列表工具栏右侧的常驻块：排序状态胶囊 + 共 N 条 + 工具四件套。
 *
 * 页面的条件区（搜索 / 筛选 / 查询 / 重置）留在左边自己排；这里只负责右角，
 * 保证三个前端「右上角长得一样、行为一样」。
 */
export function TableToolGroup({
  total,
  sort,
  sortLabels,
  onClearSort,
  columns,
  prefs,
  onHiddenChange,
  onRefresh,
  refreshing,
  fullscreen,
  onToggleFullscreen,
  treeActions,
  className,
}: {
  total?: number;
  sort?: TableSort | null;
  sortLabels?: Record<string, string>;
  onClearSort?: () => void;
  columns: TableColumnOption[];
  prefs: TablePrefs;
  onHiddenChange: (next: string[]) => void;
  onRefresh: () => void;
  refreshing?: boolean;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  /** 树形表的「全部展开 / 全部收起」：放在四个工具图标左边。 */
  treeActions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("ml-auto flex shrink-0 items-center gap-2.5 border-l border-line/70 pl-3", className)}>
      {sort && onClearSort ? (
        <button
          type="button"
          onClick={onClearSort}
          title="取消列排序，回到默认顺序"
          className="inline-flex max-w-[220px] shrink-0 items-center gap-1 rounded-full border border-accent/30 bg-accent-soft px-2 py-0.5 text-[11px] text-accent-strong transition-colors hover:border-accent/50"
        >
          <span className="truncate">
            按「{sortLabels?.[sort.field] ?? sort.field}」{sort.dir === "asc" ? "升序" : "降序"}
          </span>
          <RotateCcw size={10} className="shrink-0 opacity-60" />
        </button>
      ) : null}
      {total !== undefined ? (
        <span className="hidden shrink-0 text-[11.5px] whitespace-nowrap text-muted tabular-nums sm:inline">共 {total} 条</span>
      ) : null}
      {treeActions}
      <TableTools
        columns={columns}
        hidden={prefs.hidden}
        onHiddenChange={onHiddenChange}
        onRefresh={onRefresh}
        refreshing={refreshing}
        fullscreen={fullscreen}
        onToggleFullscreen={onToggleFullscreen}
        density={prefs.density}
      />
    </div>
  );
}
