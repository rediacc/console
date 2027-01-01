---
title: MCP 工具参考
description: Rediacc MCP 服务器提供的每个工具，包括其描述以及是否具有破坏性，并附有代理对话示例。
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 35
language: zh
sourceHash: "29e1f8d19087e3c9"
sourceCommit: "ffb012586945d893086c052ed863d3c99466c185"
---

两个 MCP 服务器的工具都来自同一个注册表。远程服务器提供除仅限本地之外的所有工具，本地服务器则提供全部工具。破坏性工具会更改或删除数据。对于 grand 仓库，本地服务器会先请求人工确认；远程服务器在此功能开启时会在门户中请求人工批准，否则会给出可由人工执行的命令。只读授权会完全隐藏破坏性工具。

## 对话示例

- **检查机器。** “生产机器的状态如何？”代理调用 `machine_status`，获得连接详情、容器、服务、仓库和资源使用情况。
- **部署。** “在预发布机器上部署 gitlab。”代理使用仓库名称和机器名称调用 `repo_up`。
- **跟踪长时间任务。** “恢复 nextcloud 昨晚的备份。”代理调用 `backup_restore`，然后反复调用 `job_wait`（每次最多 50 秒）和 `job_logs`，直到任务完成。
- **调试。** “nextcloud 仓库很慢。”代理调用 `machine_health`、`machine_containers` 和 `repo_logs`，然后给出修复建议。

## 远程与本地工具

<!-- >>> translated-table: mcp-tools -->

