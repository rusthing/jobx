/**
 * 表头三态排序：升序 → 降序 → 恢复默认。
 *
 * 与 adm-web 的 `column-sort.ts` 同一套语义：`null` 表示未排序，此时用页面给的
 * 默认 `_orderBy`；后端只认 `_orderBy=field:asc,field2:desc`，字段名是数据库列名
 * （snake_case），不是前端 camelCase。
 */

import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";

export interface TableSort {
  field: string;
  dir: "asc" | "desc";
}

/** 点同一个表头：升序 → 降序 → 取消；点别的表头：从升序开始。 */
export function nextSort(current: TableSort | null, field: string): TableSort | null {
  if (!current || current.field !== field) return { field, dir: "asc" };
  if (current.dir === "asc") return { field, dir: "desc" };
  return null;
}

/** 拼 `_orderBy` 参数；未排序时退回页面默认口径。 */
export function orderByParam(current: TableSort | null, fallback: string): string {
  if (!current) return fallback;
  return `${current.field}:${current.dir}`;
}

/**
 * 可排序表头：label 靠左、箭头贴右，未激活时常显淡箭头（hover 加深）。
 * `className` 用来接固定列（`col-sticky` / `col-sticky-right`）与宽度。
 */
export function SortTh({
  label,
  field,
  sort,
  onSort,
  className,
  ariaLabel,
}: {
  label: React.ReactNode;
  field: string;
  sort: TableSort | null;
  onSort: (field: string) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const active = sort?.field === field;
  const dir = active ? sort.dir : undefined;
  return (
    <th
      scope="col"
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
      className={cn("px-3 py-2 font-semibold", className)}
    >
      <button
        type="button"
        onClick={() => onSort(field)}
        aria-label={ariaLabel ?? `按${typeof label === "string" ? label : field}排序`}
        className={cn(
          "group/sort flex w-full items-center justify-between gap-2 text-left transition-colors hover:text-ink",
          active ? "text-ink" : "text-ink-soft",
        )}
      >
        <span className="min-w-0 truncate">{label}</span>
        <span
          className={cn(
            "shrink-0 transition-opacity",
            // 未激活常显淡箭头：只在 hover 出现时，用户会以为这一列不能排序。
            active ? "opacity-100" : "opacity-40 group-hover/sort:opacity-100",
          )}
        >
          {dir === "desc" ? <ChevronDown className="size-3" /> : <ChevronUp className="size-3" />}
        </span>
      </button>
    </th>
  );
}