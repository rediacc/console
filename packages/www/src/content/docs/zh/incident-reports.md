---
title: "事件报告：分阶段、已签名、可验证"
description: "以 JSON、STIX 2.1 或 PDF 生成事件的预警、通知和最终报告，已签名且可验证，字段映射到 NIS2 和 GDPR。"
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: zh
sourceHash: "e5e95424f08100dd"
sourceCommit: "b1b9f27040dca1831906a6c426c3c760a1f186f4"
---

# 事件报告

已宣布的事件（[事件响应](/zh/docs/incident-response)）会产生三份分阶段的报告，用于向监管机构提交。这些报告正在计划中，在 Rediacc 托管的账户上尚不可用。Rediacc 根据证据生成这些文档。事件是否重大或需要上报，仍由客户自行判断，每份报告都会这样声明。Rediacc 不会代表客户提交任何内容。

## 阶段

每个阶段都沿用前一阶段的各个部分。

| 阶段 | 截止时间 | 新增内容 |
|---|---|---|
| 预警 | 知悉后 24 小时 | 标头、时间线、入侵指标、疑似恶意行为和跨境影响 |
| 通知 | 知悉后 72 小时 | 初步评估、数据影响和 ATT&CK 技术 |
| 最终报告 | 通知后一个日历月 | 根本原因和缓解措施 |

最终报告跟在通知之后，所以请先生成通知。每个事实都会说明其来源：在证据中观察到、由客户填写，或是推断得出。推断的事实会附带置信度和理由。评估、数据类别、成员国、疑似原因、已采取的措施、联系人以及技术，都在生成之前在事件页面上填写。

## 生成报告

在报告可用的情况下，按以下方式生成：

1. 打开事件页面，填写该阶段的客户输入。
2. 以所需的格式下载该阶段，或运行：

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` 只能与 `--stage` 一起使用，默认为 `json`。文件以其报告 ID 命名。

| 格式 | 用途 |
|---|---|
| JSON | 规范的、可验证的形式 |
| STIX 2.1 | 供威胁情报工具使用的指标包 |
| PDF | 可阅读的文档，每页页脚都带有免责声明、二维码和报告哈希 |

PDF 报告支持网站的所有语言。

## 验证报告

每份报告都经过签名，所以签名之后的任何更改都能被检测到。有三种检查方式：

- **验证页面。** PDF 上的二维码会打开 `/account/verify/report/<id>`。检查在浏览器中运行，不会上传任何内容。JSON 文件会被完整检查。PDF 只能与其报告哈希匹配，所以请验证它所源自的 JSON。
- **CLI。** 对于 JSON 报告：

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  当内容或签名不匹配时，该命令以 `1` 退出。
- **证据戳。** 每份报告内部都有该时间窗口的 **验证证据** 结果。

## 字段映射

报告字段映射到 NIS2 第 23(4) 条和 GDPR 第 33(3) 条，所以内容无需重新录入即可沿用。DORA 重大事件模板（实施条例 (EU) 2025/302，附件 I）是自带编号字段的独立报告集，不从 NIS2 各阶段映射。例如，知悉时间对应 NIS2 第 23(4)(a) 条和 GDPR 第 33(1) 条，事件经过对应第 23(4)(d) 条和第 33(3)(a) 条。在某个法规中没有对应项的字段会说明原因。

## 报告不声明什么

- 流量记录证明的是数据量和目的地，而不是内容。
- 事件是否重大或需要上报，由客户自行判断。

## 相关内容

- [事件响应](/zh/docs/incident-response)
- [取证](/zh/docs/forensics)
- [安全事件响应](/zh/docs/security-incident-response)
