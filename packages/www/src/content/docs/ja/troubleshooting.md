---
title: "トラブルシューティング"
description: "SSH、セットアップ、リポジトリ、サービス、Docker、ターミナルのよくある問題の対処と、サポートへの連絡方法。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: ja
sourceHash: "872f870150eec9b2"
sourceCommit: "79992ed9c5402e9ca4182f9e7c3652c1d3f7b50d"
---

# トラブルシューティング

ほとんどの問題は、SSH接続、マシンのセットアップ、リポジトリのサービス、またはそのDockerデーモンの、いくつかの場所のどれかで起こります。まず`rdc doctor`を実行してください。CLI、Rediaccエージェント、Docker、有効なconfigを確認し、終了コード`0`、`1`（警告）、`2`（エラー）で終了します。

## SSH接続が失敗する

1. `rdc term connect server-1 -c "hostname"`で、接続をテストします。DNS、SSHポート、キー認証を一度に確認します。
2. `rdc machine list`で、アドレス、ユーザー、ポートを確認します。
3. `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50`で手動で接続し、CLIの問題とネットワークの問題を切り分けます。
4. `rdc machine scan-keys server-1`で、ホストキーを更新します。

## ホストキーの不一致

サーバーを再インストールした、またはSSHキーを変更すると、「host key verification failed」が表示されます。新しいキーを取得して、configを更新します。

```bash
rdc machine scan-keys server-1
```

## マシンのセットアップが失敗する

- SSHユーザーには、パスワードなしの`sudo`が必要です。
- サーバーには、空きディスク容量が必要です。
- `--debug`を付けて再実行すると、詳細な出力が得られます：`rdc machine setup server-1 --debug`

ディストリビューション固有の原因（SELinux、AppArmor、パッケージマネージャー、カーネルモジュールの不足）は、[トラブルシューティング：ディストリビューション](/ja/docs/troubleshooting-distributions)にあります。

## リポジトリの作成が失敗する

- マシンのセットアップが完了し、データストアが存在することを確認します。
- 空きディスク容量を確認します。
- Rediaccエージェントがない場合は、セットアップをもう一度実行して、再インストールします。

## サービスが起動しない

1. Rediaccfileが、有効なBashであることを確認します。
2. `docker compose`ではなく、`renet compose --`を呼び出していることを確認します（[サービス](/ja/docs/services)）。
3. イメージをプルできることを確認します。たとえば、`up()`で`renet compose -- pull`を実行します。
4. コンテナーのログを読みます。

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Permission denied

- リポジトリの操作は、サーバー上で`sudo`を通じて実行されるため、SSHユーザーが、それを使える必要があります。
- データストアのディレクトリの権限を確認します。

## Dockerの問題

リポジトリのDockerではなく、ホストのDockerにコンテナーがある、`docker run`の中にネットワークがない、Rediaccエージェントのアップグレード後にデーモンが失敗する、という問題は、[トラブルシューティング：Docker](/ja/docs/troubleshooting-docker)で扱っています。

## VS Codeの権限エラー

`rdc vscode connect`での`scp: ... Permission denied`のようなエラーは、古いバージョンのRediaccエージェントのセッションが残したファイルが原因です。現在のバージョンは、接続時に所有者を修復します。エラーが続く場合は、[リポジトリのデーモンを再起動](/ja/docs/troubleshooting-docker)して、もう一度接続してください。

## ターミナルが開かない

- `rdc term connect server-1 -c "ls -la"`で、コマンドをインラインで実行します。
- `--external`を追加すると、別のターミナルウィンドウが強制的に開きます。
- Linuxでは、`gnome-terminal`、`xterm`、またはそのほかのターミナルエミュレーターをインストールします。

## サポートに連絡する

これらの対処で解決しない場合は、ポータルのSupportページ（`/account/support`）から、Rediaccのチームにメッセージを送れます。返信は48時間以内を見込んでいます。

1. `rdc doctor`を実行し、その出力を保管します。
2. 件名を選びます：General Inquiry、Technical Support、Partnership、Disaster Recovery、Other。
3. コマンド、エラーのテキスト、関係するマシンとともに、問題を説明します。
4. **Send Message**を選びます。

## 関連ページ

- [監視](/ja/docs/monitoring)
- [トラブルシューティング：Docker](/ja/docs/troubleshooting-docker)
- [サービス](/ja/docs/services)
- [要件](/ja/docs/requirements)
