---
title: "Hub"
description: "各ユーザーに、認証済みで分離されたコンテナー環境を提供します。専用のDockerデーモンを持ち、必要に応じて起動し、アイドル時にはチェックポイントされます。"
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: ja
sourceHash: "e6b810a3d351c5ba"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Hub

Hubは、OAuth2サインインの背後で、ユーザーごとのコンテナー環境を提供します。ユーザーは1つのURLを開き、任意のOAuth2プロバイダーで認証して、自分専用のコンテナーに入ります。コンテナーは必要に応じて起動し、各ユーザーには分離されたDockerデーモンが割り当てられ、アイドル状態のセッションはCRIUでチェックポイントされるため、数秒で再開できます。

Hubは、リポジトリの`docker-compose.yml`にある1つのサービスのラベルだけで設定します。ホスト上のサービスとして動作し、マシン上で`sudo renet hub install`を使ってインストールします。

## 仕組み

1. ユーザーが、`code.example.com`または設定された別のプレフィックスを開きます。
2. セッションCookieがなければ、HubはOAuth2プロバイダーにリダイレクトします。
3. サインイン後、Hubはユーザーのコンテナーを探します。なければ、専用のDockerデーモンを作成して、コンテナーを起動します。
4. リクエストは、そのコンテナーへプロキシされます。
5. アイドルのタイムアウトの後、コンテナーはチェックポイントされ、メモリを解放するためにユーザーのデーモンが停止します。次回のサインインで、両方が復元されます。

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
         - --checkpoint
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

2. OAuth2の設定を、`hub/.env`に記述します（[Hub OAuth](/ja/docs/hub-oauth)を参照）。
3. ホストのユニットを、rootとして一度だけインストールします。

   ```bash
   sudo renet hub install /path/to/docker-compose.yml
   systemctl daemon-reload && systemctl enable --now rediacc-hub
   ```

## コマンド

| コマンド | 用途 |
|---|---|
| `sudo renet hub install <compose-file>` | `install_as=systemd`のサービス用に、ホストのサービスを作成します |
| `sudo renet hub uninstall <compose-file>` | サービスを削除します。ユーザーのdata-rootは保持されます。 |
| `sudo renet hub gc <workspace-dir>` | 放置されたユーザーごとのdata-rootを削除します（`--max-age`、`--dry-run`） |
| `renet hub status` | すべてのコンテナーのJSONステータス |
| `renet hub stop <username>` | 1人のユーザーのコンテナーを停止します |

## 起動フラグ

| フラグ | 既定値 | 意味 |
|---|---|---|
| `--idle-timeout` | `30m` | これより長くアイドル状態のコンテナーを、チェックポイントまたは停止します |
| `--max-containers` | `30` | 同時に動作するコンテナーの最大数 |
| `--checkpoint` | オフ | アイドル状態のコンテナーを、CRIUでチェックポイントします |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | ラベルで指定がないときに使うイメージ |
| `--port` | `7112` | Hubのリッスンポート |

## 関連ページ

- [Hubの設定](/ja/docs/hub-configuration)：テンプレート、制限、フック、モード
- [Hub OAuth](/ja/docs/hub-oauth)：プロバイダーの設定
- [Hubの運用](/ja/docs/hub-operations)：ダッシュボード、監査ログ、整理
- [ネットワーク](/ja/docs/networking)
- [開発環境](/ja/docs/development-environments)
