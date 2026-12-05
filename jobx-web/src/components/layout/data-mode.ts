import { useEffect, useState } from "react";
import { getDataMode, subscribeDataMode, type DataMode } from "@/lib/api";

/** 当前数据源（演示 / 实时）；切换后所有订阅处同步刷新 */
export function useDataMode(): DataMode {
  const [mode, setMode] = useState<DataMode>(() => getDataMode());
  useEffect(() => subscribeDataMode(setMode), []);
  return mode;
}
