---
title: "アーキテクチャ"
description: "Rediaccの仕組み：rdcとrenetの役割分担、リポジトリごとに分離されたDockerデーモン、状態の置き場所"
category: "Concepts"
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: ja
sourceHash: "1c3bbab113f92902"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# アーキテクチャ

Rediaccは、SSHで通信する2つのツールで構成されます。運用担当者のワークステーションで動く`rdc`と、各サーバーで動く`renet`です。このページでは、両者がどのように役割を分担するか、リポジトリがどのように分離されるか、設定がどこにあるかを説明します。

## フルスタック

トラフィックは、インターネットからリバースプロキシを通り、分離されたDockerデーモンへ流れます。各デーモンは、暗号化されたストレージを背後に持ちます。

![Full Stack Architecture](/img/arch-full-stack.svg)

各リポジトリには、専用のDockerデーモン、ループバックIPサブネット（/26、64アドレス）、LUKSで暗号化されたBTRFSボリュームが割り当てられます。ルートサーバーは、すべてのデーモンで稼働中のコンテナーを検出し、ルーティング情報をTraefikに渡します。

## 2つのツール

![Two-Tool Architecture](/img/arch-two-tool.svg)

- **rdc**は、macOS、Linux、Windowsで動作します。ローカルのconfigを読み取り、SSHでサーバーに接続して、renetを呼び出します。
- **renet**は、サーバー上でroot権限で動作します。暗号化されたディスクイメージ、Dockerデーモン、サービスのオーケストレーション、リバースプロキシを管理します。

`rdc`のコマンドはすべて、サーバー上でrenetを実行するSSH呼び出しになるため、手動でSSHログインする必要はありません。どちらのツールを使うかの目安は、[rdcとrenetの違い](/ja/docs/rdc-vs-renet)を参照してください。ローカルのテスト用クラスターについては、[実験的なVM](/ja/docs/experimental-vms)を参照してください。

## rediaccユーザー

`rdc machine setup`は、システムユーザー`rediacc`（UID 7111、シェルは`/sbin/nologin`）を作成します。このユーザーがリポジトリのファイルを所有し、Rediaccfileの関数を実行します。このユーザーとしてログインする人はいません。`rdc`は設定されたSSHユーザー（たとえば`deploy`）として接続し、renetは`sudo`を通じて`rediacc`としてリポジトリの作業を行います。

1. SSHユーザーには`sudo`権限が必要です。
2. すべてのリポジトリデータは、どのSSHユーザーが管理していても、`rediacc`が所有します。
3. Rediaccfileの`up()`と`down()`は、`rediacc`として実行されます。

## Dockerの分離

リポジトリがマウントされると、renetはそのリポジトリ専用のDockerデーモンを起動します。ソケットには、リポジトリのネットワークIDにちなんだ名前が付きます。

```
/var/run/rediacc/net-2816/docker-2816.sock
```

- 別のリポジトリのコンテナー同士は、互いを見られません。
- 各リポジトリは、独自のイメージキャッシュ、ネットワーク、ボリュームを持ちます。
- ホスト自身のDockerデーモンがあっても、それとは別に動作します。

Rediaccfileの関数では、`DOCKER_HOST`が自動的に正しいソケットに設定されます。デーモンのデータはリポジトリの暗号化されたマウント内にあるため、ホストや他のリポジトリから分離されています。

AIエージェントが`rdc term connect <repo>`でリポジトリに入る場合も、同じ分離が適用されます。専用のマウント名前空間にある権限のない`rediacc`セッションで、その1つのデーモンだけに範囲が限定されます。フォークを先に作るワークフローでは、タスクごとにコピーオンライトのフォークが加わるため、エージェントがgrand（本番）リポジトリに触れることはありません。[AIエージェントの安全性とガードレール](/ja/docs/ai-agents-safety)を参照してください。

## 設定の構造

CLIの状態はすべて、`~/.config/rediacc/`にある1つのJSONファイル（`rediacc.json`など）に保存されます。既定のconfigは初回の利用時に作成され、`rdc config init <name>`で名前付きのconfigを作成できます。直接のSSH接続に、外部サービスは不要です。オプションの[暗号化されたconfig同期](/ja/docs/config-storage)は、同じファイルをチームごとに保存します。フィールド、バケット、安全な編集方法は、[設定ファイルの構造](/ja/docs/architecture-config)にあります。

## さらに詳しく

- [ストレージと暗号化](/ja/docs/architecture-storage)：LUKSリポジトリ、ストレージバックエンド、Kubernetesリポジトリ
- [設定ファイルの構造](/ja/docs/architecture-config)：設定ファイルと、その編集方法

## 関連ページ

- [rdcとrenetの違い](/ja/docs/rdc-vs-renet)
- [サーバーリファレンス](/ja/docs/server-reference)
- [セキュリティモデル](/ja/docs/security-model)
