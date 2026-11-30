-- 执行器注册的 jobx 分组改名
--
-- dtw：数字孪生 → 人员定位（区域报警判定 / 状态上报 / 模拟位置推进）
-- dbz：Debezium → 数据改变捕获器（连接器健康检查 / 死信同步）
--
-- 新代码注册计划时直接按新名字 ensure_job_group，但旧库里原有的分组和挂在它
-- 下面的计划不会自动改名；若运维已手工建过新分组，直接 UPDATE 又会撞 name 唯一
-- 约束。所以统一走合并语义：旧分组存在且新分组不存在就改名；两者并存则把计划
-- 迁到新分组再删掉旧分组（jobx_job.group_id 外键是 restrict，必须先迁计划）。
-- 新分组已存在时也刷新备注，避免页面继续显示旧名字的注释。

do $$
declare
    item record;
    old_id bigint;
    new_id bigint;
    now_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
    for item in
        select old_name, new_name, new_remark
        from (values
            (
                '数字孪生'::text,
                '人员定位'::text,
                '人员定位的周期任务：区域报警判定、报警存续期状态上报与模拟位置任务推进'::text
            ),
            (
                'Debezium'::text,
                '数据改变捕获器'::text,
                '数据改变捕获器的连接器健康检查与死信同步计划'::text
            )
        ) as v(old_name, new_name, new_remark)
    loop
        select id into old_id from jobx_group where name = item.old_name;
        select id into new_id from jobx_group where name = item.new_name;

        if old_id is not null and new_id is not null and old_id <> new_id then
            update jobx_job
               set group_id = new_id, update_ms = now_ms
             where group_id = old_id;
            delete from jobx_group where id = old_id;
        elsif old_id is not null and new_id is null then
            update jobx_group
               set name = item.new_name, remark = item.new_remark, update_ms = now_ms
             where id = old_id;
            new_id := old_id;
        end if;

        if new_id is not null then
            update jobx_group
               set remark = item.new_remark, update_ms = now_ms
             where id = new_id;
        end if;
    end loop;
end $$;
