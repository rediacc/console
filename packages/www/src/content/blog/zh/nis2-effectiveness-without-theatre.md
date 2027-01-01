---
title: 年度渗透测试不过是合规表演。NIS2 Article 21(2)(f) 让这成了一个真问题。
description: NIS2 要求提供证据，证明安全与恢复措施在当前生产环境中切实有效。每周在一份全新的生产副本上做一次演练，就能把一年一次的测试变成一整年带日期的记录。
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - sre
  - dr-testing
  - effectiveness
  - incident-reporting
featured: false
language: zh
audience: "NIS2 基本实体或重要实体中负责恢复演练和补丁演练的 SRE 负责人、运维经理和安全工程师。"
readerProblem: "审计人员要求提供控制措施在当前生产环境中有效的证据，而团队手里只有一次针对过时预发布环境的年度测试。"
benefit: "每周在一份全新的生产副本上演练，留下审计人员可以复核的带日期记录，一名工程师就能完成。"
proofSource:
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/portal-runs.md
  - packages/www/src/content/docs/en/incident-reports.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
sourceHash: "7a9927b472b8694a"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
translatedFrom: en
---

> **TL;DR.** 大多数安全团队一年只测试一次恢复，而且是在一份几个月前就已经和生产环境不一样的预发布副本上测试，而 NIS2 Article 21(2)(f) 现在要求提供措施有效的证据。每周在一份全新的生产副本上演练一次，就能用一整年带日期的结果，取代那一次过时的测试。
>
> - **适合谁：** 基本实体或重要实体中的 SRE 负责人、运维经理，以及负责执行演练的工程师。
> - **问题：** “每年对预发布环境做一次渗透测试”，并不能证明某项控制措施在实际运行的系统上有效。
> - **结果：** 一套一名工程师就能执行的每周例行流程：复制生产环境、测试变更、证明可以恢复、记录结果、删除副本。
> - **一个数字：** 在[我们的 PocketOS 测试](/zh/blog/i-tested-rediacc-against-the-pocketos-incident)中，一个 128 GB 的生产仓库端到端复制只用了 7.2 秒。

## 问题所在

问一支中等规模的 SRE 团队，上一次完整恢复一整套系统（应用、数据库和配置）并确认它能正常工作是什么时候。常见的回答是：“去年的桌面推演。”

NIS2 Article 21(2)(f) 要求制定“评估网络安全风险管理措施有效性的政策和程序”。它并没有说“每年一次”。Article 21(2)(e) 又补充了“网络和信息系统在获取、开发和维护过程中的安全，包括漏洞处理和披露”。两项措施放在一起读，意思就是：与安全相关的变更，应当在一个与当前生产环境相似的环境中测试，并且要有证据表明测试得出了结果。

Article 21(2)(c) 还加上了备份管理和灾难恢复。一份从未恢复过的备份，只是一项存在的控制措施，而不是一项被证明有效的控制措施。“我们有备份”和“我们上周二恢复过，恢复出来的系统通过了冒烟测试”之间的差别，正是审计人员现在会追问的差别。

### 预发布环境为什么过不了这一关

等到团队拿预发布环境来测试时，它和生产环境之间已经隔着三样东西。

**数据形态。** 生产环境有长尾：8,000 个字符的备注字段、带 NULL 的历史遗留行、导入了整套 CRM 历史的租户。1% 的抽样带不出这些东西。

**规模。** 一条在 10,000 行上 50 毫秒返回的查询，在 1,200 万行上可能要 8 秒。资源耗尽类的漏洞取决于数据量。

**配置漂移。** 生产环境会不断积累环境变量、轮换过的密钥、续期的证书，以及本该关掉的功能开关。预发布环境里还是去年夏天的配置。安全漏洞恰恰就藏在这些差异里。

所以，一个在预发布环境上通过的补丁、一份针对预发布环境的干净渗透测试报告、一次成功的预发布环境恢复，能说明的东西都比看上去要少。

### 团队为什么将就着用预发布环境

能在真实数据上测试的工具，都是按次计价的。备份厂商的即时恢复功能可以挂载一份备份来测试，但每次测试仍需工程师规划和执行，所以大多数团队一个季度才做一次。数据库虚拟化能提供逼真的数据库副本，却不包括应用服务、配置和容器状态。数据脱敏工具解决的是测试数据的隐私问题，而不是配置问题。手工搭建“恢复到并行环境”，每次演练要花好几天。当每次演练的成本随着环境变大而上涨，演练就会越来越少，而越来越少就谈不上持续。

## 带来的改变

当复制一份生产环境只需几秒、在内容分化之前几乎不占磁盘时，演练就不再是一个项目。这份副本（Rediacc 称之为 fork）带着仓库的数据、容器、配置和生命周期钩子，与原仓库隔离运行，演练结束后即被删除。fork 的工作方式见 [Fork 仓库](/zh/docs/tutorial-forking)。

对一个 NIS2 合规计划来说，这会带来三点变化：

- **被测试的系统就是当前的生产环境**，在测试前几分钟复制，而不是去年夏天的预发布副本。
- **演练可以每周进行**，不需要变更窗口，因为副本存在期间原仓库照常服务。
- **外部服务的凭证留在副本之外**，只要它们以仓库密钥的形式保存，演练就不会用线上密钥去调用支付服务商或邮件中继（[仓库密钥](/zh/docs/repositories-secrets)）。

## 实际操作

下面是针对一个生产仓库、由一名工程师执行的每周例行流程。这里的仓库名为 `orders`。

