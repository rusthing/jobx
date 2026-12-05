import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { useEffect, useState } from "react";
import { cn, copyText } from "@/lib/utils";
import { Check, ChevronLeft, ChevronRight, Copy, Inbox, Loader2, LoaderCircle } from "lucide-react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "soft";
type Size = "xs" | "sm" | "md";

const variantClass: Record<Variant, string> = {
  primary:
    "bg-accent text-on-accent border-transparent hover:bg-accent-strong disabled:bg-accent/50",
  secondary:
    "bg-surface text-ink border-line-strong hover:bg-sunken disabled:text-muted",
  ghost: "bg-transparent text-ink-soft border-transparent hover:bg-sunken",
  danger:
    "bg-danger text-on-danger border-transparent hover:bg-danger/90 disabled:bg-danger/50",
  soft: "bg-accent-soft text-accent-strong border-transparent hover:bg-accent/15",
};

const sizeClass: Record<Size, string> = {
  // 行内小按钮保持紧凑，但高度不低于 32px，触摸端更容易点中。
  // xs 只给分页 / 标签栏这类成排出现的小按钮用；触控端由调用方按需补 min-h。
  xs: "h-7 px-2 text-[12px] gap-1",
  sm: "h-8 px-2.5 text-[12px] gap-1.5",
  md: "h-9 px-3.5 text-[13px] gap-2",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  /** 提交中：按钮禁用并在原 icon 位置转圈，文案由调用方决定（如「处理中…」） */
  loading?: boolean;
  /** 前置图标；loading 时会被转圈替代 */
  icon?: ReactNode;
  iconRight?: ReactNode;
}

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  icon,
  iconRight,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center whitespace-nowrap rounded-lg border font-medium transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-50",
        variantClass[variant],
        sizeClass[size],
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 size={14} className="animate-spin" /> : icon}
      {children}
      {iconRight}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** 无障碍名称，同时作为 title */
  label: string;
  tone?: "default" | "danger";
  size?: "sm" | "md";
}

/** 表格操作列 / 行尾的小图标按钮：只有图标，靠 label 说明用途 */
export function IconButton({
  label,
  tone = "default",
  size = "sm",
  className,
  children,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex items-center justify-center rounded-md border border-transparent text-muted transition-colors",
        size === "sm" ? "size-7" : "size-8",
        tone === "danger" ? "hover:bg-danger-soft hover:text-danger" : "hover:bg-ink/[0.06] hover:text-ink",
        "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** 复制按钮：ID / cron / JSON 到处都需要，点一下给个明确反馈 */
export function CopyButton({
  value,
  label = "复制",
  className,
}: {
  value: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1_400);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={async (event) => {
        event.stopPropagation();
        if (await copyText(value)) setCopied(true);
      }}
      className={cn(
        "inline-flex size-5 items-center justify-center rounded text-muted/70 transition-colors hover:bg-ink/[0.06] hover:text-ink",
        className,
      )}
    >
      {copied ? <Check size={12} className="text-success" /> : <Copy size={12} />}
    </button>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-[13px] text-ink",
        "placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15",
        "disabled:cursor-not-allowed disabled:bg-sunken disabled:text-muted",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "min-h-[72px] w-full resize-y rounded-lg border border-line-strong bg-surface px-3 py-2 text-[13px] leading-relaxed text-ink",
        "placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15",
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "h-9 w-full appearance-none rounded-lg border border-line-strong bg-surface px-3 text-[13px] text-ink",
        "focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  onText,
  offText,
  disabled,
  size = "md",
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  /** 开关轨道上的文字；不传则用 label。 */
  onText?: string;
  offText?: string;
  disabled?: boolean;
  /** sm 给表格单元格里成排出现的开关用，视觉更紧凑 */
  size?: "sm" | "md";
}) {
  // 文字直接渲染在轨道内，按钮后面不再有独立文字节点；label 仍用于无障碍名称。
  const text = checked ? (onText ?? label) : (offText ?? label);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label ?? text}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full border font-medium leading-none transition-colors disabled:opacity-60",
        size === "sm" ? "h-[18px] min-w-[48px] text-[9.5px]" : "h-5 min-w-[56px] text-[10px]",
        checked
          ? "border-accent bg-accent pl-1.5 pr-5 text-on-accent"
          : "border-line-strong bg-line-strong/50 pl-5 pr-1.5 text-ink-soft",
      )}
    >
      {text && <span className="pointer-events-none whitespace-nowrap">{text}</span>}
      <span
        className={cn(
          "absolute top-1/2 -translate-y-1/2 rounded-full bg-white shadow transition-[left,right]",
          size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4",
          checked ? "right-[2px]" : "left-[2px]",
        )}
      />
    </button>
  );
}

