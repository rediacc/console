---
title: "Git風のブランチ"
description: "フォークをgitのコミットとして扱います。フォークを不変のコミットに固定し、ブランチに名前を付け、コミットを書き込み可能なフォークにチェックアウトし、履歴をたどります。"
category: "Reference"
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: ja
sourceHash: "bc3cbc366cf18cbc"
sourceCommit: "00f0d9ca6834ec1c2f44ded20bc1e8c7b8ca887a"
---

# Git風のブランチ

Rediaccは、瞬時に作成されるフォークを、git風の履歴に変えます。**コミット**は、固定された、バイト単位で変化しないフォークで、マウントできません。**ブランチ**は、コミットを指す名前です。`rdc repo checkout`は、コミットを書き込み可能なフォークに戻し、`rdc repo merge`は、2つの履歴の流れを統合します。

コミットはマシンが保持します。ブランチ名、`HEAD`、リフログは、ローカルのCLIのconfigが保持します。これは、gitがオブジェクトと参照を分けているのと同じ分担です。

## 使いどころ

- 本番のフォークでAIエージェントが実行した結果など、残す価値のあるフォークを固定して、名前を付けます。
- リスクのある移行の前にコミットして、変更されないロールバックのポイントを得ます。
- 任意の2つのコミットを、[`rdc repo diff`](/ja/docs/repo-diff)で比較します。
- レビュー済みの作業の流れを、[`rdc repo merge`](/ja/docs/repo-branching-merge)で戻します。

使い捨てのコピーには、通常の`rdc repo fork`で十分です。コミットが役立つのは、状態に名前を付けたり、配布したりする価値があるときです。

## コミット

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

フォークは、マウントされている必要があります。コミットには、メッセージ、作成者、時刻、親が記録され、作業用フォークは変わらずに続きます。不変のリポジトリへのコミットは拒否されます。先に、書き込み可能なフォークにチェックアウトしてください。

## ブランチ

```bash
rdc repo branch my-app:work --branch staging
```

これは、ローカルのconfigに名前を記録するだけです。フォークには、少なくとも1つのコミットが必要です。

## チェックアウト

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

最初の形式は、コミットを完全なGUIDでチェックアウトします。このGUIDは`rdc repo commit`が表示します。短縮したGUIDは見つかりません。`--from`を付けると、最初の引数は、その作業用フォークのブランチ名になります。チェックアウトは、リポジトリのサイズにかかわらず、ほぼ瞬時に完了します。

## 履歴をたどる

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log`は、コミット時に記録された親のチェーンを、何もマウントせずに、新しい順に読み取ります。JSONの結果には、`success`、`start`、`entries`の配列があります。各エントリには、`guid`、`parent`、`immutable`があり、設定されている場合は、`message`、`author`、`committed_at`もあります。

## 不変のフォーク

`rdc repo fork --immutable`は、別のコミットなしで、固定されたフォークを1手順で作成します。[差分転送](/ja/docs/repo-branching-delta)のために、2台のマシンで同一である必要があるベースとして役立ちます。

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## 制限

- ブランチ名、`HEAD`、リフログは、マシンではなく、ローカルのconfigにあります。コミットをプッシュすると、コミットは送られますが、ブランチ名は送られません。
- コミットはマウントできません。実行や編集をするには、チェックアウトします。
- 履歴は、1本の親のチェーンです。`log`は、問い合わせたマシンでメタデータが欠けているコミットで止まります。

## 関連ページ

- [マージと整理](/ja/docs/repo-branching-merge)
- [差分のプッシュとプル](/ja/docs/repo-branching-delta)
- [rdc repo diff](/ja/docs/repo-diff)
- [リポジトリ](/ja/docs/repositories)
- [ブランチのチュートリアル](/ja/docs/tutorial-branching)
