---
title: "エグゼキューターのアクセスとマシンパス"
description: "人とコマンドサービスがマシンに到達する方法と、SSHキーが接続できるアドレスを制限する方法"
category: "Concepts"
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: ja
sourceHash: "2db6e84fc71217bb"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# エグゼキューターのアクセスとマシンパス

人とコマンドサービスは、短期間有効なパスでマシンに到達します。組織は、各SSHキーが接続できるネットワークアドレスを制限できます。実行モデルについては、[プロキシとエグゼキューター](/ja/docs/proxy-and-executor)を参照してください。

## マシンパス

マシンパスは、約8時間有効なSSH証明書で、組織の管理者が保持する認証局によって署名されます。マシンが信頼するのは、個々のキーではなく、認証局です。削除されたメンバーは、パスの期限が切れるとき、または緊急遮断によってただちに、マシンへのアクセスを失います。

## ホストのIDを記録する

コマンドサービスが接続するのは、ホストキーが記録されたマシンだけです。ホストキーが変更されると、管理者が新しいキーを確認するまで、拒否されます。

```bash
rdc machine scan-keys <machine>
```

`--dry-run`は、記録せずにスキャンだけを表示します。Webコンソールにも同じ手順があり、確認のためにフィンガープリントが表示されます。

## 接続元のアドレスを制限する

configの`access`セクションには、SSHキーに許可するIPv4とIPv6の範囲が保持され、config全体、キーごと、またはマシンごとに設定できます。マシンは、そのエグゼキューターが接続してくるアドレスからのキーだけを受け付けます。

1. ホスト型エグゼキューターの範囲で、キーを登録します。

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   2つの範囲は、公開された一覧ではなく、ホスト型エグゼキューターで観測された送信元の範囲であるため、変わる可能性があります。

2. キーをマシンに割り当てます。

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`、`--ipv6`、`--clear-ranges`で、そのマシンの範囲を調整できます。

3. プレビューしてから、アクセスの行をマシンに書き込みます。

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. 有効な行は、`rdc machine access show <machine>`で確認します。

`machine setup`は、アクセスの行を再適用するため、再構築したマシンも制限を取り戻します。

## 拒否されたプッシュ

| エラー | 意味 | 対処 |
|---|---|---|
| `ACCESS_LOCKOUT` | 現在のSSHセッションのアドレスが、使用中のキーの範囲外にあるため、プッシュすると、そのセッションが締め出されます。何も書き込まれません。 | 現在のアドレスを範囲に追加するか、許可されたアドレスからプッシュします |
| `ACCESS_FILE_CHANGED` | その間に、マシン上のファイルが変更されました。何も適用されていません。 | プッシュを再試行します |

## 関連ページ

- [プロキシとエグゼキューター](/ja/docs/proxy-and-executor)
- [セキュリティモデル](/ja/docs/security-model)
- [ウェブコンソール](/ja/docs/web-console)
