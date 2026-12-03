---
title: "リポジトリ"
description: "リモートマシン上で、LUKSで暗号化されたリポジトリを作成、マウント、一覧表示、フォーク、削除します。"
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: ja
sourceHash: "a55e02da7f8ec219"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# リポジトリ

リポジトリは、リモートマシン上にある、LUKSで暗号化されたディスクイメージです。マウントすると、アプリケーションのデータ用の分離されたファイルシステム、ホストのものとは別の専用のDockerデーモン、サービス用のプライベートなループバックIPの範囲が提供されます。

## リポジトリを作成する

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine`と`--size`（たとえば`5G`や`50G`）は必須です。コマンドは、生成された3つの値を表示します。

- **リポジトリのGUID**：マシン上の暗号化されたイメージを識別します。
- **認証情報**：イメージのロックを解除するパスフレーズです。ローカルのCLIのconfigに保存され、マシンには保存されません。
- **ネットワークID**：リポジトリのループバックのサブネットを決めます。

> **認証情報は安全に保管してください。** 認証情報を失うと、データを復旧できません。

## マウントとアンマウント

マウントはデプロイの一部です。`rdc repo up`が、リポジトリを復号してマウントし、そのRediaccfileを実行します。独立したマウントコマンドはありません。

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`rdc repo down --checkpoint`は、アンマウントの前に、`rediacc.checkpoint=true`のラベルが付いたコンテナーのCRIUチェックポイントを作成します。起動と停止については、[サービス](/ja/docs/services)を参照してください。

## ステータスの確認と一覧表示

```bash
rdc repo status my-app
rdc repo list -m server-1
```

一覧には、`Type`列が表示されます。

| タイプ | 意味 |
|---|---|
| `grand` | トップレベルのリポジトリ |
| `fork` | 別のリポジトリのコピーオンライトのフォーク |
| `unknown` | CLIが分類できないリポジトリ。通常は、中断された操作の残りです |

unknownのエントリは、[`rdc machine prune --prune-unknown`](/ja/docs/pruning#phase-3---prune-unknown-surgical)で整理します。

## フォーク

フォークは、独自のGUIDとネットワークIDを持つ新しいリポジトリで、コピーオンライトにより、親のデータを共有します。フォークにかかる時間は、サイズにかかわらず、ほぼ同じです。

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- フォークは、親の認証情報と、ファイルに保存された認証情報を含む、ディスク上のデータを共有します。[Rediaccが分離しないもの](/ja/docs/ai-agents-safety#what-rediacc-does-not-isolate)を参照してください。
- シークレット、GPUのグラント、権限のグラントは、コピーされません。フォークは、それらがない状態で始まります。[シークレット](/ja/docs/repositories-secrets)を参照してください。
- `--no-wait`は、コンテナーが起動した時点で戻ります。進捗は、`rdc machine status <machine> --containers`で確認します。

フォークを、gitのコミットのように、固定し、名前を付け、マージするには、[Git風のブランチ](/ja/docs/repo-branching)を参照してください。

## 所有者を修正する

ワークステーションからアップロードされたファイルは、ローカルのUIDで届きます。共通のユーザー（UID 7111）に設定します。

```bash
rdc repo admin ownership my-app
```

`--uid <uid>`は、別の所有者を設定します。`--root-owned`は、rootが所有するファイルをその所有者に引き渡し、`--dry-run`でプレビュー、`--undo`で元に戻せます。使うタイミングは、[移行ガイド](/ja/docs/migration)にあります。

## 検証とテンプレートの適用

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

`validate`は、ファイルシステムの完全性を確認します。`template list`は、利用可能なテンプレートを表示します。

## 削除

```bash
rdc repo delete my-app
```

削除すると、暗号化されたイメージが破棄され、元に戻せません。フォークのconfigのエントリはアーカイブされ、`rdc repo admin archive restore`でリストアできます。grandリポジトリでは、`--archive-config`で、エントリもアーカイブされます。`--dry-run`を追加するとプレビューでき、`--purge-backups`を追加すると、クラウドのバックアップが期限切れになるのを待たずに、今すぐ削除されます。

## 関連ページ

- [ストレージとサイズ](/ja/docs/repositories-storage)：リサイズ、trim、自動拡張
- [リソース制限](/ja/docs/repositories-limits)：メモリ、CPU、I/O、RAMボリューム
- [シークレット](/ja/docs/repositories-secrets)：デプロイ時の認証情報
- [リポジトリを移動する](/ja/docs/repositories-migrate)：ライブマイグレーションと整理
- [サービス](/ja/docs/services)
