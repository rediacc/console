---
title: "许可链与委托"
description: "Rediacc 如何让许可证签发具备防篡改性，以及本地部署的委托签名如何运作。"
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: zh
sourceHash: "d7b52786d30bb780"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# 许可链与委托

账户服务器签发的每一份许可证，都会被记录在只追加的账本中，每个条目都与前一个条目以密码学方式链接。篡改、重放和许可证共享在机器本身上就可以被检测到。本地部署通过委托证书扩展了这一机制，使本地服务器可以在订阅的限额之内签发许可证。

## 链能防范什么

- **被跳过或重新排序的条目。** 序号在每个订阅内单调递增。
- **被修改的历史。** 每个条目都与其之前的每个条目绑定，所以修改过去的某份许可证会使其后所有的许可证失效。
- **服务器回滚。** 每台服务器上的 Rediacc 代理会记住它为每个仓库见过的最大序号，所以回到过去的服务器会被拒绝。

机器会拒绝未通过其中任何一项检查的许可证，并报告原因。重新验证已安装的许可证会被接受，所以仓库每次都能正常启动。

## 机器检查什么

| 检查 | 失败意味着 |
|---|---|
| 签名有效 | 许可证被伪造或篡改 |
| 序号不低于最近一次见到的序号 | 服务器回滚了链 |
| 重复的序号带有相同的链哈希 | 分叉的链重用了某个编号 |
| 链哈希与许可证内容匹配 | 某个链条目被修改 |

只有以完整级别验证的操作才会读取或推进已记录的链状态。启动仓库从不会移动它。参见[每种操作需要什么](/zh/docs/subscription-licensing-operations)。

## 许可证如何签发和续期

工作站在已认证的状态下请求许可证，服务器用下一个序号对其签名。续期从机器上进行，机器不持有账户凭证：已安装的许可证本身就是授权的证明。续期会保留仓库标识，并获得新的有效期窗口。在付费套餐上，它不会因为超出机器数量限制而失败，而新的签发则会。在免费提供的套餐上，超出限制的续期会被拒绝，但付费套餐结束后的 30 天内除外。参见[机器上的许可证续期](/zh/docs/subscription-licensing-renewal)。

续期可能会以下列代码之一被拒绝。拒绝不会影响已安装的许可证。

| 代码 | 含义 |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | 签名或链哈希与服务器的记录不匹配 |
| `INVALID_LICENSE_PAYLOAD` | 许可证格式错误 |
| `DELEGATION_CERT_INVALID`、`DELEGATION_CERT_EXPIRED`、`DELEGATION_CERT_REVOKED` | 附带的委托证书验证失败、已过期或已被吊销 |
| `LICENSE_IDENTITY_MISMATCH` | 该机器不是获得许可的机器，且 40 天宽限期已过 |
| `SUBSCRIPTION_LAPSED`、`GRACE_PERIOD_ENDED`、`TRIAL_REQUIRED` | 订阅需要处理 |
| `RENEWAL_OVER_MACHINE_LIMIT` | 在免费提供的套餐上，续期会超出机器数量限制，且付费套餐结束后的 30 天已过 |
| `REPO_GUID_OWNERSHIP_CONFLICT` | 该仓库属于另一个订阅 |
| `LICENSE_RENEWAL_FAILED` | 其他任何失败 |

## 本地部署的委托

本地部署服务器使用自己的密钥签发许可证，并由上游账户服务器颁发的委托证书授权。Rediacc 代理会验证两个层级：先对照 Rediacc 验证证书，再对照证书验证许可证。本地部署服务器无法在其套餐限额之外签发，无法超过证书中的总签发数量，也无法在有效期结束后继续签发。每个订阅有一份有效证书，客户在门户的 **/account/delegation-certs** 管理它。

有效期、套餐默认值、单一有效证书的强制规则以及门户工作流程见[委托证书](/zh/docs/license-chain-delegation)。离线续期、分叉检测和审计见[离线隔离环境的续期与审计](/zh/docs/license-chain-air-gapped)。

## 相关内容

- [委托证书](/zh/docs/license-chain-delegation)
- [离线隔离环境的续期与审计](/zh/docs/license-chain-air-gapped)
- [本地部署安装](/zh/docs/on-premise)
- [订阅与许可](/zh/docs/subscription-licensing)
- [发布渠道](/zh/docs/release-channels)
