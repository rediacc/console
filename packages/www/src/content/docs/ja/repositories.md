---
title: "リポジトリ"
description: "リモートマシン上で、暗号化されたリポジトリを作成、マウント、一覧表示、フォーク、削除します。"
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: ja
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# リポジトリ

リポジトリは、リモートマシン上にある、暗号化され分離された単位で、お客様の設定に保管される専用のキーを持ちます。マウントすると、アプリケーションのデータ用の分離されたファイルシステム、ホストのものとは別の専用のDockerデーモン、サービスごとに独自のアドレスを持つプライベートなネットワーク範囲が提供されます。

## リポジトリを作成する

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine`と`--size`（たとえば`5G`や`50G`）は必須です。コマンドは、リポジトリの値を生成します。主なものは次のとおりです。

- **リポジトリのGUID**：マシン上のリポジトリを識別します。
- **ディスク鍵**：リポジトリのディスクとそのバックアップを開くパスフレーズです。お客様の設定の`credential`フィールドに保管され、マシンには保存されません。

> **ディスク鍵は安全に保管してください。** ディスク鍵を失うと、データを復旧できません。

## マウントとアンマウント

マウントはデプロイの一部です。`rdc repo up`が、リポジトリを復号してマウントし、そのRediaccfileを実行します。独立したマウントコマンドはありません。

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint`はこのバージョンでは受け付けられません。アプリはディスクから起動します。起動と停止については、[サービス](/ja/docs/services)を参照してください。

## ステータスの確認と一覧表示

```bash
rdc repo status my-app
rdc repo list -m server-1
```

一覧には、`Type`列が表示されます。

| タイプ | 意味 |
|---|---|
| `grand` | トップレベルのリポジトリ |
| `fork` | 別のリポジトリのフォーク |
| `unknown` | CLIが分類できないリポジトリ。通常は、中断された操作の残りです |

unknownのエントリは、[`rdc machine prune --prune-unknown`](/ja/docs/pruning#delete-unknown-images-with---prune-unknown)で整理します。

## フォーク

フォークは、独自のGUIDと独自のネットワーク範囲を持つ、独立した新しいリポジトリです。変更されていないデータを親と共有するため、サイズにかかわらず数秒で準備でき、追加のディスクは変更した分だけ使います。

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- フォークは、親のディスク鍵と、ファイルに保存された認証情報を含むデータを引き継いで始まります。[Rediaccが分離しないもの](/ja/docs/ai-agents-safety#what-rediacc-does-not-isolate)を参照してください。
- シークレット、GPUのグラント、権限のグラントは、コピーされません。フォークは、それらがない状態で始まります。[シークレット](/ja/docs/repositories-secrets)を参照してください。
- `--no-wait`は、コンテナーが起動した時点で戻ります。進捗は、`rdc machine status <machine> --containers`で確認します。

フォークを、gitのコミットのように、固定し、名前を付け、マージするには、[Git風のブランチ](/ja/docs/repo-branching)を参照してください。

## 所有者を修正する

ワークステーションからアップロードされたファイルは、ローカルユーザーの所有権を保ちます。共通の`rediacc`ユーザーに引き渡します。

```bash
rdc repo admin ownership my-app
```

`--uid <uid>`は、別の所有者を設定します。`--root-owned`は、rootが所有するファイルをその所有者に引き渡し、`--dry-run`でプレビュー、`--undo`で元に戻せます。使うタイミングは、[移行ガイド](/ja/docs/migration)にあります。

## 検証とテンプレートの適用

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate`は、ファイルシステムの完全性を確認します。`template list`は、利用可能なテンプレートを表示します。

## 削除

```bash
rdc repo delete my-app
```

アプリは停止され、そのマシンはディスクを少なくとも7日間保持します。それまでは、データ、シークレット、クラウドのバックアップとともに元に戻せます。

```bash
rdc repo deleted list
rdc repo undelete my-app
```

フォークはすぐに削除され、そのデータは元に戻せません。人は、ターミナルで`--now`を付ければ、アプリもすぐに削除できます。AIエージェントにはできません。

`--dry-run`を追加するとプレビューできます。`--now`を付ける場合に`--purge-backups`を追加すると、クラウドのバックアップは期限切れを待たず、[削除の遅延](/ja/docs/backup-restore-retention#delayed-destruction)（デフォルトは7日）の後に削除されます。

## 関連ページ

- [ストレージとサイズ](/ja/docs/repositories-storage)：リサイズ、trim、自動拡張
- [リソース制限](/ja/docs/repositories-limits)：メモリ、CPU、I/O、RAMボリューム
- [シークレット](/ja/docs/repositories-secrets)：デプロイ時の認証情報
- [リポジトリを移動する](/ja/docs/repositories-migrate)：移動の流れと整理
- [サービス](/ja/docs/services)
