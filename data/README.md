# jobx 权限数据

本目录只放 jobx 自己拥有的数据：`app.jsonl`（jobx 应用）、`route.jsonl`（75 条路由）、
`whitelist.jsonl`（27 条白名单）、`menu.jsonl`（jobx 侧栏菜单）。

分组、权限点由 adm-rs 统一维护；本目录的路由通过 `g` 引用 `adm-rs/data/group.jsonl`
里的第三层分组。字段含义、增删改与同步命令见 [adm-rs/data/README.md](../../adm-rs/data/README.md)。

同步时把两个目录一起交给 `perm-sync`：

```bash
cd adm-rs
cargo run -p adm-svr --bin perm-sync -- \
  --config adm-svr/adm-svr.toml \
  --data-dir data --data-dir ../jobx/data
```

jobx 的路由代码清单由 jobx 自己的 CI 导出后通过 `--code-routes jobx-svr:<file>` 传入，
用于检查“代码有但数据未声明”。
