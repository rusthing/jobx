# jobx 权限数据

本目录只放 jobx 自己拥有的数据：`app.jsonl`（jobx 应用，`g` 绑定根分组 `002`）、
`route.jsonl`（75 条路由）、`whitelist.jsonl`（27 条白名单）、`menu.jsonl`（4 条一级菜单）、
`page-components.json`（jobx-web 壳里登记过的页面组件，由 `cd jobx-web && npm run manifest`
生成，别手改；`perm-sync` 用它校验菜单行的 `cp` 是不是真有个页面能渲染）。

分组、权限点由 adm-rs 统一维护。jobx 的权限树是 `002 计划任务` → `002001 任务调度` →
`002001001 任务计划` / `002001002 任务记录` / `002001003 任务分组`；本目录的路由通过
`g` 引用这些第三层分组。字段含义、增删改与同步命令见
[adm-rs/data/README.md](../../adm-rs/data/README.md)。

jobx-web 只有 4 个页面（调度总览、任务计划、执行记录、执行器）；计划分组已并入任务计划页
（「管理分组」抽屉），同属一类，所以菜单扁平为 4 个一级节点，不再保留“运行”目录。

同步时把两个目录一起交给 `perm-sync`：

```bash
cd adm-rs
cargo run -p adm-svr --bin perm-sync -- \
  --config adm-svr/adm-svr.toml \
  --data-dir data --data-dir ../jobx/data
```

jobx 的路由代码清单由 jobx 自己的 CI 导出后通过 `--code-routes jobx-svr:<file>` 传入，
用于检查“代码有但数据未声明”。
