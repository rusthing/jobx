-- 任务状态补入 3=Skipped（跳过）
--
-- 一次分派被执行器领走、但一次都没执行（开始执行时已越过 exec_deadline_ms，
-- 或等循环首轮前就收到停机信号）的任务记为 Skipped，不再与 Failed 混在一起，
-- 也不进成功率分母。代码与 VO/DTO 早已使用 3，模型注释此前只列到 2，这里按
-- 模型（model/create-table-pgsql.sql、model/jobx-pgsql.pdm、model/jobx.ldm）
-- 导出的注释同步，仅更新列注释，不改表结构。

comment on column jobx_task.status is
'任务状态
@enum TaskStatus default=Running
  0=Running  运行中
  1=Success  成功
  2=Failed   失败
  3=Skipped  跳过';