export function Checkbox({
  checked,
  indeterminate = false,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  /** 半选：子节点部分选中时由父节点展示，浏览器原生属性只能通过 ref 设置。 */
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={cn("inline-flex items-start gap-2 text-[13px] text-ink-soft", disabled && "opacity-60")}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        ref={(node) => {
          if (node) node.indeterminate = indeterminate && !checked;
        }}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--color-accent)]"
      />
      {label}
    </label>
  );
}

export function Field({
  label,
  htmlFor,
  required,
  hint,
  error,
  extra,
  className,
  children,
}: {
  label?: ReactNode;
  htmlFor?: string;
  required?: boolean;
  hint?: ReactNode;
  error?: string | null;
  /** label 右侧的补充控件（如「插入模板」）；放在 label 元素之外，避免误触焦点 */
  extra?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const labelText = (
    <>
      {label}
      {required && <span className="ml-0.5 text-danger">*</span>}
    </>
  );
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {(label || extra) && (
        <div className="flex items-baseline justify-between gap-3">
          {label ? (
            htmlFor ? (
              <label htmlFor={htmlFor} className="text-[12px] font-medium text-ink-soft">
                {labelText}
              </label>
            ) : (
              // 没给 htmlFor 时把整个控件包进 label：点 label 也能聚焦第一个控件，
              // 复合控件（输入框 + 单位下拉）不必逐个找 id。
              <span className="text-[12px] font-medium text-ink-soft">{labelText}</span>
            )
          ) : (
            <span />
          )}
          {extra}
        </div>
      )}
      {label && !htmlFor ? <label className="block">{children}</label> : children}
      {hint && !error && <p className="text-[11.5px] leading-relaxed text-muted">{hint}</p>}
      {error && <p className="text-[11.5px] leading-relaxed text-danger">{error}</p>}
    </div>
  );
}

type BadgeTone = "neutral" | "accent" | "success" | "warn" | "danger" | "info" | "violet";

const badgeTones: Record<BadgeTone, string> = {
  neutral: "bg-sunken text-ink-soft border-line",
  accent: "bg-accent-soft text-accent-strong border-transparent",
  success: "bg-success-soft text-success border-transparent",
  warn: "bg-warn-soft text-warn border-transparent",
  danger: "bg-danger-soft text-danger border-transparent",
  info: "bg-info-soft text-info border-transparent",
  violet: "bg-violet-soft text-violet border-transparent",
};

const badgeDots: Record<BadgeTone, string> = {
  neutral: "bg-muted",
  accent: "bg-accent",
  success: "bg-success",
  warn: "bg-warn",
  danger: "bg-danger",
  info: "bg-info",
  violet: "bg-violet",
};

export function Badge({
  tone = "neutral",
  children,
  className,
  dot,
  pulse,
  mono,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
  /** 前置状态圆点，颜色跟随 tone */
  dot?: boolean;
  /** 圆点呼吸扩散，给「运行中」这类实时状态用 */
  pulse?: boolean;
  /** 内容是 ID / cron / 字段名时用等宽字体 */
  mono?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-medium leading-4",
        mono ? "font-mono text-[11px]" : "text-[11px]",
        badgeTones[tone],
        className,
      )}
    >
      {dot && (
        <span className="relative inline-flex size-1.5">
          <span
            className={cn("size-1.5 rounded-full", badgeDots[tone], pulse && "live-dot relative")}
          />
        </span>
      )}
      {children}
    </span>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-[14px] border border-line bg-surface shadow-panel",
        className,
      )}
    >
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="text-[13.5px] font-semibold text-ink">{title}</h2>}
            {description && <p className="mt-0.5 text-[11.5px] text-muted">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

/**
 * 面板头（独立组件）：给「面板自己排版、不走 Panel 的 title 属性」的页面用，
 * 例如表格工具栏、带图标的标题。与 Panel 的内置头部视觉一致。
 */
export function PanelHeader({
  title,
  subtitle,
  icon,
  actions,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn("flex items-start justify-between gap-4 border-b border-line px-4 py-3", className)}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        {icon && <span className="mt-[1px] text-muted">{icon}</span>}
        <div className="min-w-0">
          <h2 className="truncate text-[13.5px] font-semibold text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 truncate text-[11.5px] text-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-1.5">{actions}</div>}
    </header>
  );
}

