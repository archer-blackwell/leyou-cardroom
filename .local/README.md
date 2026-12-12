# 本地沙箱资料

这里保存每台电脑的联调数据。Git 只跟踪本说明。不要把整个目录作为验收附件或跨机器同步。

- `active-db` 指向正在使用的资料库副本，未指定时使用 `cardroom/`。有些 `db-recovery-*` 目录仍是当前资料库。启动时还可能用 `LEYOU_LOCAL_DB` 指定目录。
- `admin-accounts.json` 保存本机初始化资料，`control-*.key` 和 `report*.key` 用于本机停机与对账。不要复制、展示或提交这些文件。
- `backups/` 存放带校验清单的冷备。`build/raw/` 是工作台导出微信体验包的输入。保留当前引用的构建、资料库和已验证的备份。

## 每周整理

在仓库根目录列出七天前的日志和候选临时目录，核对当前资料库和正在进行的验收。

```powershell
Get-Content -LiteralPath .local/active-db -ErrorAction SilentlyContinue
Get-ChildItem -LiteralPath .local -Force | Where-Object {
  $_.LastWriteTime -lt (Get-Date).AddDays(-7) -and
  $_.Name -match '\.(log|err|out)$|^db-(diag|recovery)-|^ops-acceptance-db$'
} | Select-Object Name, LastWriteTime, Length
```

清理前先查验收脚本、目录引用及对应服务是否停机。仅清理确认过期的日志和已核实用途的一次性副本。资料库目录须核对完整路径、备份及保留需求，逐个确认后处理。