| 工具 | 破坏性 | 描述 |
|---|---|---|
| `advisory_check` | 否 | 在指定仓库的每个运行中容器上运行公告的探测(未指定时为配置中的所有仓库)，并为每个容器输出一个判定：`exposed`、`vulnerable-unreachable`、`unaffected` 或 `unknown`。 |
| `advisory_list` | 否 | 列出账户服务器签名源以及通过 rdc advisory import 导入的源文件中的精选公告。 |
| `advisory_show` | 否 | 显示一条精选公告：严重程度、KEV 标记、来源 ID、组件、探测规格及其发布信息。 |
| `backup_browse` | 否 | 列出仓库包含的文件。 |
| `backup_cancel` | 否 | 取消远程机器上正在运行的备份。 |
| `backup_check` | 否 | 通过恢复一个文件，验证此仓库在其机器上的最新快照能否用口令打开。 |
| `backup_immutability_show` | 否 | 显示当前生效的延迟删除窗口。 |
| `backup_list` | 否 | 列出机器上的备份产物。 |
| `backup_manifests` | 否 | 列出服务器上记录的备份快照清单，每项都附有其来源仓库和机器。 |
| `backup_reconcile` | 是 | 将仓库的已存储字节账本重置为存储所持有的数据量（绝不删除备份数据）。 |
| `backup_repair` | 是 | 从本机的副本重新上传存储丢失或保存有误的备份数据。 |
| `backup_restore` | 是 | 将备份产物转换为可用的仓库。 |
| `backup_retention` | 否 | 显示服务器正在执行的快照保留策略。 |
| `backup_retention_preview` | 否 | 显示下一次清理会删除哪些快照，以及能释放多少空间。 |
| `backup_run` | 否 | 立即运行一次备份。 |
| `backup_snapshot` | 否 | 上传备份快照：首次上传全部内容，之后只上传发生变化的部分。 |
| `backup_status` | 否 | 显示远程机器上的备份状态和定时器状态。 |
| `backup_strategy_list` | 否 | 列出所有备份策略。 |
| `backup_strategy_show` | 否 | 显示备份策略的详细信息。 |
| `backup_toc-key_sync` | 是 | 将仓库的列表密钥安装到其所在机器上，或替换为不同的密钥。 |
| `backup_undelete` | 否 | 在延迟删除快照生效之前取消删除。 |
| `backup_usage` | 否 | 显示备份存储配额、已存储字节数以及每个仓库的用量。 |
| `backup_verify` | 否 | 对照备份存储，验证仓库的备份锚点。 |
| `blueprint_list` | 否 | 列出可以安装的应用，以及每个应用的用途和所需条件。 |
| `blueprint_show` | 否 | 显示应用需要什么、会提出哪些问题，以及安装它的命令。 |
| `cluster_snapshot_list` | 否 | 列出集群的分组快照。 |
| `cluster_status` | 否 | 列出所有集群；传入集群名称则显示该集群的完整配置。 |
| `config_access_list` | 否 | 列出配置的访问密钥。 |
| `config_prune` | 是 | 清理本地配置文件 `~/.config/rediacc/<config>.json` 中的冗余内容。 |
| `config_reconcile` | 是 | 根据机器报告的信息重建本地状态存储。 |
| `config_show` | 否 | 显示当前配置的详细信息。 |
| `datastore_list` | 否 | 列出命名的数据存储、它们挂载的位置以及所存内容。 |
| `datastore_snapshot_list` | 否 | 列出数据存储的快照。 |
| `datastore_status` | 否 | 显示一个数据存储：后端、挂载情况、用量、仓库和快照。 |
| `feedback_list` | 否 | 列出此机器可见的反馈报告：ID、简短指纹、状态和日期。 |
| `feedback_report` | 否 | 根据最近一次失败的命令（--last）、已记录的命令（`--command <n>`）或仅一条消息生成报告，原样输出将要发送的内容，确认后发送。 |
| `feedback_show` | 否 | 按 ID（或唯一前缀）显示一份反馈报告，包括状态、出现次数和日期。 |
| `incident_status` | 否 | 列出组织的事件，或显示其中一个事件的范围、时间窗口、各机器上的步骤，以及早期预警、通知和最终报告的期限时钟。 |
| `job_cancel` | 是 | 取消一个正在运行的分离作业。 |
| `job_dismiss` | 是 | 在本地放弃作业票据：其待办步骤被丢弃，该票据不再显示。 |
| `job_gc` | 是 | 删除已完成的作业及其日志。 |
| `job_list` | 否 | 按从新到旧的顺序列出机器上的分离作业。 |
| `job_logs` | 否 | 回放或实时跟踪分离作业的事件日志。 |
| `job_status` | 否 | 显示分离作业的状态。 |
| `job_wait` | 否 | 最多等待 50 秒，直到作业完成。 |
| `legal_credits` | 否 | 显示此账户剩余的额度余额。 |
| `legal_terms` | 否 | 输出以同意文本所用语言显示的法律文件链接及具有约束力的英文链接、当前服务条款版本及其校验和与归档 URL、已记录的接受情况（登录时来自账户服务器，匿名时来自此配置）以及签约主体。 |
| `machine_access_show` | 否 | 显示绑定到某台机器的访问密钥，以及每个密钥在该机器上解析出的范围。 |
| `machine_add` | 否 | 注册一台可通过 SSH 访问的现有机器。 |
| `machine_containers` | 否 | 列出机器上的 Docker 容器。 |
| `machine_converge` | 是 | 逐个重启仍运行在旧运行时布局上的仓库守护进程，使其切换到当前布局。 |
| `machine_deprovision` | 是 | 销毁通过云端创建的机器，并将其从配置中移除。 |
| `machine_gpu_list` | 否 | 列出机器上检测到的 GPU、其规格定义的 CDI 设备名称，以及每个设备分配给的仓库。 |
| `machine_health` | 否 | 为 CI/CD 流水线检查机器的健康状况。 |
| `machine_infra_show` | 否 | 显示机器的基础设施配置（基础域名、公网 IP、端口）以及共享的 TLS 设置（证书邮箱、CF DNS 令牌）。 |
| `machine_infra_tls_status` | 否 | 显示已缓存的证书清单。 |
| `machine_list` | 否 | 列出机器。 |
| `machine_provision` | 是 | 使用 OpenTofu 在云服务提供商上供应一台新机器。 |
| `machine_prune` | 是 | 从机器上移除孤立的数据存储资源和过期快照。 |
| `machine_remove` | 是 | 将机器从配置中移除。 |
| `machine_repos` | 否 | 列出机器上已部署的仓库。 |
| `machine_restart-services` | 是 | 逐个重启机器上仍在运行已被替换版本的 Rediacc 服务，并在处理下一个之前确认每个都已运行新版本。 |
| `machine_scan-keys` | 是 | 将机器的 SSH 主机密钥记录到配置中，并替换其中已有的密钥。 |
| `machine_services` | 否 | 列出机器上由 Rediacc 管理的服务（名称、状态、子状态、重启次数、内存、解析为名称的仓库，原始值在 repository_guid 中）。 |
| `machine_setup` | 是 | 完成机器的接入：安装 Rediacc 服务器代理，并将其准备好用于托管仓库。 |
| `machine_status` | 否 | 获取机器的连接详情（IP、用户、端口、数据存储）、系统信息、容器（仓库解析为名称，原始值在 repository_guid 中，域名，autoRoute）、服务（仓库解析为名称）、仓库（由 GUID 解析出的名称，原始值在 guid 中）以及资源用量。 |
| `provider_add` | 否 | 添加云服务提供商。 |
| `provider_list` | 否 | 列出已配置的、用于机器供应的云服务提供商。 |
| `provider_remove` | 是 | 移除云服务提供商配置。 |
| `repo_admin_fsck` | 否 | 对照机器上实际存在的对象，校验配置中的引用（分支/HEAD），并报告悬空引用和孤立提交。 |
| `repo_cat` | 否 | 将仓库中某个文件的一段有限范围读取到 stdout（诊断信息输出到 stderr）。 |
| `repo_checkout` | 是 | 将不可变提交（或分支末端）即时克隆为新的可写工作分叉，并让 HEAD 指向它。 |
| `repo_commit` | 否 | 将已挂载的工作分叉冻结为新的不可变提交（类似 git）。 |
| `repo_create` | 是 | 创建新仓库。 |
| `repo_delete` | 是 | 删除仓库：原始仓库至少保留七天，并可恢复；分叉会立即删除。 |
| `repo_deleted_list` | 否 | 列出机器仍保留着的已删除仓库，包括机器、名称、GUID、大小，以及每个仓库被永久删除的最早时间。 |
| `repo_diff` | 否 | 在两个分叉仓库之间，输出 git 风格的文件级差异。 |
| `repo_down` | 是 | 停止仓库的 Docker 容器（运行 Rediaccfile 的 down）。 |
| `repo_exec` | 是 | 在仓库容器内运行命令。 |
| `repo_flows` | 否 | 列出某个仓库在指定时间窗口内记录的网络流：时间、进程、目的地、出站和入站字节数，以及已知时目的地的 ASN 和国家或地区。 |
| `repo_fork` | 是 | 为仓库创建一个近乎瞬时的分叉，使用全新的 GUID 和独立的网络（完全独立的副本）。 |
| `repo_gc` | 是 | 基于可达性的垃圾回收：删除机器上任何分支/HEAD 都无法到达的不可变提交对象。 |
| `repo_health` | 否 | 运行仓库 Rediaccfile 的 health() 检查，并以 0（正常）、1（警告）或 2（错误）退出。 |
| `repo_list` | 否 | 列出机器上的仓库。 |
| `repo_log` | 否 | 输出从工作分叉的当前提交（或某个提交引用）可达的提交历史，沿着 'rdc repo commit' 记录的父提交链回溯。 |
| `repo_logs` | 否 | 显示仓库容器的应用日志。 |
| `repo_merge` | 是 | 以不破坏生命周期的方式，将源提交/分叉合并到目标工作分叉。 |
| `repo_migrate` | 是 | 将仓库及其分叉迁移到另一台机器，期间短暂停机；旧机器至少保留旧磁盘七天。 |
| `repo_opens` | 否 | 列出某个仓库在指定时间窗口内记录的文件打开记录：时间、进程和路径，敏感路径会被标出。 |
| `repo_own-port` | 否 | 为应用的某个端口分配它在机器上的专属编号。 |
| `repo_pull` | 是 | 从另一台机器拉取仓库。 |
| `repo_push` | 是 | 将仓库备份推送到存储，或直接推送到另一台机器。 |
| `repo_replicate` | 否 | 为仓库供应只读副本。 |
| `repo_replicate_remove` | 是 | 移除仓库的每个副本集：删除其生成的 k8s 对象（按标签限定），丢弃其分叉数据存储，放弃其快照，并清除状态。 |
| `repo_replicate_status` | 否 | 显示受管的副本集：副本、承载节点、分叉数据存储、快照和刷新时间戳。 |
| `repo_secret_get` | 否 | 显示密钥的 SHA-256 摘要。 |
| `repo_secret_list` | 否 | 列出密钥的键名和模式（绝不显示值，也不显示摘要）。 |
| `repo_status` | 否 | 获取仓库状态（挂载状态、Docker 守护进程是否运行、容器数量、磁盘用量）。 |
| `repo_trim` | 是 | 从已挂载的仓库回收数据存储池空间（在线进行，零停机）。 |
| `repo_undelete` | 否 | 按名称或 GUID 恢复已删除、但其机器仍保留磁盘的仓库；如果有多台机器保留它，请加上 @machine。 |
| `repo_up` | 是 | 部署或更新仓库（运行 Rediaccfile 的 up() 步骤，启动尚未运行的部分）。 |

