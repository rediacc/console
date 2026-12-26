---
title: "設定ファイルの構造"
description: "CLIの設定ファイルの各セクションの内容と、安全に編集する方法"
category: "Concepts"
tags:
  - cli
subcategory: architecture
order: 0.2
language: ja
sourceHash: "498de775a1d24bed"
sourceCommit: "763ba7e1c8a4eadada2d986cd1965b48af26d62d"
---

# 設定ファイルの構造

各configは、`~/.config/rediacc/`にある1つのJSONファイルです。既定は`rediacc.json`で、名前付きのconfigはその名前をファイル名にします（`production.json`）。フィールドは用途ごとにまとめられており、トップレベルの`schemaVersion`（現在は`3`）により、CLIは理解できないファイルを拒否できます。

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## セクション

| セクション | 内容 |
|---|---|
| `id`, `version` | 固定のUUIDと、変更のたびに増えるカウンター。configストア上の同時編集を検出するために使います |
| `defaults` | `machine`、`language`、`universalUser`などの、機密性のない既定値 |
| `credentials` | SSHキーペアとknown hosts、DNS APIトークン |
| `resources.machines` | マシンごとのSSH接続情報 |
| `resources.repositories` | 各リポジトリのGUIDとディスク鍵 |
| `resources.backupStrategies` | スケジュール、モード、保持期間、バックアップ先 |
| `infra` | 証明書とDNSの設定 |
| `encryption.mode` | `plaintext`（既定）または`master-password` |
| `remote` | configが[暗号化されたconfigストア](/ja/docs/config-storage)と同期している場合にだけ存在します |

`master-password`では、各シークレットが個別に暗号化され、コマンドがシークレットを読み取るときにだけパスワードの入力を求められます。そのため、`rdc machine list`で入力を求められることはありません。

## 安全に編集する

テキストエディターよりも、CLIを使うことをお勧めします。

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set`は、1つの値を変更します。機密フィールドには`--current`が必要で、古い値を知っていることの証明になります。
- シークレットをコマンドラインに書くことは決してありません。`-`は値を標準入力から読み取るため、値がシェルの履歴やプロセス一覧に残りません。1回の呼び出しで読み取る値は1つです。そのため、まず`config field unset`で古い値を削除し、その後は`--current null`で値がないことを示します。ポート番号のようにシークレットではない値は、コマンドラインに書いたままでかまいません。
- `config edit`は、人向けに、マスキングされたエディターを開きます。`--dump`は、読み取り専用のコピーを出力します。スクリプトやエージェントでも安全に使えます。
- `config audit`は、すべての変更、拒否、公開を一覧表示します。

このファイルにはSSHキー、ディスク鍵、トークンが含まれるため、`0600`のパーミッションで書き込まれます。共有したり、コミットしたりしないでください。機密フィールドは[既定でマスキング](/ja/docs/ai-agents-safety)され、対話型ターミナルで`--reveal`を付けたときだけ平文で表示されます。

## 同期されたconfig

同期されたconfigが送信するのは暗号化された内容だけです。サーバーは、古い値を証明せずに機密の値を変更しようとする書き込みや、保護されたフィールドを削除する書き込みを拒否します。[Config Storageのセキュリティ](/ja/docs/config-storage-security)と[セキュリティモデル](/ja/docs/security-model)を参照してください。

## 関連ページ

- [アーキテクチャ](/ja/docs/architecture)
- [Config Storage](/ja/docs/config-storage)
- [登録と同期](/ja/docs/config-storage-sync)
