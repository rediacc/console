---
title: "サブスクリプションとライセンス"
description: "プラン、マシンスロット、リポジトリのライセンスがどう組み合わさるか、CLIからライセンスを確認、更新する方法。"
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: ja
sourceHash: "723426e0d1bf8f34"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# サブスクリプションとライセンス

ライセンスは、サブスクリプションがカバーするマシンの数と、リポジトリを作成、サイズ変更、バックアップできるかどうかを決めます。3つの要素が連携します。アカウントサーバーは、ライセンスに署名し、使用量を追跡します。ワークステーションの`rdc`は、ライセンスを要求し、SSHでマシンにインストールします。各マシンのRediaccエージェントは、アカウントサーバーを呼び出さずに、インストール済みのライセンスをローカルで検証します。

## 2種類の制限

- **フローティングライセンス**は、同時に有効なマシンを数えます。マシンは、サーバーを作成、コピー、移動、復元している間、またはライセンスを更新している間と、その後5時間にわたってスロットを保持します。何も変わらないライセンスの更新では、スロットを保持しません。2027年1月17日から、各ライセンスは暦月（UTC）ごとに最大5台の異なるマシンをカバーし、無料で提供されるプランではマシンスロットあたり3台です。[マシンスロットとクラスター](/ja/docs/subscription-licensing-slots)を参照してください。
- **リポジトリのライセンス**は、1つのマシン上の1つのリポジトリを認可する、署名付きのファイルです。プランの上限と有効期限を持ちます。[各操作に必要なもの](/ja/docs/subscription-licensing-operations)を参照してください。

プランの上限は共有パッケージの1つの表から決まり、[料金ページ](/ja/pricing)のフローティングライセンスとチームの欄が同じ表と一致していることはテストで保証されています。フローティングライセンス1つで、一度にマシン1台を有効化できます。

| プラン | フローティングライセンス | ライセンスあたりのマシン数 | リポジトリサイズ (GB) | 月あたりのセットアップ数 | ユーザー | リポジトリ | マシンあたりのCPU | ライセンスあたりの月額 (USD) |
|---|---|---|---|---|---|---|---|---|
| 無料ライセンス | 1 | 1 | 3 | 0 | 1 | 1 | 16 | 無料 |
| 無料 | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | 無料 |
| Professional | 1～{{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | 1～{{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | 無制限 | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}}以上 | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | 無制限 | 無制限 | 無制限 | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

Enterpriseのリポジトリサイズと月あたりのセットアップ数はデフォルト値で、Enterpriseのお見積もりで引き上げることができます。

## リポジトリのコマンドがライセンスされる仕組み

1. `rdc auth login`でサインインします。
2. `rdc repo create`や`rdc repo up`などのリポジトリのコマンドを実行します。
3. 必要なライセンスがない、または期限切れの場合、`rdc`は、アカウントサーバーに新しいライセンスを要求します。
4. `rdc`は、署名付きのライセンスをマシンに書き込み、マシンは、操作を続行する前に、それをローカルで検証します。

最初のライセンスが必要な操作で、ライセンスが見つからない場合、対話型のターミナルでは、認可のハンドオフが始まります。CLIがURLを表示し、ブラウザーを開こうとして、承認後に一度だけ再試行します。非対話型の環境は、ブラウザーを待つことはなく、代わりに、スコープ付きのトークンが必要です。

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

環境に`REDIACC_TOKEN`と`REDIACC_ACCOUNT_SERVER`を設定する方法でも動作します。トークンのスコープは、自動化に必要な操作に限定してください。ワークステーションとサーバーの役割分担については、[CLIとサーバーエージェント](/ja/docs/rdc-vs-renet)を参照してください。

## トライアルと無料プランへのフォールバック

新規登録は、ProfessionalまたはBusinessの14日間の無料トライアルから始まります。登録時にクレジットカードを登録しますが、最初の請求はトライアルが終了したときだけなので、それ以前に解約すれば、費用はかかりません。トライアルは、お客様ごとに1回です。

無料プラン（料金なしの登録済みアカウント）は、常に残る最低ラインで、登録時の選択肢としては提供されません。キャンセルされたトライアル、解約した有料プラン、支払いの失敗など、サブスクリプションが終了すると、アカウントはここに移ります。トライアルモデルの前に作成されたアカウントは、無料プランへのアクセスを維持します。稼働中のリポジトリは、サブスクリプションが終了した後も動作し続けます。何がいつ止まるかは、[各操作に必要なもの](/ja/docs/subscription-licensing-operations)を参照してください。

Edgeチャンネルのアカウントは、上限が2倍の無料プランで動作し、有料プランは購入できません。[リリースチャンネル](/ja/docs/release-channels)を参照してください。

## ライセンスを確認して更新する

サブスクリプションのステータス、または1台のマシンのステータスを表示します。

```bash
rdc plan status
rdc plan status -m <machine>
```

マシン上の1つのリポジトリのライセンスを更新します。

```bash
rdc plan refresh -m <machine> --repo <repo>
```

`--repo`の参照は、ローカルの`rdc`のconfigで解決できる必要があります。マシン上には存在してもconfigにないリポジトリは、失敗として報告されます。更新の状態を含む、インストール済みのライセンスの詳細は、`rdc machine status <machine> --licenses`で確認します。

## 評価ライセンス

アカウント設定のTrialsタブ（**/account/eval-licenses**）には、通常、概念実証を行うRediaccのパートナーによって、組織に発行された評価ライセンスが一覧表示されます。各行には、エディション、発行日、残り日数つきの有効期限、ステータスが表示されます。**Download**は、有効な評価のライセンスファイルを保存し、期限切れの後は無効になります。有効期限は、完全な停止です。メールのアラートは、[ポータル通知とメール通知](/ja/docs/portal-notifications)の、評価の有効期限に関する設定に従います。

## 関連ページ

- [マシンスロットとクラスター](/ja/docs/subscription-licensing-slots)
- [各操作に必要なもの](/ja/docs/subscription-licensing-operations)
- [マシンでのライセンス更新](/ja/docs/subscription-licensing-renewal)
- [ライセンスチェーンと委任](/ja/docs/license-chain)
- [オンプレミスインストール](/ja/docs/on-premise)
