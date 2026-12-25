---
title: "Rediaccの利用をやめる"
description: "各アプリケーションをデータ、鍵、設定とともに持ち出し、通常のDockerで実行します。"
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: ja
sourceHash: "631e4f2935303e6f"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Rediaccの利用をやめる

この手順では、アプリケーションをRediaccのないLinuxサーバーへ移します。その間も、アプリケーションは元のマシンで動き続けます。手順1と2は有料プランが終わる前に行ってください。対象は既定のローカルストレージ上のDockerリポジトリで、KubernetesリポジトリとCephは対象外です。お客様自身のバケットにあるスナップショットは、開いているRediaccアカウントでしか読み取れないため、先にダウンロードしてください。

- 新しいサーバーには、Composeを含むDockerと`cryptsetup`が必要です。外付けドライブでイメージを持ち込むか、`rsync --sparse`でコピーします。
- ドライブにはイメージの空き容量が必要で、リポジトリの最大サイズに達することがあります。新しいサーバーには、取り出したファイルの空き容量も必要です。
- コマンドはタグ`latest`とconfig`rediacc`を使います。別のタグの場合は、ポインターとファイル名の`latest`を置き換えます。別のconfigの場合は`--config <name>`を追加します。そのファイルは`<name>.json`です。

## 1. configと鍵を保存する

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable`は最新のconfigを取得し、このデバイスに残します。configを[Config Storage](/ja/docs/config-storage)に置いたことがなければ省略します。
2. `~/.config/rediacc/rediacc.json`を安全な場所にコピーします。このファイルには、SSH鍵、各リポジトリのディスク鍵、保存されたシークレットが平文で入っています。
3. 残りの2つのコマンドは、1つのリポジトリのディスク鍵（`credential`フィールド）と、そのシークレットを表示します。どちらもパスワードマネージャーに保管してください。対話型の端末が必要です。
4. マスターパスワードがある場合、ファイル内のシークレットは暗号化されたままで、上のコマンドがパスワードを尋ねます。`rdc config master-password remove`でファイルは平文になります。

## 2. アプリケーションとデータをコピーする

アプリケーションが停止するのは、イメージをコピーしている間だけです。

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

上の最後のコマンド`rdc repo up my-app`でアプリケーションを再び起動します。コピーはドライブ上の`server-1/my-app.latest.<time>.img`で、その後の変更は含まれません。最終的な移行では、最初の2つのコマンドをもう一度実行し、アプリケーションは停止したままにします。実行のたびに別のファイルが作られます。`--update`を付けると差分だけが送られ、新しいコピーが古いコピーに置き換わります。

以前の状態が必要な場合は、ホスト型バックアップもダウンロードします。IDは、それぞれのリポジトリとマシンとともに`rdc backup manifests -o json`で確認できます。

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

スナップショットごとに別のファイル`my-app.latest.<snapshot>.img`が作られるため、1つのフォルダーにすべて保存できます。トークンとオプションは[バックアップのダウンロード](/ja/docs/backup-download)にあります。

## 3. Rediaccなしでコピーを開く

イメージは、標準的な暗号化Linuxディスクです。`cryptsetup`のある任意のLinuxサーバーで最新のファイルを開き、手順1のディスク鍵を入力します。

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a`は、データベースに必要なファイルの所有者を保ちます。`--store`で取得したイメージは、マシンのフォルダーなしで、`--to`に指定したフォルダーに直接置かれます。

## 4. 通常のDockerで起動する

先にcomposeファイルを変更します。

1. 外部から接続するサービスに`ports:`を追加します。これまではRediaccのプロキシが担っていました。
2. Rediaccが設定する変数（`SERVICE_IP`、`DB_IP`などの`<SERVICE>_IP`、`REDIACC_*`）を置き換えます。接続にはサービス名、待ち受けには`0.0.0.0`を使います。
3. 変数`REDIACC_SECRET_<KEY>`と、`secrets:`でRediaccが提供する各ファイルのパスを、アプリケーション自身の`.env`またはシークレットファイルに置き換えます。
4. 名前付きボリュームを移します。データは`.rediacc/docker/data/volumes/<volume>/_data`にあります。
5. Rediaccfileの`up()`がコンテナの起動前に行う処理を、手動で実行します。

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

起動前に`docker compose config`の出力を確認します。設定されていない変数ごとに警告が表示されます。Composeはそれでも起動し、忘れたシークレットにも空の値を使います。

コンテナ間のサービス名はそのまま使えます。その後、HTTPS用に任意のリバースプロキシを用意し、ドメインを新しいサーバーに向けます。

## プラン終了後に起きること

| 対象 | 終了後 |
|---|---|
| 稼働中のアプリケーション | 動き続け、再起動もできます。[各操作に必要なもの](/ja/docs/subscription-licensing-operations)を参照 |
| ライセンスの更新 | マシンの台数にかかわらず続きます |
| ホスト型バックアップ | 新しいバックアップは作成されません。復元とダウンロードは30日間可能で、その後削除されます。リマインダーがメールで届きます |
| お客様自身のバケットのバックアップ | ファイルはバケットに残りますが、読み取れるのは開いているRediaccアカウントだけです。手順2のように`--from <store-id>`を付けてダウンロードします |
| 閉鎖したアカウント | 所有者は30日間復元できます。その後、アカウントとデータはConfig Storageも含めて削除されます |
