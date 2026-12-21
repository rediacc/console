---
title: "アカウント管理"
description: "Rediaccの組織、メンバー、ロール、チーム。"
category: "Guides"
tags:
  - account
subcategory: account
order: 12
language: ja
sourceHash: "39ff740996bdce8e"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# アカウント管理

アカウントを登録すると、組織が自動的に作成されます。組織は、マシン、リポジトリ、サブスクリプション、そして招待されたメンバーをまとめる最上位のコンテナです。1つのアカウントに組織は1つだけで、すべてのチームとリソースはその組織に属します。プラン、請求、ライセンスについては[サブスクリプションとライセンス](/ja/docs/subscription-licensing)を参照してください。

![Registration Flow](/img/account-registration-flow.svg)

## 組織

組織には一意の名前（初期値はオーナーのメールアドレス）、サブスクリプション、そして全メンバーが自動的に参加するデフォルトチームがあります。新しいアカウントは14日間のトライアルから始まります。サインアップ時に選んだデータリージョンは変更できず、ポータルのリージョンバッジで確認できます。詳しくは[データリージョン](/ja/docs/data-regions)を参照してください。Edgeチャンネルのアカウントでは、サイドバーにEdgeバッジが表示されます。詳しくは[リリースチャンネル](/ja/docs/release-channels)を参照してください。

## プランの上限

各プランは、サブスクリプションに含まれるフローティングライセンスの数と、そこから決まる上限を定めます。フローティングライセンス1つで、一度にマシン1台を有効化できます。マシンの数え方は、[マシンスロットとクラスター](/ja/docs/subscription-licensing-slots)を参照してください。

| プラン | フローティングライセンス | ライセンスあたりのマシン数 | リポジトリサイズ (GB) | 月あたりのセットアップ数 | ユーザー | リポジトリ | マシンあたりのCPU | ライセンスあたりの月額 (USD) |
|---|---|---|---|---|---|---|---|---|
| 無料ライセンス | 1 | 1 | 3 | 0 | 1 | 1 | 16 | 無料 |
| 無料 | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | 無料 |
| Professional | 1～{{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | 1～{{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | 無制限 | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}}以上 | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | 無制限 | 無制限 | 無制限 | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

Enterpriseのリポジトリサイズと月あたりのセットアップ数はデフォルト値で、Enterpriseのお見積もりで引き上げることができます。

## メンバーとロール

![Role Hierarchy](/img/account-role-hierarchy.svg)

| ロール | できること |
|---|---|
| Owner | 完全な管理権限：請求、オーナー権限の移譲、すべてのメンバーとチーム |
| Admin | メンバーの招待と削除、チームの管理、APIトークンの失効 |
| Member | 組織データの閲覧、APIトークンの作成、割り当てられたチームの利用 |

請求を管理できるのはオーナーだけです。プランの開始、支払い方法の変更、アップグレード、解約が対象です。解約すると、アカウントは無料プランに戻ります。

### メンバーを招待する

1. ポータルで**Organization > Members**を開きます。
2. **Invite**を選び、勤務先のメールアドレスを入力します。
3. 招待を送信します。承諾されるまで保留状態になります。

保留中の招待も、プランのユーザー数上限に含まれます。メンバーを削除すると、そのメンバーのAPIトークンとConfig Storageトークンはただちに失効します。

## チーム

チームは、組織内でリソースの範囲を分けるための単位です。どの組織にも、最初からデフォルトチームがあります。

![Team Structure](/img/account-team-structure.svg)

| チームロール | できること |
|---|---|
| Team Admin | チームのメンバーの追加と削除 |
| Member | チームのリソースの利用 |

組織のオーナーと管理者は、メンバーでなくてもすべてのチームにアクセスできます。

## 関連ページ

- [アカウントセキュリティとAPI](/ja/docs/account-security)
- [サブスクリプションとライセンス](/ja/docs/subscription-licensing)
- [委任証明書](/ja/docs/license-chain-delegation)
- [ポータル通知とメール通知](/ja/docs/portal-notifications)
