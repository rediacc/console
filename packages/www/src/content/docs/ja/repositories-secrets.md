---
title: "リポジトリのシークレット"
description: "リポジトリのイメージに書き込まずに、デプロイ時の認証情報をコンテナーに注入し、フォークに引き継がれないようにします。"
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: ja
sourceHash: "e76a68871a2026e5"
sourceCommit: "763ba7e1c8a4eadada2d986cd1965b48af26d62d"
---

# リポジトリのシークレット

リポジトリごとのシークレットは、暗号化されたリポジトリのイメージに書き込まれることなく、コンテナーに渡される、デプロイ時の認証情報です。リポジトリのデータとは別に保存されるため、フォークが引き継ぐことはありません。フォークは、空のシークレットマップで始まり、外部サービスに対して、本番の主体として振る舞うことができません。

シークレットは書き込み専用です。`get`が返すのは、人にもエージェントにも、SHA-256のダイジェストであり、値は返しません。忘れた値は、パスワードマネージャーで調べて、ローテーションします。

設定、デプロイ、確認、ローテーションの手順を順に確認するには、[シークレット管理のチュートリアル](/ja/docs/tutorial-managing-secrets)を参照してください。

## シークレットを管理する

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. 新しいキーは、`--current ""`で**設定**します。
2. 既存のキーを**削除**するには、`--current -`を指定し、現在の値を知っている証明として標準入力から渡します。キーを**上書き**するには、まず削除してから、新しい値を設定します。
3. 以前の値を知らずに**ローテーション**するには、代わりに`--rotate-secret`を渡します。ローテーションとして監査されます。`--current`と`--rotate-secret`は、同時に指定できません。

`-`は値を標準入力から読み取るため、値がシェルの履歴やプロセス一覧に残りません。1回の呼び出しで読み取る値は1つなので、上書きには2つのコマンドが必要です。シークレットをコマンドラインに書くことは決してありません。上の`DB_HOST`はアドレスであり、シークレットではないため、値をそこに書いてもかまいません。

## 受け渡しのモード

| モード | 受け渡し方法 | 用途 |
|---|---|---|
| `env` | `REDIACC_SECRET_<KEY>`としてエクスポートされ、composeでは`${REDIACC_SECRET_<KEY>}`として参照されます | アプリケーションがすでに環境から読み取っている接続文字列 |
| `file` | ホスト上のメモリ上のファイルに書き込まれ、composeの`secrets:`でマウントされて、`/run/secrets/<name>`で読み取られます | 機密性の高いすべてのもの。値は、`docker inspect`にもプロセスの環境にも現れません |

両方を使うcomposeファイル：

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

小文字の名前（`stripe_live_key`）は、コンテナー内のファイル名です。ホストのパスの末尾の大文字の部分は、`secret set`に渡した`--key`と一致します。`renet compose`が、`${REDIACC_NETWORK_ID}`を埋めます。

## 分離のルール

- 別のリポジトリのシークレットディレクトリを指す、composeの`secrets:`、`configs:`、`env_file:`のパスは拒否され、`--unsafe`でも上書きできません。
- Rediaccfileのサンドボックスが読み取れるのは、自分のリポジトリのシークレットだけです。
- `rdc repo fork`は、シークレットをコピーしません。フォークに独自のシークレットを与えるには、フォークで`rdc repo secret set`を実行します。

## エージェント

`repo secret list`と`repo secret get`は、AIエージェントがMCPツールとして使え、返すのは名前とダイジェストだけです。`set`と`unset`は、CLIにとどまり、エージェントは、人と同じ`--current`のゲートに直面します。ゲートが拒否すると、JSONのエラーの`errors[].next.options[].run`にコマンドが含まれ、エージェントはそれをそのままユーザーに伝えます。[AIエージェントの安全性](/ja/docs/ai-agents-safety)を参照してください。

## 関連ページ

- [リポジトリ](/ja/docs/repositories)
- [サービス](/ja/docs/services)
- [コマンドのチートシート](/ja/docs/rdc-cheat-sheet#per-repo-secrets)
