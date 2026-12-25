---
title: "CLIとサーバーエージェント"
description: "ワークステーションで動くもの、サーバーで動くもの、そして日常の作業にrdcだけで足りる理由。"
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: ja
sourceHash: "fc35718b4066450d"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# CLIとサーバーエージェント

Rediaccは2つの部分で構成されています。`rdc` CLIはワークステーションで動作し、Rediaccエージェントは各サーバーで動作します。手作業でインストールするのは`rdc`だけです。すべてのタスクは`rdc`から開始します。

| | rdc | Rediaccエージェント |
|---|-----|-------|
| **実行環境** | ワークステーション | 各サーバー |
| **接続方法** | SSH | `rdc`から作業を受け取る |
| **対象ユーザー** | すべてのユーザー | `rdc`が操作するため、手作業での操作は不要 |
| **インストール** | 手作業でインストール | `rdc`がインストールし、最新の状態に保つ |

> 日常の作業は、すべて`rdc`で完結します。

## 連携の仕組み

各`rdc`コマンドは、ワークステーションから作業全体を実行します。

1. ローカル設定（`~/.config/rediacc/rediacc.json`）を読み取る
2. SSH経由でサーバーに接続する
3. 新しいバージョンが必要な場合は、サーバー上のRediaccエージェントを更新する
4. サーバー上で操作を実行する
5. 結果をターミナルに返す

手作業でのSSHセッションや、サーバー側でのインストール作業は、ワークフローに含まれません。

## 通常の作業には`rdc`を使用

すべての一般的なタスクはワークステーション上の`rdc`を通じて実行します：

```bash
# Set up a new server
rdc machine setup server-1

# Create and start a repository
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Stop a repository
rdc repo down my-app

# Check machine health
rdc machine health server-1
```

完全なウォークスルーについては、[クイックスタート](/ja/docs/quick-start)を参照してください。

サーバー上で対話型のシェルを使うには、`rdc term connect server-1`で開きます。ワークステーションから接続できない場合の緊急復旧など、サーバー上で直接作業するための少数のコマンドは、[サーバーリファレンス](/ja/docs/server-reference)に掲載されています。これらにはroot権限（`sudo`）が必要です。

## 実験的機能：`rdc ops`（ローカルVM）

`rdc ops`は、ワークステーション上のローカルVMクラスターを管理します。

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> ローカルアダプター経由で動作します。

これらのコマンドは、SSH経由ではなく、ローカルで実行されます。完全なドキュメントについては、[実験的VM](/ja/docs/experimental-vms)を参照してください。

## Rediaccfileに関する注意

`Rediaccfile`は、Rediaccエージェントのコマンドである`renet compose -- ...`でサービスを起動・停止します。Rediaccfileの関数はサーバー上で実行され、そこにはエージェントが既にインストールされているため、同じファイルがどのマシンでも動作します。

ワークステーションからは、`rdc repo up`と`rdc repo down`を使用してワークロードを起動・停止してください。
