---
title: "権限とケーパビリティ"
description: "Rediaccfileの関数にできること、運用担当者がさらに許可する方法、コンテナーが要求できるケーパビリティのラベル。"
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: ja
sourceHash: "cdaecf96720e54a1"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# 権限とケーパビリティ

`up()`と`down()`は、rootではなく、共通のユーザー（`rediacc`）として、読み書きできる場所を制限するサンドボックス内で実行されます。環境は、その関数のために構築されます。[サービス](/ja/docs/services)に挙げた変数、リポジトリの`REDIACC_SECRET_*`の値、最小限の`PATH`です。`sudo`は、どの場合でも利用できません。カーネルにサンドボックスがないマシンでは、`up()`と`down()`を制限なしで実行する代わりに、拒否します。

## 失敗する場合と、その対処法

行が既定より多くを必要とすると、サンドボックスのエラーで失敗します。ジャーナルとCLIは、対応するRediaccfileの行を、グラントのコマンドとともに表示します。

| Rediaccfileの動作 | 表示されるもの | 対処 |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | `sudo`をやめます。その手順は、rootが不要か、グラントが必要です |
| コンテナーが所有するディレクトリへの`chown`または`rm -rf` | `Operation not permitted` | その手順を、rootとして、1回限りのコンテナーで実行します：`renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| マウント内の`.env`などのファイルを書き込む | 動作します。ファイルは共通のユーザーに属します | なし |
| 保護されたシステムパスやブロックデバイスを読み取る | `Permission denied` | 運用担当者に、パスのグラントを依頼します |
| ファイルのシークレットを直接読み取る | `Permission denied` | composeの`secrets:`か、envモードのシークレットを使います |
| デバイスのグラントなしの`nvidia-smi` | デバイスがありません | デバイスを付与します。[GPU](/ja/docs/gpu)を参照してください |
| `sysctl -w` | `Permission denied` | 管理者として、マシンで一度設定します |

## より多くのアクセスを付与する

アクセスを付与できるのは運用担当者だけで、リポジトリの外から行います。

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path`は、1つのパスを追加します。`:rw`を指定しない限り、読み取り専用です。マシンは、別のリポジトリ、データストア、Rediacc自身の設定に到達するパスを拒否します。
- `--root`は、権限の降格なしで、関数をrootとして実行します。コールドバックアップは、そのようなリポジトリを拒否します。
- エージェントは、エージェントの起動前に運用担当者が`REDIACC_ALLOW_GRAND_REPO`を設定していない限り、`--root`を付与できません。
- フォークは、グラントなしで始まります。

## Rediaccfileが必要とするものを宣言する

コメント行で、要件を宣言します。これは要求にすぎず、何も付与しません。

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()`は、宣言をグラントと照らし合わせます。不足がある場合、`up()`は、どの行も実行される前に拒否され、メッセージに正確なグラントのコマンドが表示されます。`down()`は、これを確認しないため、編集されたコメントが、運用担当者の`repo down`を妨げることはありません。`machine converge`は、そのようなリポジトリを`needs_lifecycle_grant`としてスキップします。

## ケーパビリティのラベル

コンテナーは、最小限のLinuxケーパビリティで起動します。サービスは、composeのラベルで、さらに要求します。

| ラベル | 付与するもの | 用途 |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`、`SYS_PTRACE`、`NET_ADMIN` | CRIUのチェックポイントとリストア。`--checkpoint`はこのバージョンでは受け付けられません。[ライブマイグレーションのルール](/ja/docs/rules-of-rediacc-criu)を参照してください |
| `rediacc.wireguard=true` | `NET_ADMIN`と`/dev/net/tun` | コンテナー内のWireGuardクライアント |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

すべてのサービスはホストネットワーキングを使うため、WireGuardのトンネルは、ホストのルーティングを変更しないよう、コンテナー内のネットワーク名前空間に閉じ込めてください。`privileged: true`、`pid: host`、`ipc: host`などのオプションは、ラベルにかかわらず拒否され、リポジトリのDockerデーモンは、`403`で応答します。

## 関連ページ

- [サービス](/ja/docs/services)
- [GPU](/ja/docs/gpu)
- [AIエージェントの安全性](/ja/docs/ai-agents-safety)
