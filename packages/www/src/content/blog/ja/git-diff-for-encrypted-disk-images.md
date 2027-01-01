---
title: "稼働中のアプリでAIエージェントやチームメイトが変更した内容を、受け入れる前に確認する"
description: "rdc repo diff はフォークが変更したすべてのファイルを git status の形式で一覧表示します。稼働中のアプリへの変更を、本番環境に届く前にレビューできます。"
author: Rediacc
publishedDate: 2026-05-28T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - ai-agents
  - code-review
  - disaster-recovery
  - cli
featured: false
language: ja
audience: "AIエージェントやチームメイトに本番環境のコピーを変更させ、反映前にその結果をレビューする必要があるチーム"
readerProblem: "エージェントや同僚が稼働中のアプリのコピーで作業したあと、どのファイル、設定、データが変わったのかを正確に言える人がいません。"
benefit: "フォークが変更したすべてを、git形式のファイル一覧で。コストはアプリのサイズではなく、変更の大きさに比例します。"
proofSource:
  - packages/www/src/content/docs/en/repo-diff.md
  - packages/www/src/content/docs/en/ai-agents-json-output.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
sourceHash: "fc0fb91df64386a7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **要点。** AIエージェントや同僚に本番環境のコピーで作業させるチームは、最後に必ず同じ問いに直面します。正確には何が変わったのか、という問いです。`rdc repo diff` は、gitユーザーが見慣れたファイル一覧(A、M、D、R)でこれに答えます。コストは変更に比例するので、同じ編集なら1 GBのアプリでも100 GBのアプリでもかかる時間は同じです。

## 問題

稼働中のアプリのフォークは、リスクのある変更を試すための安全な場所です。AIエージェントが修正を試し、チームメイトがアップグレードをテストし、確認のためにリストアを展開します。難しいのはその後です。何かを本番環境に戻す前に、その作業が何に触れたのかを誰かが把握しなければなりません。

diffがなければ、選択肢はどれも心もとないものです。両方のコピーをマウントしてすべてのファイルを手作業で比較する方法は、アプリが大きくなるほど時間がかかります。エージェント自身の要約を信じる方法は、主張であって証拠ではありません。レビューを省いて昇格させる方法は、「ちょっとした修正」に誰も見ていない設定変更が紛れ込んで出荷される典型的なパターンです。

## 何が変わるのか

- **稼働中のインフラにレビューの段階を。** フォークがブランチで、diffがレビューです。変更内容は、受け入れる前に見える状態になります。
- **見慣れた出力。** 追加、変更、削除、名前変更されたファイルを `git status --short` の形式で表示し、必要に応じてファイルごとのサイズやテキストのdiffも出力します。
- **コストは変更に比例。** このコマンドは2つのコピーが共有していない部分を比較するので、大きなアプリでも小さな変更なら高速なままです。
- **どこで実行しても安全。** diffは読み取り専用で、両方のコピーを持つマシン上で実行されます。

すべてのオプションは[repo diffリファレンス](/ja/docs/repo-diff)にあります。

## 実際の操作

エージェントが `orders` アプリをフォークし、フォーク内で修正を適用して停止しました。レビューはコマンド1つで始まります。

```bash
rdc repo diff orders:fix-checkout
```

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

エージェント自身には、同じ結果をJSONで渡せます。承認を求める前に、自分の変更内容を報告できるようにするためです。

```bash
rdc repo diff orders:fix-checkout -o json
```

ほかの表示方法も、同じレビューに役立ちます。

```bash
rdc repo diff orders:fix-checkout --stat             # bytes and blocks changed per file
rdc repo diff orders:fix-checkout --name-only        # bare path list
rdc repo diff orders:fix-checkout --content hello.txt  # unified diff of one text file
rdc repo diff orders:fix-checkout --base orders:latest # compare with any related copy
```

### エージェントのレビュー

昇格させる前にdiffを見せるエージェントなら、チームは本番環境の近くで作業させることができます。影響範囲は主張されるものではなく、確認できるものになります。レビュー担当者は一覧を読み、重要なテキストのdiffを開き、フォークを承認するか削除します。

### 復旧のリハーサル

同じコマンドで、本番環境に触れずにリストアを確認できます。バックアップを別のコピーにリストアし、稼働中のアプリとのdiffを取ります。一覧を見れば、リストアで期待どおりのファイル一式が戻ったか、バックアップ以降に何がずれたかがわかります。バックアップがそもそもリストアできるかを定期的に確認するには、`rdc backup verify orders --restore-test` が往復の処理を行い、コピーを削除します([バックアップの検証](/ja/docs/backup-restore-verify))。

## 証拠

- **時間を決めるのはサイズではありません。** コストは変更されたブロックの数に比例するので、同じ編集なら1 GBのリポジトリでも100 GBのリポジトリでもかかる時間は同じです([repo diffリファレンス](/ja/docs/repo-diff))。
- **1 GBのリポジトリ内の1ファイル。** 上の出力は、1ファイルだけを編集した1 GBのテスト用リポジトリ(ここでは `orders` と改名)での実際の実行結果です。diffはまさにそのファイルを報告しました。
- **デフォルトで正確。** 変更ありと判定された各ファイルは、両側の内容を比較して確認されます。まれな誤検知よりも速度が重要な場合は、`--fast` でこの確認を省略できます。

## 限界

- **関連するコピー同士のみ。** フォークとその親のように、両側が共通の祖先を持っている必要があります。無関係な2つのリポジトリは比較できません。無関係な履歴の間の `git diff` にほとんど意味がないのと同じです。
- **diffはテキストのみ。** `--content` はテキストファイルについてunified diffを表示します。バイナリファイルの場合は `Binary files differ` と報告されます。
- **名前変更はファイルの同一性に従います。** 削除されてから新しい名前で作り直されたファイルは、名前変更ではなく、1件の削除と1件の追加として表示されます。
- **書き換えが多いと遅くなります。** ランダムな書き込みが大量に行われたファイルシステムは、変更されたバイト数が少なくても、スキャンに時間がかかります(ミリ秒ではなく秒単位)。それでも、アプリのサイズには依存しません。

## 次のステップ

[repo diffリファレンス](/ja/docs/repo-diff)に沿って、アプリをフォークし、ファイルを1つ変更して、diffを実行してみてください。
