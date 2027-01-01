---
title: "アカウント管理"
description: "Rediaccの組織、メンバー、ロール、チーム。"
category: "Guides"
tags:
  - account
subcategory: account
order: 12
language: ja
sourceHash: "150de50f3b9d6cab"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# アカウント管理

アカウントを登録すると、組織が自動的に作成されます。組織は、マシン、リポジトリ、サブスクリプション、そして招待されたメンバーをまとめる最上位のコンテナです。1つのアカウントに組織は1つだけで、すべてのチームとリソースはその組織に属します。プラン、請求、ライセンスについては[サブスクリプションとライセンス](/ja/docs/subscription-licensing)を参照してください。

![Registration Flow](/img/account-registration-flow.svg)

## 組織

組織には一意の名前（初期値は所有者のメールアドレス）、サブスクリプション、そして全メンバーが自動的に参加するデフォルトチームがあります。新しいアカウントは無料プランから始まります。サインアップ時に選んだデータリージョンは変更できず、ポータルのリージョンバッジで確認できます。詳しくは[データリージョン](/ja/docs/data-regions)を参照してください。

## プランの上限

各プランは、サブスクリプションに含まれるライセンスの数と、そこから決まる上限を定めます。1つのライセンスで最大5台のマシンを対象とします。マシンの数え方は、[マシンとクラスター](/ja/docs/subscription-licensing-slots)を参照してください。

| プラン | ライセンス | マシン | リポジトリサイズ (GB) | 月あたりのセットアップ数 | ユーザー | リポジトリ | マシンあたりのCPU |
|---|---|---|---|---|---|---|---|
| 無料ライセンス | 1 | 台数の制限なし | 3 | 0 | 1 | 1 | 16 |
| 無料 | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1～{{limit:PROFESSIONAL.floatingMax}} | ライセンスあたり5 | {{limit:PROFESSIONAL.repoSizeGb}} | ライセンスあたり{{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1～{{limit:BUSINESS.floatingMax}} | ライセンスあたり5 | {{limit:BUSINESS.repoSizeGb}} | ライセンスあたり{{limit:BUSINESS.issuancesPerMonth}} | 無制限 | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}}以上 | ライセンスあたり5 | {{limit:ENTERPRISE.repoSizeGb}} | ライセンスあたり{{limit:ENTERPRISE.issuancesPerMonth}} | 無制限 | 無制限 | 無制限 |

Enterpriseのリポジトリサイズと月あたりのセットアップ数はデフォルト値で、Enterpriseのお見積もりで引き上げることができます。価格は[料金ページ](/ja/pricing)にあります。

## メンバーとロール

![Role Hierarchy](/img/account-role-hierarchy.svg)

| ロール | できること |
|---|---|
| Owner | 完全な管理権限：請求、所有者権限の移譲、すべてのメンバーとチーム |
| Admin | メンバーの招待と削除、チームの管理、APIトークンの失効 |
| Member | 組織データの閲覧、APIトークンの作成、割り当てられたチームの利用 |

請求を管理できるのは所有者だけです。プランの開始、請求プロファイルの変更、アップグレード、解約が対象です。解約したプランは支払い済みの期間が終わるまで続き、その後アカウントは無料プランに移ります。[解約と撤回](/ja/docs/subscription-licensing#cancelling-and-withdrawing)を参照してください。

### メンバーを招待する

1. ポータルで**Organization > Members**を開きます。
2. **メンバーを招待**に勤務先のメールアドレスを入力します。
3. **招待を送信**を選びます。招待は承諾されるまで保留状態になります。

保留中の招待も、プランのユーザー数上限に含まれます。メンバーを削除すると、そのメンバーのAPIトークンとConfig Storageトークンはただちに失効します。

## チーム

チームは、組織内でリソースの範囲を分けるための単位です。どの組織にも、最初からデフォルトチームがあります。

![Team Structure](/img/account-team-structure.svg)

| チームロール | できること |
|---|---|
| Team Admin | チームのメンバーの追加と削除 |
| Member | チームのリソースの利用 |

組織の所有者と管理者は、メンバーでなくてもすべてのチームにアクセスできます。

## 関連ページ

- [アカウントセキュリティとAPI](/ja/docs/account-security)
- [サブスクリプションとライセンス](/ja/docs/subscription-licensing)
- [委任証明書](/ja/docs/license-chain-delegation)
- [ポータル通知とメール通知](/ja/docs/portal-notifications)
