---
title: "ツール"
description: "SSHで、マシンとリポジトリに対して、ファイルを同期し、ターミナルを開き、ポートをトンネリングし、VS Codeを接続します。"
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: ja
sourceHash: "968cd9b127ce6f47"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# ツール

マシンとリポジトリでの日常の作業は、次のコマンドでカバーできます。`repo sync`はファイルを移動し、`term`はシェルを開き、`repo logs`と`repo exec`はコンテナーに到達し、`vscode`はエディターを開きます。すべてSSHで実行されます。CLIの自己更新は、[インストール](/ja/docs/installation)にあります。

## ファイルを同期する

`repo sync`は、SSH経由のrsyncを使います。リモートのパスは、リポジトリのマウントからの相対パスです。

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

アップロードでは、`--local`に複数のパスを指定できます。`--remote`と`--remote-file`は同時に指定できず、`--remote-file`が受け付けるローカルファイルは、ちょうど1つです。

| オプション | 説明 |
|--------|-------------|
| `--dry-run` | 転送せずに、変更をプレビューします |
| `--mirror` | 宛先にある余分なファイルを削除します。ソースがディレクトリの場合のみ |
| `--verify` | 転送後に、チェックサムを確認します |
| `--exclude <patterns...>` | 一致するパスをスキップします |

## ターミナルを開く

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

マシン名を指定すると、サーバーでシェルが開きます。リポジトリ名を指定すると、リポジトリのサンドボックスの中でシェルが開き、`DOCKER_HOST`がリポジトリ自身のデーモンに設定されるため、`docker ps`には、そのコンテナーだけが表示されます。`-c`は、1つのコマンドを実行して終了します。

## コンテナーに到達する

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

どちらのコマンドも、`-c`でコンテナーを指定します。`repo logs`は、`--lines <n>`と`--timestamps`も受け付けます。`repo exec`は、標準入力を開いたままにする`-i`（シェルに必要です）と、`-u <user>`を受け付けます。

マシン全体のコンテナーの状態は、`rdc machine status server-1 --containers`で確認できます。

## ポートを転送する

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

トンネルは、コンテナーに到達するローカルのポートを開きます。`--port`を指定しない場合、コマンドは、実行中の1つのコンテナーのポートを検出します。

## VS Codeを使う

[Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh)拡張機能をインストールして、次を実行します。

```bash
rdc vscode connect my-app
```

このコマンドは、VS Codeを見つけ、SSHの設定を書き込み、リポジトリのパスでRemote SSHのウィンドウを開きます。関連するコマンド：

`rdc vscode list`は、作成した接続を表示し、`rdc vscode cleanup --all`は、そのすべてを削除し、`-c <name>`は1つを削除します。`rdc vscode check`は、VS Codeと拡張機能を確認します。

### ブラウザーでのVS Code

ローカルにVS Codeがない場合は、リポジトリのサンドボックスの中からエディターを提供し、任意のブラウザーで開きます。

```bash
rdc vscode connect my-app --browser
```

エディターのサーバーは、マシンに一度インストールされ、サンドボックス内で動作するため、ファイルツリーとターミナルには、リポジトリから見えるものがそのまま見えます。SSHトンネルとセッションごとのURLで、ブラウザーが開きます。トンネルが閉じた後もサーバーは動き続けるため、再接続ではそれを再利用します。`rdc vscode serve status my-app`と`rdc vscode serve stop my-app`で管理します。

| オプション | 説明 |
|--------|-------------|
| `--no-open` | ブラウザーを開く代わりに、URLを表示します |
| `--url-only` | スクリプト向けにURLを1行表示し、トンネルを維持します |
| `--server-provider <id>` | `openvscode`（既定）または`code-server` |
| `--server-archive <file>` | インターネットなしで、マシンにすでにあるtarballからインストールします |

## 関連ページ

- [リポジトリ](/ja/docs/repositories)
- [CLIとサーバーエージェント](/ja/docs/cli-and-server-agent)
- [チートシート](/ja/docs/rdc-cheat-sheet)
- [トラブルシューティング](/ja/docs/troubleshooting)
