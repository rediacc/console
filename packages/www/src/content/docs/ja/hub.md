---
title: "Hub"
description: "各ユーザーに、認証済みで分離されたコンテナー環境を提供します。専用のDockerデーモンを持ち、必要に応じて起動し、アイドル時には削除されますが、ワークスペースは残ります。"
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: ja
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

Hubは、OAuth2サインインの背後で、ユーザーごとのコンテナー環境を提供します。ユーザーは1つのURLを開き、任意のOAuth2プロバイダーで認証して、自分専用のコンテナーに入ります。コンテナーは必要に応じて起動し、各ユーザーには分離されたDockerデーモンが割り当てられ、アイドル状態のコンテナーは削除されますが、そのワークスペースは残ります。

Hubは、リポジトリの`docker-compose.yml`にある1つのサービスのラベルだけで設定します。ホスト上のサービスとして動作し、マシン上で`sudo renet hub install`を使ってインストールします。これは、マシン上のRediaccエージェントのコマンドです。

## 仕組み

1. ユーザーが、`code.example.com`または設定された別のプレフィックスを開きます。
2. セッションCookieがなければ、HubはOAuth2プロバイダーにリダイレクトします。
3. サインイン後、Hubはユーザーのコンテナーを探します。なければ、専用のDockerデーモンを作成して、コンテナーを起動します。
4. リクエストは、そのコンテナーへプロキシされます。
5. アイドルのタイムアウトの後、コンテナーは削除され、メモリを解放するためにユーザーのデーモンが停止します。ワークスペースとホームフォルダーは残ります。次にアクセスすると新しいコンテナーが作成されます。ワークスペースとホームフォルダー内のファイルはそのままあります。実行中だったプログラム、ターミナルのセッション、コンテナー内のそれ以外の場所にインストールしたものは、残っていません。

## Hubをセットアップする

1. リポジトリの`docker-compose.yml`に、Hubサービスを追加します。`rediacc.install_as=systemd`ラベルにより、ホストのサービスとして動作します。ユーザーごとのデーモンには、これが必要です。

   ```yaml
   services:
     hub:
       env_file:
         - ./hub/.env
       command:
         - hub
         - start
         - --docker-socket=${DOCKER_SOCKET}
         - --network-id=${REDIACC_NETWORK_ID}
         - --base-domain=${HUB_DOMAIN}
         - --workspace-dir=${REDIACC_WORKING_DIR}/devbox/workspaces
         - --idle-timeout=30m
       labels:
         - "rediacc.install_as=systemd"
         - "rediacc.hub.route.code=8080"
         - "rediacc.hub.image=ghcr.io/your-org/devcontainer:latest"
         - "rediacc.hub.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
         - "rediacc.hub.docker=per-user"
         - "traefik.http.routers.hub-code.rule=Host(`code.${HUB_DOMAIN}`)"
         - "traefik.http.routers.hub-code.entrypoints=websecure"
         - "traefik.http.routers.hub-code.tls.certresolver=letsencrypt"
         - "traefik.http.services.hub-code.loadbalancer.server.port=7112"
   ```

   各ルートには、Hubのポート（7112）を指す、専用のTraefikルーターが必要です。

2. OAuth2の設定と`HUB_DOMAIN`を、`hub/.env`に記述します（[Hub OAuth](/ja/docs/hub-oauth)を参照）。同じファイルで`HUB_ALLOWED_GROUPS`にも、メンバーがサインインできるグループをカンマ区切りで設定します。これがないと、Hubはすべてのサインインを拒否します。
3. `rdc repo up`でリポジトリを一度起動します。次に、マシン上でホストのサービスをrootとしてインストールします。コマンドはcomposeファイルのあるフォルダーで実行してください。リポジトリの設定をそこから読み取るためです。

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo`だけではシェルの設定が引き継がれないため、`sudo env`で、シェルにすでにある設定を引き継ぎます。Hubの起動に欠かせない設定が足りない場合、コマンドはその設定名を示し、何も書き込みません。そうでなければ、Hubの起動も行います。

## コマンド

| コマンド | 用途 |
|---|---|
| `sudo renet hub install <compose-file>` | `install_as=systemd`のサービス用に、ホストのサービスを作成します |
| `sudo renet hub uninstall <compose-file>` | サービスを削除します。ユーザーのdata-rootは保持されます。 |
| `sudo renet hub gc <workspace-dir>` | 放置されたユーザーごとのdata-rootを削除します（`--max-age`、`--dry-run`） |
| `sudo renet hub status` | すべてのコンテナーのJSONステータス |
| `sudo renet hub stop <username>` | 1人のユーザーのコンテナーを停止します |
| `sudo renet hub signout <username>` | 1人のユーザーを今すぐサインアウトさせます。ユーザー名の代わりに`--all`を指定すると、全員をサインアウトさせます。 |

## 起動フラグ

| フラグ | 既定値 | 意味 |
|---|---|---|
| `--idle-timeout` | `30m` | これより長くアイドル状態のコンテナーを削除します。そのワークスペースとホームフォルダーは残ります。 |
| `--max-containers` | `30` | 同時に動作するコンテナーの最大数 |
| `--checkpoint` | オフ | このバージョンでは効果がありません。アイドル状態のコンテナーは削除され、そのワークスペースは残ります |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | ラベルで指定がないときに使うイメージ |
| `--port` | `7112` | Hubのリッスンポート |

## 関連ページ

- [Hubの設定](/ja/docs/hub-configuration)：テンプレート、制限、フック、モード
- [Hub OAuth](/ja/docs/hub-oauth)：プロバイダーの設定
- [Hubの運用](/ja/docs/hub-operations)：ダッシュボード、監査ログ、整理
- [ネットワーク](/ja/docs/networking)
- [開発環境](/ja/docs/development-environments)
