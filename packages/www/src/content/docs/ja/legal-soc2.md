---
title: "SOC 2コンプライアンス"
description: "Rediaccの監査ログ、変更ワークフロー、アクセス制御が、SOC 2のトラストサービス規準の証跡をどう支えるか。"
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: ja
sourceHash: "b4bfa4f041eeec7f"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

SOC 2は、AICPAによる保証の枠組みです。監査人は、組織の管理策が、5つのトラストサービス規準（セキュリティ、可用性、処理の完全性、機密性、プライバシー）に照らして機能しているかを検証します。参照：[AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2)

Rediaccは、セルフホスト型のツールについてSOC 2レポートを保有しておらず、組織を準拠させることもできません。提供するのは、監査人がサンプリングできる、技術的な管理策と証跡です。

## 規準との対応

| 規準 | Rediaccの機能 |
|----------|--------------------|
| セキュリティ（CC6） | リポジトリごとの保存時の暗号化、マシンへのSSHキーアクセス、リポジトリごとに1つのDockerデーモンとネットワーク。認証情報は、お客様の設定に保管されます。 |
| 可用性（A1） | `rdc repo push`と`rdc repo pull`による暗号化されたバックアップと、ロールバック用のフォーク。[バックアップ先](/ja/docs/backup-destinations)を参照してください。 |
| 処理の完全性（PI1） | Rediaccfileの`up`と`down`のフックにより、デプロイを再現できます。`rdc repo admin validate`は、リポジトリの完全性を確認します。 |
| 機密性（C1） | リポジトリごとの暗号化と分離。configストアはクライアント側で暗号化され、サーバーが保持するのは暗号文だけです。 |
| プライバシー（P1〜P8） | リポジトリデータは、お客様のマシンにとどまります。ただし、暗号化されたホスト型バックアップと、[ホスト型コマンドサービス](/ja/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)とAIチャットが読み取るものは除きます。暗号化の認証情報は、お客様の設定に保管されます。 |

## 監査証跡

監査ログには、次の内容が記録されます。

- **認証。** ログイン、ログアウト、パスワードの変更、二要素認証の変更、セッションの失効。
- **認可。** APIトークンの作成と失効、ロールの変更、チームのメンバーシップ。
- **構成。** configストアのプッシュとプル、メンバーの管理、アクセスの失敗。
- **ライセンス。** ライセンスの発行と、サブスクリプションの変更。
- **マシンの操作。** リポジトリの作成、起動、停止、削除、フォーク、バックアップのプッシュとプル、ファイルの同期、ターミナルのセッション。

組織の管理者は、ポータルのアクティビティページで、種類と日付で絞り込み、自分たちのツール向けにJSONをエクスポートできます。[アカウントセキュリティ](/ja/docs/account-security)を参照してください。

## 変更管理

フォークは、本番の状態から出発する、レビュー可能な変更の経路になります。

1. `rdc repo fork`で、本番のリポジトリをフォークします。
2. フォークで、変更を適用してテストします。
3. `rdc repo promote`で、フォークを昇格します。

マシンの操作は、タイムスタンプと実行した主体とともに監査ログに記録されます。承認とレビューの手順は、組織自身のプロセスです。ログが示すのは、何が行われたかであり、承認されたかどうかではないためです。

## アクセス制御

- **マシン。** SSHキー認証。
- **APIトークン。** スコープ付きの権限と、オプションのIPバインド。メンバーがチームを離れると、トークンは失効します。
- **リポジトリ。** 1つのリポジトリへのアクセスで、同じマシン上の別のリポジトリにアクセスできるようになることはありません。
- **configストア。** ローテーションするトークンと、メンバーの即時の失効。[Config Storage](/ja/docs/config-storage)を参照してください。

## 組織のセキュリティ設定

所有者と管理者は、ポータルの「組織のセキュリティ」ページで、組織全体に対してこれらの管理策を設定します。同じページのコンプライアンスエクスポートには、各設定の現在の値、セキュリティレベルごとの値、下表の規準が載るため、監査人はエクスポートからサンプルを取ってこの表と照合できます。[組織のセキュリティ](/ja/docs/organization-security)を参照してください。

| 設定 | エクスポートのキー | SOC 2 の規準 |
|---|---|---|
| 二要素認証を必須にする | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| 二要素認証の猶予期間 (日) | `identity.twoFactorGraceDays` | CC6.1 |
| セッションの無操作タイムアウト (分) | `session.idleMinutes` | CC6.1 |
| セッションの有効期間 (時間) | `session.absoluteHours` | CC6.1 |
| APIトークンの上限 (日) | `token.apiMaxDays` | CC6.1, CC6.2 |
| APIトークンに有効期限を必須にする | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| エージェント許可の上限 (日) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| 接続した AI はオリジナルの削除を求められない | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| 無人ウィンドウの上限 (時間) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| 必須のセキュリティメール | `notice.mandatorySecurityMails` | CC7.2 |
| 招待ドメイン | `membership.inviteDomains` | CC6.2 |
| ストレージのアイドルロック上限 (分) | `config.maxIdleLockMinutes` | CC6.1 |
| 承認ウィンドウの上限 (分) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| 危険を承知で許可 | `config.dangerousAllow` | CC6.3, CC8.1 |
| キー変更後に再招待 | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| 追加認証の最低レベル | `config.stepupMinimum` | CC6.1 |
| AIモードを無効化 | `console.aiModesDisabled` | CC6.3, CC8.1 |
| SSHパスの有効期間 (日) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| 別の組織によるリポジトリの引き継ぎ | `repository.takeover` | CC6.2, CC6.3 |
| アプリのコピー起動時に許可する最も開いた状態 | `exposure.copiesStart` | CC6.1, CC6.6 |
| 重大な欠陥があるとき、各アプリへのアクセスを自動で閉じる | `exposure.autoClose` | CC6.6, CC7.3 |
| アプリの最も開いた状態（まだ提供していません） | `exposure.appState` | CC6.6 |
| ロック解除にパスキーを必須にする | `config.requirePasskey` | CC6.1 |
| 別の承認キー | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| チームの分離 | `config.teamIsolation` | CC6.1, CC6.3 |
| セキュリティ連絡先 | `notice.securityContact` | CC7.3 |

## 関連ページ

- [コンプライアンスの概要](/ja/docs/legal-overview)
- [セキュリティモデル](/ja/docs/security-model)
- [リポジトリ](/ja/docs/repositories)
