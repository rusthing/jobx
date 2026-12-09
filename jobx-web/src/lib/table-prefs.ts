import { useCallback, useSyncExternalStore } from "react";

/**
 * 列表表格的本地偏好：紧凑程度（全局）+ 列显隐（按页面）。
 *
 * 只存浏览器本地：这是「怎么看」的偏好，不是业务数据，不占后端字段。
 * 紧凑程度全局生效（切页面不重置），列显隐按页面分开（人员表的列与车辆表无关）。
 */

export type TableDensity = "default" | "middle" | "compact";

export const TABLE_DENSITIES: { value: TableDensity; label: string }[] = [
  { value: "default", label: "默认" },
  { value: "middle", label: "中等" },
  { value: "compact", label: "紧凑" },
];

const DENSITY_KEY = "jobx.table.density";
const COLUMN_PREFIX = "jobx.table.columns.";
const EMPTY: string[] = [];

const cache = new Map<string, string[]>();
const listeners = new Set<() => void>();

let density: TableDensity = "default";
let hydrated = false;

function ensureHydrated() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  const stored = window.localStorage.getItem(DENSITY_KEY);
  if (stored === "middle" || stored === "compact") density = stored;
}

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readHidden(pageKey: string): string[] {
  if (typeof window === "undefined") return EMPTY;
  const hit = cache.get(pageKey);
  if (hit) return hit;
  let value: string[] = EMPTY;
  try {
    const raw = window.localStorage.getItem(COLUMN_PREFIX + pageKey);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed)) value = parsed.filter((item): item is string => typeof item === "string");
  } catch {
    value = EMPTY;
  }
  cache.set(pageKey, value);
  return value;
}

export function setTableDensity(next: TableDensity) {
  ensureHydrated();
  if (next === density) return;
  density = next;
  try {
    window.localStorage.setItem(DENSITY_KEY, next);
  } catch {
    // 隐私模式下 localStorage 会抛：偏好只在本次会话生效，功能不因此中断
  }
  emit();
}

export function getTableDensity(): TableDensity {
  ensureHydrated();
  return density;
}

/** 表格密度：`Table` 自己读，单元格内边距由样式表按 data-density 覆盖。 */
export function useTableDensity(): TableDensity {
  return useSyncExternalStore(subscribe, getTableDensity, () => "default" as TableDensity);
}

export interface TablePrefs {
  density: TableDensity;
  hidden: string[];
}

export function useTablePrefs(pageKey: string) {
  const currentDensity = useTableDensity();
  const hidden = useSyncExternalStore(
    subscribe,
    () => readHidden(pageKey),
    () => EMPTY,
  );

  const setHidden = useCallback(
    (next: string[]) => {
      cache.set(pageKey, next);
      try {
        window.localStorage.setItem(COLUMN_PREFIX + pageKey, JSON.stringify(next));
      } catch {
        // 同上
      }
      emit();
    },
    [pageKey],
  );

  const prefs: TablePrefs = { density: currentDensity, hidden };
  return { prefs, hidden, setHidden };
}