**1. 复制生产环境。** 标签里带上 ISO 周数，记录一看就懂。

```bash
rdc repo fork orders --tag drill-2026w19
rdc repo up orders:drill-2026w19
```

**2. 在副本上应用待测试的变更。**

```bash
rdc term connect orders:drill-2026w19 -c "apt-get install -y openssl=3.5.5-1"
```

这个会话只在副本内部运行。仓库之间的隔离见[架构](/zh/docs/architecture)。

**3. 针对副本自己的 URL 运行团队的冒烟测试。** 这一步由团队负责：健康检查端点、登录、一笔真实交易。

**4. 证明可以恢复。** 用一个临时名称恢复快照并进行比较，就能证明备份可以打开且内容一致：

```bash
rdc backup verify orders --restore-test
rdc backup check orders
```

`--restore-test` 会用临时名称恢复快照、进行比较，然后删除副本。`rdc backup check orders` 会用口令打开一个最近的快照并恢复一个文件。通过检查的快照会被标记为 `proven`（[验证与修复备份](/zh/docs/backup-restore-verify)）。

**5. 记录并清理。**

```bash
rdc repo delete orders:drill-2026w19 -y
```

当演练通过 Web 控制台或 `rdc --proxy` 执行时，每一步及其结果都会出现在组织的[运行记录](/zh/docs/portal-runs)中，于是 fork、测试会话、验证和删除构成一条带日期的完整轨迹。此外，通过 `rdc` 进行的配置变更、拒绝和明文查看，都会写入一个本地日志文件，每一行都与前一行链接，并由 `rdc config audit verify` 校验（[审计日志](/zh/docs/ai-agents-safety-audit)）。

一名工程师每周执行一次，一年下来就有 52 份带日期的演练记录，而不是一份。

### 当事件发生时

NIS2 Article 23 规定了三个期限：24 小时内发出早期预警，72 小时内提交事件通报，在该通报后一个月内提交最终报告。团队还在恢复服务的时候，时钟就已经在走了。

通常的取舍是：要么恢复服务照顾客户，要么冻结现场保留证据。有了副本，就不必二选一：fork 被攻陷的仓库，保留其状态用于分析，同时在旁边用最后一份干净的备份恢复服务。

```bash
rdc repo fork orders --tag forensic-2026-05-09
rdc repo pull orders:serving-2026-05-09 --from offsite
rdc repo up orders:serving-2026-05-09
```

在付费方案中，宣布一起事件后会启动 24 小时和 72 小时两个计时器，最终报告的一个月期限则从事件通报起算。三份格式为已签名的 JSON、STIX 2.1 或 PDF 的分阶段报告正在计划中，在 Rediacc 托管的账户上尚不可用（[事件报告](/zh/docs/incident-reports)）。网络流量记录正在计划中，在 Rediacc 托管的账户上尚不可用。它们显示的是流量大小和目的地，而不是内容（[取证](/zh/docs/forensics)）。

## 实测证据

- **复制速度：** 在一台磁盘几乎写满的生产机器上，一个 128 GB 的生产仓库端到端 fork 用了 7.2 秒（[PocketOS 测试](/zh/blog/i-tested-rediacc-against-the-pocketos-incident)）。其他硬件和仓库结构会得出不同的数字；演练流程应当在团队自己最大的仓库上计时。
- **恢复证据：** 只有在 `rdc backup check orders` 或 `--restore-test` 用口令打开了真实内容之后，快照才会被标记为 `proven`（[验证与修复备份](/zh/docs/backup-restore-verify)）。
- **防篡改证据：** 本地审计日志把每一行都与前一行链接起来，所以任何一行被编辑或删除，链条都会从那一点开始断开（[审计日志](/zh/docs/ai-agents-safety-audit)）。

## 局限

| Rediacc 提供什么 | 什么仍由团队负责 |
|---|---|
| 每次演练都有一份全新、隔离的生产副本 | 渗透测试本身：仍然需要红队或测试公司来做 |
| 能把快照标记为 `proven` 的恢复测试 | 冒烟测试，以及每个应用“正常工作”的定义 |
| 通过 Web 控制台或 `--proxy` 执行的每条命令都有带日期的历史 | 运行手册：何时 fork、何时故障切换、何时通知客户、何时报警 |
| 事件计时器和已签名的分阶段报告草稿（付费方案） | 判断一起事件是否需要上报，并向主管机关提交 |
| 付费方案的计划功能：已启用抓取的仓库上的流量记录和异常通知 | SIEM 和 7x24 SOC：目前没有 Splunk、Datadog 或 Sentinel 连接器 |

还有两点局限。fork 与宿主机共享内核，所以内核和操作系统升级无法用这种方式测试。而且在应用运行时制作的副本是崩溃一致的，与断电后的状态相同，所以数据库启动时的恢复过程本身也是演练要测试的内容。

如果“谁来负责 SIEM、SOC 和 Article 23 的申报”的答案是“暂时没人”，那么这个问题要在任何演练工具之前先解决。

## 下一步

先阅读 [NIS2 和 DORA](/zh/docs/legal-nis2-dora) 中的逐条对照，然后参照 [Fork 仓库](/zh/docs/tutorial-forking)，在一个仓库上执行例行流程的第 1 步。采购视角见[供应链一文](/zh/blog/nis2-supply-chain-self-hosted)，预算视角见[真实账单](/zh/blog/nis2-the-real-bill)。