<!-- <<< translated-table -->

## 仅限本地的工具

这些工具读取调用方自己的磁盘，所以只有 `rdc mcp serve` 提供它们。

<!-- >>> translated-table: mcp-tools-local -->

| 工具 | 破坏性 | 描述 |
|---|---|---|
| `cluster_kubeconfig` | 否 | 通过 SSH 从集群控制节点获取 kubeconfig，并在本地缓存（0600）供 kubectl 使用。 |
| `config_audit_log` | 否 | 读取通过此配置所做变更的审计日志。 |
| `config_audit_verify` | 否 | 验证审计日志的哈希链未被篡改。 |
| `config_current` | 否 | 显示当前生效的配置：名称、文件、解析出的服务器和通道、令牌状态。 |
| `config_list` | 否 | 列出所有配置文件。 |
| `forensics_verify` | 否 | 重新计算证据目录(rdc incident 导出目录)中审计按日文件的哈希链和已签名的取证批次链,并列出每一处缺口和每一处改动。 |
| `incident_export` | 否 | 将事件的时间窗口写入一个目录:带有各时钟信息的事件记录、合并后的时间线、出站字节汇总、原始链清单,以及清单中列出的原始文件(按清单键存放)。 |
| `server_status` | 否 | 显示已安装服务器的健康状况、层级、证书和镜像。 |
| `version` | 否 | 输出 CLI 版本、平台、更新通道和当前许可证：登录时显示方案，未登录时显示 "anonymous (FREE per repository)"，无法连接账户服务器时显示 "unknown (server unreachable)"。 |

<!-- <<< translated-table -->

## 相关内容

- [MCP 服务器设置](/zh/docs/ai-agents-mcp)
- [远程 MCP 服务器](/zh/docs/ai-agents-mcp-remote)
- [AI 代理安全](/zh/docs/ai-agents-safety)