/** 面板内的空态 / 错误态 / 加载态统一长相 */
export function PanelState({
  icon,
  title,
  description,
  action,
  compact,
}: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-2 text-center",
        compact ? "px-4 py-8" : "px-6 py-14",
      )}
    >
      {icon && (
        <span className="mb-1 flex size-9 items-center justify-center rounded-full bg-sunken text-muted">
          {icon}
        </span>
      )}
      <p className="text-[13px] font-medium text-ink-soft">{title}</p>
      {description && <p className="max-w-[360px] text-[12px] leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** 加载占位块；高度 / 圆角由调用方给 */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-sunken", className)} aria-hidden />;
}

/** 指标卡：label + 大号数值 + 可选后缀 / 图标 / 脚注 */
export function StatCard({
  label,
  value,
  suffix,
  icon,
  footer,
  accent = "default",
  className,
}: {
  label: string;
  value: ReactNode;
  suffix?: ReactNode;
  icon?: ReactNode;
  footer?: ReactNode;
  accent?: "default" | "success" | "warn" | "danger";
  className?: string;
}) {
  const valueTone = {
    default: "text-ink",
    success: "text-success",
    warn: "text-warn",
    danger: "text-danger",
  }[accent];
  return (
    <section
      className={cn(
        "flex flex-col justify-between rounded-[14px] border border-line bg-surface px-4 py-3.5 shadow-panel",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11.5px] font-medium text-muted">{label}</span>
        {icon && <span className="text-muted/70">{icon}</span>}
      </div>
      <div className="mt-2.5 flex items-baseline gap-1.5">
        <span className={cn("tnum text-[27px] font-semibold leading-none tracking-[-0.02em]", valueTone)}>
          {value}
        </span>
        {suffix && <span className="text-[11.5px] text-muted">{suffix}</span>}
      </div>
      {footer && <div className="mt-3 text-[11px] text-muted">{footer}</div>}
    </section>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-[12.5px] text-muted">
      <LoaderCircle size={16} className="animate-spin" />
      {label ?? "加载中…"}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
      <Inbox size={26} className="text-muted/60" />
      <p className="mt-3 text-[13px] font-medium text-ink">{title}</p>
      {description && <p className="mt-1 max-w-md text-[12px] leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[21px] font-semibold leading-tight tracking-[-0.015em] text-ink">
          {title}
        </h1>
        {/* 说明不设固定最大宽度：文案较长的页面（如用户管理）交给容器宽度，
            在常见桌面宽度下保持单行；只有容器真的放不下时才换行。 */}
        {subtitle && <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Pagination({
  page,
  size,
  total,
  onChange,
  onSizeChange,
}: {
  page: number;
  size: number;
  total: number;
  onChange: (page: number) => void;
  onSizeChange?: (size: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(page, pages);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-2.5">
      <div className="text-[12px] text-muted">
        第 <span className="tnum text-ink-soft">{current}</span> /{" "}
        <span className="tnum text-ink-soft">{pages}</span> 页 · 共{" "}
        <span className="tnum text-ink-soft">{total}</span> 条
      </div>
      <div className="flex items-center gap-2">
        {onSizeChange && (
          <select
            value={size}
            onChange={(event) => onSizeChange(Number(event.target.value))}
            className="h-7 rounded-md border border-line bg-surface px-1.5 text-[11.5px] text-ink-soft"
          >
            {[10, 20, 50, 100].map((option) => (
              <option key={option} value={option}>
                {option} 条/页
              </option>
            ))}
          </select>
        )}
        <Button size="sm" variant="secondary" disabled={current <= 1} onClick={() => onChange(current - 1)}>
          <ChevronLeft size={14} /> 上一页
        </Button>
        <Button size="sm" variant="secondary" disabled={current >= pages} onClick={() => onChange(current + 1)}>
          下一页 <ChevronRight size={14} />
        </Button>
      </div>
    </div>
  );
}
