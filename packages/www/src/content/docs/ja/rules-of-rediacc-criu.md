---
title: "ライブマイグレーションのルール"
description: "このバージョンではコンテナーのメモリは保存されません。--checkpointの動作と、それがアプリにとって何を意味するかを説明します。"
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: ja
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# ライブマイグレーションのルール

> このバージョンでは、実行中のコンテナーのメモリは保存も復元もされません。どのアプリもディスクから起動します。

| コマンド | 効果 |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | このバージョンでは拒否されます。アプリはディスクから起動します。 |
| `rdc repo push <repo> --to <machine> --checkpoint` | このバージョンでは拒否されます。アプリはディスクから起動します。 |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | このバージョンでは拒否されます。アプリはディスクから起動します。 |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | このバージョンでは拒否されます。アプリはディスクから起動します。 |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | このバージョンでは拒否されます。アプリはディスクから起動します。 |
| `rdc repo up <repo> --skip-checkpoint` | このバージョンでは効果がありません。アプリは常にディスクから起動します。 |
| `renet hub start --checkpoint`と、ラベル`rediacc.hub.checkpoint` | このバージョンでは効果がありません。アイドル状態のコンテナーは削除され、そのワークスペースは残ります。 |
| ラベル`rediacc.checkpoint=true` | このバージョンでは効果がありません。何も保存せず、コンテナーに追加の権限も与えません。アプリの起動時にその旨が表示されます。 |

## アプリにとって何を意味するか

- **停止するとメモリは失われます。** コンテナーがメモリ上にだけ保持しているものは、停止、移動、または別のマシンでの起動の後には残らず、フォークにも引き継がれません。残す必要があるものは、ボリュームに保存してください。
- **接続も切れます。** すべての永続的な接続（データベースのプール、WebSocket、キュー）は、自力で再接続しなければなりません。そうするライブラリを使ってください。
- **実行中のアプリのコピー**が持つのは、電源が突然切れた後と同じように、その瞬間にディスク上にあるものです。すべてを含むコピーが必要な場合は、先にアプリを停止してください。
- **権限。** `NET_ADMIN`などのケーパビリティを自身で必要とするサービスは、composeファイルの`cap_add`でそれを指定します。指定できるものは、[ケーパビリティのラベル](/ja/docs/services-privileges#capability-labels)に記載されています。
- **再起動ポリシー**は自動的に管理されます。手を加えないでください。
- **アドレス。** ほかのサービスには、DockerのDNS名ではなく、サービス名で接続します。

## 以前のバージョンが保存したメモリ

アプリには、以前のバージョンが保存したメモリが残っていることがあります。次の起動ではそれを使いません。ボリューム内に退避し、アプリはディスクから起動します。起動時に、それを削除するコマンドが表示されます。

## 関連ページ

- [Rediaccのルール](/ja/docs/rules-of-rediacc)
- [バックアップとリストア](/ja/docs/backup-restore)
- [リポジトリ](/ja/docs/repositories)
- [ライブマイグレーションのチュートリアル](/ja/docs/tutorial-live-migration)
