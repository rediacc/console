---
title: "バックアップの検証と修復"
description: "スナップショットがリストアできることを確認し、ディスク鍵を検証し、破損したチャンクを修復し、残ったデータを救出し、失敗のアラートを読み取ります。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: ja
sourceHash: "c85e91efbd4a61a6"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# バックアップの検証と修復

アップロードできたスナップショットが、リストアできるスナップショットとは限りません。各スナップショットには検証状態があり、以下のチェックでその状態が変わります。

| 状態 | 設定するもの | 証明する内容 |
|-------|--------|--------|
| `unverified` | すべての新しいスナップショット | まだ何も証明されていません |
| `verified` | 実行後のスポットチェック、`--deep`、または問題のない`--store`のパス | アンカーまたは保存されたチャンクが、ハッシュと一致しています |
| `proven` | `rdc backup check`または`--restore-test` | ディスク鍵で実際の内容を開けます |
| `failed` | 問題を見つけたすべてのチェック | 信頼してはいけません |

`failed`のスナップショットは、同じデータを読み取るチェックに合格するまで、failedのままです。保持期間でも、各ストリームの最新の`verified`と最新の`proven`のスナップショットは保持され、どちらを削除する操作も拒否されます。

## チェックを実行する

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep`は、マシン上のすべてのセルを再ハッシュします。
- `--store`は、サーバーに保存されたすべてのチャンクを再ハッシュさせ、欠落または破損しているものを名前で示します。対象は、そのリポジトリと、そのフォークおよび他のマシン上のコピーです。これらはチャンクを共有しているためです。
- `--restore-test`は、アンカーのスナップショットを、ストアから一時的な名前でリストアし、比較してから、そのコピーを削除します。移行元に空き容量がない場合は、`--restore-to <machine>`で別の場所で実行します。
- `rdc backup check`は、このリポジトリがあるマシンで取得された最新のスナップショットを使い、その一覧をディスク鍵で開いて、1つのファイルを一時ディレクトリにリストアします。フォークは`name:tag`の形で確認します。`--path <file>`でファイルを選べます。保存された一覧がないスナップショットは、`proven`になりません。

最初の3つは併用できません。スケジュールされたユニットはディスク鍵を持たないため、`check`と`--restore-test`はCLIから実行します。`check`は毎月、`--restore-test`は四半期ごとが妥当な頻度です。

## スケジュールされた検証

`rdc backup schedule`は、実行のたびにランダムなセルのスポットチェックを行い、1回の実行につき1つのリポジトリを完全に検証する日次タイマーを追加します。対象は、すべてのリポジトリを順番に回ります。戦略の`verify`ブロックで調整できます。

## 各マシンでリストアを実証する

一度もラウンドトリップしていないマシンは、バックアップされているとは言えません。

1. `rdc backup snapshot my-app`を実行します。
2. `rdc backup manifests my-app -o json`で確認します。
3. `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`を実行します。
4. コピーを比較し、`rdc repo delete my-app-drill --yes`を実行します。

稼働中のリポジトリには、何も影響しません。この確認に合格するまでは、以前のバックアップの仕組みを動かし続けてください。

## 修復と救出

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair`は、サーバーに破損した各オブジェクトを再読み取りさせ、まだ誤っている場合にだけ削除し、マシンのアンカーからセルを再アップロードします。バックアップが系統を保持している間は拒否され、影響を受けるスナップショットを`failed`にし、アンカーにチャンクがない場合は0以外のコードで終了します。`--dry-run`では何も変更されません。

`--salvage`は、修復できないスナップショットのためのものです。新しい名前でしかリストアせず、不良セルをホールとして書き込み、バイト範囲ごとに一覧表示して、`restored-damaged`とともに0以外のコードで終了します。リポジトリの暗号化ヘッダーにホールがあるとイメージは開けなくなりますが、不良セルから離れた単一のファイルは、`--path`でリストアできます。

## 一覧キー

スナップショットの一覧は、スケジュールのデプロイ時にCLIがインストールする公開鍵で封印されています。`rdc backup toc-key sync my-app --dry-run`で確認でき、`--replace`で別のキーに入れ替えます。一覧のないスナップショットも、全体としてはリストアできます。

## 失敗のアラート

失敗したスナップショットや検証、報告をやめたストリームは、サブスクリプションごとに1通の日次ダイジェストメールとしてアカウントに届きます。これは、ポータルのNotificationsページにあるバックアップヘルスの設定で制御されます。`rdc machine health`は、失敗した検証を表示し、0以外のコードで終了します。目標には独自のアラートが加わります。[クリティカルティアのバックアップ](/ja/docs/backup-restore-critical)を参照してください。

## 関連ページ

- [バックアップとリストア](/ja/docs/backup-restore)
- [バックアップのスナップショット](/ja/docs/backup-restore-snapshots)
