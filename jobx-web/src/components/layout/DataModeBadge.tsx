import { Badge } from "@/components/ui/primitives";
import { getDataMode, setDataMode, subscribeDataMode } from "@/lib/api";
import { useSyncExternalStore } from "react";

/** jobx 顶栏演示/实时切换；由 app.config.ts 注入公共 AppShell。 */
export function DataModeBadge() {
  const mode = useSyncExternalStore(subscribeDataMode, getDataMode, () => "mock" as const);
  if (mode !== "mock") return null;
  return (
    <button
      type="button"
      onClick={() => setDataMode("live")}
      title="当前展示的是内存演示数据，点击切回实时接口"
      className="cursor-pointer"
    >
      <Badge tone="warn" dot>演示数据</Badge>
    </button>
  );
}
