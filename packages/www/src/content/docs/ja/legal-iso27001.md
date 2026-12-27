---
title: "ISO 27001コンプライアンス"
description: "Rediaccが、資産管理、暗号化、バックアップ、ログ、ネットワークセキュリティに関するISO 27001附属書Aの管理策にどう対応するか。"
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: ja
sourceHash: "086627cc925428f5"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

ISO/IEC 27001:2022は、情報セキュリティマネジメントシステム（ISMS）の国際規格です。参照：[ISO/IEC 27001:2022](https://www.iso.org/standard/27001)

Rediaccは、ISMSにおける技術的な管理策の1つの構成要素です。すべての管理策を網羅するわけではなく、組織を認証するものでもありません。下の表は、Rediaccが支援する管理策を対応づけています。

## 附属書Aとの対応

2022年版では、附属書Aが、組織的、人的、物理的、技術的な管理策にグループ化されています。以下のラベルは、管理策のトピックを示します。

| 管理策のトピック | Rediaccの機能 |
|---------------|--------------------|
| 資産の目録 | 各リポジトリには、一意のGUIDがあります。`rdc machine status <machine> --repositories`で、マシン上のリポジトリを一覧表示します。 |
| 暗号化 | すべてのリポジトリは、それぞれ専用のキーで保存時に暗号化されます。リモートの操作はSSHで実行されます。configストアは、クライアント側で暗号化されます。 |
| アクセス制御 | SSHキー、IPバインドとチームのスコープを持つAPIトークン、オプションの二要素認証。 |
| バックアップ | `rdc repo push`と`rdc repo pull`による、暗号化された宛先へのバックアップ。`rdc repo admin validate`で完全性を確認します。[バックアップ先](/ja/docs/backup-destinations)を参照してください。 |
| ログと監視 | 監査ログは、認証、APIトークン、configストア、ライセンス、マシンの操作を記録します。`rdc machine status`は、マシンのヘルスを表示します。 |
| ネットワークセキュリティ | リポジトリごとに、1つのDockerデーモンとネットワークがあり、リポジトリ同士は通信しません。 |
| セキュアな開発 | フォークにより、本番と同一性のあるテスト環境が得られます。フォークには、サニタイズしない限り、本番データが含まれます。 |

## 資産管理

すべてのリポジトリは、個別の資産です。

- 作成時に、GUIDが割り当てられます。
- `rdc machine status <machine> --repositories`は、マシンごとのリポジトリを表示します。
- フォークの関係は、クローンされた環境の由来を記録します。

## 変更管理

フォークのワークフローは、変更プロセスに適合します。

1. **フォーク。** `rdc repo fork`が、本番のリポジトリをコピーします。
2. **テスト。** フォークで、変更を適用して検証します。
3. **昇格。** `rdc repo promote`が、フォークを本番に入れ替えます。
4. **監査。** 監査ログは、各操作を、タイムスタンプと実行した主体とともに記録します。

監査ログが示すのは、何が行われたかであり、変更が承認されたかどうかではありません。承認は、組織自身のプロセスに残ります。

## 監視

- 監査ログのエクスポートは、定期的なセキュリティレビューに使えます。
- `rdc machine status <machine> --system`は、マシンのヘルスを表示します。
- `rdc repo admin validate`は、予期しないシャットダウンの後や、バックアップの後に、リポジトリの完全性を検証します。

## 組織のセキュリティ設定

所有者と管理者は、ポータルの「組織のセキュリティ」ページで、組織全体に対してこれらの管理策を設定します。同じページのコンプライアンスエクスポートには、各設定の現在の値、セキュリティレベルごとの値、下表の附属書Aの管理策が載るため、監査人はエクスポートからサンプルを取ってこの表と照合できます。[組織のセキュリティ](/ja/docs/organization-security)を参照してください。

| 設定 | エクスポートのキー | 附属書Aの管理策 |
|---|---|---|
| 二要素認証を必須にする | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| 二要素認証の猶予期間 (日) | `identity.twoFactorGraceDays` | A.8.5 |
| セッションの無操作タイムアウト (分) | `session.idleMinutes` | A.8.5 |
| セッションの有効期間 (時間) | `session.absoluteHours` | A.8.5 |
| APIトークンの上限 (日) | `token.apiMaxDays` | A.5.17, A.8.5 |
| APIトークンに有効期限を必須にする | `token.apiExpiryRequired` | A.5.18 |
| エージェント許可の上限 (日) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| 接続した AI はオリジナルの削除を求められない | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| 無人ウィンドウの上限 (時間) | `console.unattendedMaxHours` | A.8.2 |
| 必須のセキュリティメール | `notice.mandatorySecurityMails` | A.8.15 |
| 招待ドメイン | `membership.inviteDomains` | A.5.16 |
| ストレージのアイドルロック上限 (分) | `config.maxIdleLockMinutes` | A.8.5 |
| 承認ウィンドウの上限 (分) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| 危険を承知で許可 | `config.dangerousAllow` | A.8.2 |
| キー変更後に再招待 | `config.reinviteAfterKeyChange` | A.5.18 |
| 追加認証の最低レベル | `config.stepupMinimum` | A.5.17, A.8.5 |
| AIモードを無効化 | `console.aiModesDisabled` | A.8.2 |
| SSHパスの有効期間 (日) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| 別の組織によるリポジトリの引き継ぎ | `repository.takeover` | A.5.15, A.5.18 |
| アプリのコピー起動時に許可する最も開いた状態 | `exposure.copiesStart` | A.5.15 |
| 重大な欠陥があるとき、各アプリへのアクセスを自動で閉じる | `exposure.autoClose` | A.8.16 |
| アプリの最も開いた状態（まだ提供していません） | `exposure.appState` | A.5.15 |
| ロック解除にパスキーを必須にする | `config.requirePasskey` | A.8.5 |
| 別の承認キー | `config.requireSeparateApprovalKey` | A.8.2 |
| チームの分離 | `config.teamIsolation` | A.5.15 |
| セキュリティ連絡先 | `notice.securityContact` | A.5.24 |

## 関連ページ

- [コンプライアンスの概要](/ja/docs/legal-overview)
- [アーキテクチャ](/ja/docs/architecture)
- [リポジトリ](/ja/docs/repositories)
