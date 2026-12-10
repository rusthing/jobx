/**
 * 表头右缘拖拽改列宽。
 *
 * jobx 的列表是原生 `<table>`，列宽由内容和 Tailwind 的 `w-[168px]` 决定。为了不再往
 * 每个 `th`/`td` 里塞样式，这里用 DOM 层增强：给 `<table>` 挂一个 ref，自动在每个
 * 可调整列的表头上放一个 6px 手柄，拖拽时同步改 `th` 与同列 `td` 的宽度。
 *
 * 宽度按业务列下标存 `jobx.table.widths.<pageKey>`，与列显隐（`jobx.table.columns.`）
 * 一样只是「怎么看」的本地偏好。序号列与右固定列（状态 / 操作）不放手柄：它们的位置
 * 由写死的 left/right 偏移决定，拖宽会和相邻固定列叠住。
 */

import { useEffect, useState } from "react";

export const COLUMN_WIDTH_MIN = 72;
export const COLUMN_WIDTH_MAX = 720;

const PREFIX = "jobx.table.widths.";
const HANDLE_ATTR = "data-col-resize";

export type ColumnWidths = Record<number, number>;

function clampWidth(width: number): number {
  return Math.min(COLUMN_WIDTH_MAX, Math.max(COLUMN_WIDTH_MIN, Math.round(width)));
}

function read(pageKey: string): ColumnWidths {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PREFIX + pageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const result: ColumnWidths = {};
    for (const [key, value] of Object.entries(parsed)) {
      const index = Number(key);
      if (!Number.isInteger(index) || typeof value !== "number") continue;
      result[index] = clampWidth(value);
    }
    return result;
  } catch {
    return {};
  }
}

function write(pageKey: string, widths: ColumnWidths) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFIX + pageKey, JSON.stringify(widths));
  } catch {
    // 本地偏好存不进去不影响使用
  }
}

function isFixedColumn(th: HTMLTableCellElement): boolean {
  return th.classList.contains("col-seq") || th.classList.contains("col-sticky-right") || th.classList.contains("col-sticky-right-offset");
}

function setWidth(table: HTMLTableElement, index: number, width: number | null) {
  const th = table.tHead?.rows[0]?.cells[index];
  if (th) {
    th.style.width = width ? `${width}px` : "";
    th.style.minWidth = width ? `${width}px` : "";
    th.style.maxWidth = width ? `${width}px` : "";
  }
  const body = table.tBodies[0];
  if (!body) return;
  for (const row of Array.from(body.rows)) {
    const cell = row.cells[index];
    if (!cell) continue;
    cell.style.width = width ? `${width}px` : "";
    cell.style.minWidth = width ? `${width}px` : "";
    cell.style.maxWidth = width ? `${width}px` : "";
  }
}

function applyAll(table: HTMLTableElement, widths: ColumnWidths) {
  for (const [index, width] of Object.entries(widths)) setWidth(table, Number(index), width);
}

/**
 * 把列宽拖拽挂到一张表上。返回一个 callback ref，直接传给 `<table ref={...}>`：
 * 表格在加载态与数据态之间来回卸载时，callback ref 会重新触发，手柄不会丢。
 */
export function useColumnResize(pageKey: string) {
  const [table, setTable] = useState<HTMLTableElement | null>(null);

  useEffect(() => {
    if (!table) return;

    let widths = read(pageKey);
    applyAll(table, widths);

    const head = table.tHead;
    if (!head) return;

    const handles: HTMLSpanElement[] = [];
    const decorate = () => {
      for (const handle of handles) handle.remove();
      handles.length = 0;
      const cells = Array.from(head.rows[0]?.cells ?? []);
      cells.forEach((th, index) => {
        if (isFixedColumn(th)) return;
        const handle = document.createElement("span");
        handle.setAttribute(HANDLE_ATTR, String(index));
        handle.title = "拖拽调整列宽，双击恢复";
        handle.style.cssText = [
          "position:absolute",
          "top:0",
          "right:0",
          "z-index:30",
          "height:100%",
          "width:8px",
          "cursor:col-resize",
          "user-select:none",
          "touch-action:none",
        ].join(";");

        handle.addEventListener("pointerdown", (event) => {
          event.preventDefault();
          event.stopPropagation();
          const startX = event.clientX;
          const startWidth = th.getBoundingClientRect().width;
          // 监听挂在 window 上：指针拖出表头边界甚至拖出表格时仍然跟手。
          const onMove = (moveEvent: PointerEvent) => {
            const width = clampWidth(startWidth + (moveEvent.clientX - startX));
            setWidth(table, index, width);
          };
          const onUp = (upEvent: PointerEvent) => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            const width = clampWidth(startWidth + (upEvent.clientX - startX));
            widths = { ...widths, [index]: width };
            setWidth(table, index, width);
            write(pageKey, widths);
          };
          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onUp);
        });

        handle.addEventListener("dblclick", (event) => {
          event.preventDefault();
          event.stopPropagation();
          setWidth(table, index, null);
          const next = { ...widths };
          delete next[index];
          widths = next;
          write(pageKey, widths);
        });

        th.appendChild(handle);
        handles.push(handle);
      });
    };

    // 表头随页面状态重渲染（列显隐、密度切换）时手柄会丢，重新挂；
    // 表体因翻页 / 刷新重建时，要把已有的宽度重放回新单元格。
    // 挂手柄本身会改动 thead，观察期间先断开，避免自己触发自己。
    let headObserver: MutationObserver | null = null;
    const rebuild = () => {
      headObserver?.disconnect();
      decorate();
      applyAll(table, widths);
      headObserver?.observe(head, { childList: true, subtree: true });
    };
    headObserver = new MutationObserver(rebuild);
    rebuild();

    const bodyObserver = new MutationObserver(() => applyAll(table, widths));
    if (table.tBodies[0]) bodyObserver.observe(table.tBodies[0], { childList: true });


    return () => {
      headObserver?.disconnect();
      bodyObserver.disconnect();
      for (const handle of handles) handle.remove();
      handles.length = 0;
    };
  }, [table, pageKey]);

  return setTable;
}