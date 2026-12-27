---
title: "Rediaccのルール"
description: "アプリケーションがRediaccのリポジトリで動作するために従うべき規約：Rediaccfile、compose、デプロイ、よくある間違い。"
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: ja
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Rediaccのルール

すべてのリポジトリは、独自のDockerデーモン、暗号化されたボリューム、専用のアドレス範囲を持つ、分離された環境で動作します。このページのルールに従うアプリケーションは、そのまま動作します。ネットワーク、ストレージ、ライブマイグレーション、セキュリティには、それぞれ専用のページがあります。

## Rediaccfile

- すべてのリポジトリに、ライフサイクルの関数を持つbashスクリプト、`Rediaccfile`が必要です。
- `up()`はサービスを起動し、`down()`は停止します。`info()`は任意で、状態を報告します。
- ファイルは`source`で読み込まれるため、環境変数だけでなく、シェル変数も使えます。

| 変数 | 説明 |
|----------|-------------|
| `REDIACC_WORKING_DIR` | マウントされたリポジトリのルート |
| `REDIACC_NETWORK_ID` | リポジトリの分離された環境の識別子 |
| `REDIACC_REPOSITORY` | リポジトリのGUID |
| `{SVCNAME}_IP` | サービスのアドレス。サービス名は大文字 |

最小限の例：

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **`docker compose`ではなく、`renet compose`を使います。** これはマシン上のRediaccエージェントのコマンドで、ネットワークの分離、ホストネットワーキング、サービスごとのアドレス、サービスのラベルが適用されます。
- **`network_mode`を設定しないでください。** ホストネットワーキングが、すべてのサービスに強制されます。
- **`rediacc.service_ip`のように`renet compose`が注入するラベルは、設定しないでください。** 手作業で設定するラベルは、[ルーティングラベル](/ja/docs/networking-labels)に一覧があります。
- **`ports:`のマッピングは無視されます。** HTTPのルートには`rediacc.service_port`を追加し（ないサービスにはルートがありません）、そのほかのポートを転送するには、`rediacc.tcp_ports`または`rediacc.udp_ports`を追加します。
- **サービスを素の`docker run`で起動しないでください。** そのようなコンテナは、マシンの再起動やリポジトリの停止時に、ボリュームの外に書き込んだものすべてとともに削除されます。`up()`が起動するComposeのサービスは、次回の起動時に再び作成されます。
- **再起動ポリシーは安全です。** 自動的に管理され、停止したコンテナーは復旧されます。
- **危険な設定は拒否されます。** `privileged: true`、`pid: host`、`ipc: host`、システムパスへのホストのバインドマウントは、composeでもDocker APIでも失敗します。

すべてのコンテナーの内側では、`SERVICE_IP`が自身のアドレスを、`REDIACC_NETWORK_ID`がリポジトリの環境の識別子を保持します。

## デプロイ

| コマンド | 効果 |
|---------|--------|
| `rdc repo up` | 必要に応じてボリュームをマウントし、`up()`を実行します |
| `rdc repo down` | `down()`を実行します。`--unmount`を付けると、アプリのDockerも停止し、ボリュームをロックします |
| `rdc repo fork` | 独自のGUIDと環境を持つ分離されたコピーを作成します。変更されていないデータを元のリポジトリと共有するため、どんなサイズでも数秒で準備できます |
| `rdc repo promote <fork>` | オリジナルのデータを、フォークのデータに置き換え、IDは維持します。古いデータはバックアップのフォークとして残り、それに対する`promote`で元に戻せます |

デプロイの後、`repo up`と`repo fork --up`は、`rediacc.service_port`のラベルが付いたすべてのサービスのURLのパターンを表示します。ルートは、数秒後に有効になります。開発環境での「Proxy is not running」という警告は、情報です。

テスト済みのフォークの昇格は、安全なアップグレードの方法です。フォークし、フォークをアップグレードして、確認してから、昇格します。

## よくある間違い

| 間違い | 代わりに |
|---------|-----------|
| Rediaccfileでの`docker compose` | `renet compose` |
| `privileged: true` | 不要です。サービスは、[ラベルまたは`cap_add`](/ja/docs/services-privileges#capability-labels)で、個々のケーパビリティを要求します |
| 保存された設定にある生のIP | サービス名。すべてのフォークで正しく解決されます |
| 失敗するコマンドを回避するための`rdc term connect -c` | `rdc feedback report`で、失敗を報告します |
| 従来の削除の後に残ったもの | `rdc machine prune <machine>` |

## 関連ページ

- [ネットワークのルール](/ja/docs/rules-of-rediacc-networking)：アドレス、ルート、ストレージ
- [ライブマイグレーションのルール](/ja/docs/rules-of-rediacc-criu)：チェックポイントとリストア
- [セキュリティのルール](/ja/docs/rules-of-rediacc-security)：暗号化、サンドボックス、ホストのポリシー
- [サービス](/ja/docs/services)
- [移行ガイド](/ja/docs/migration)
