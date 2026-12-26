---
title: "数秒で立ち上がる開発環境"
description: "本番のリポジトリをフォークして、同じデータとサービスを持つ、分離された使い捨ての開発環境を数秒で作ります。"
category: "Use Cases"
tags:
  - forking
  - containers
subcategory: development
order: 10
language: ja
sourceHash: "18f994c9e44e7db7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 数秒で立ち上がる開発環境

ステージング環境は、手作業による変更、バージョンの不一致、古いデータによって、本番から乖離していきます。[フォーク](/ja/docs/repositories)なら、それを避けられます。フォークは、変更されていないデータを元のリポジトリと共有するコピーなので、環境は実際のデータと実際のサービス定義から数秒で始まり、差分が生じるまでは、追加のディスクをほとんど使いません。

> このページは、顧客事例ではなく、ユースケースを説明したものです。

## フォークが開発者にもたらすもの

- **本番との同一性。** フォークには、フォークした時点の、親のファイル、データベース、composeの定義が含まれます。
- **速度。** フォークにかかる時間は、1 GBのリポジトリでも100 GBのリポジトリでもほぼ同じです。`--up`を付けると、同じ手順でマウントとサービスの起動まで行います。
- **分離。** フォークは、独自のDockerデーモンと、独自のプライベートアドレスを持ちます。フォークでの作業が、親に影響することはありません。
- **低コスト。** 共有されるブロックは1回だけ保存されるため、変更分だけが容量を使います。
- **安全な認証情報。** [リポジトリのシークレット](/ja/docs/repositories-secrets)はフォークにコピーされないため、開発用のコピーが、外部サービスに対して本番の主体として振る舞うことはありません。

リポジトリ内のファイルに書き込まれた認証情報は、データと一緒にコピーされます。[Rediaccが分離しないもの](/ja/docs/ai-agents-safety#what-rediacc-does-not-isolate)を参照してください。

## 環境を作成して破棄する

1. リポジトリをフォークして、起動します。

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. 出力に表示されるプロキシのルートを確認するか、`rdc machine status server-1 --containers`を実行します。フォークのルートは、親のサブドメインの下に置かれます。たとえば、`api-fork-feature-x.my-app.server-1.example.com`です。
3. フォークで作業します。`rdc repo diff my-app:feature-x`で、変更されたファイルを確認できます。
4. 作業が終わったら削除します。

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

`rdc`はコマンドラインツールなので、同じコマンドをスクリプトやCIジョブから実行できます。次の手順でサービスの準備完了を待つ必要がない場合は、`--up`に`--no-wait`を追加します。

## 残す価値のある状態を保つ

役に立つことがわかったフォークは、名前付きのコミットとして固定し、後でチェックアウトし直せます。[Git風のブランチ](/ja/docs/repo-branching)を参照してください。

## 関連ページ

- [リポジトリ](/ja/docs/repositories)
- [Git風のブランチ](/ja/docs/repo-branching)
- [rdc repo diff](/ja/docs/repo-diff)
- [タイムトラベルリカバリー](/ja/docs/time-travel-recovery)
- [リスクのないアップグレード](/ja/docs/risk-free-upgrades)
