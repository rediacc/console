---
title: "バックアップの保持期間とストレージ"
description: "スナップショットの履歴をどれだけ保持するかを宣言し、破壊的なリクエストを遅延させ、使用中と待機中のストレージを確認します。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: ja
sourceHash: "d9a509cf877e79ad"
sourceCommit: "0eb7a1dfb98a45a151eee6938f761aa536c07264"
---

# バックアップの保持期間とストレージ

保持期間は、チャンクストアに対してサーバーが適用します。クライアント側でのプルーニングは不要です。ポリシーはリポジトリの系統に属し、リポジトリとそのフォークは1つの履歴を共有します。そのため、名前に設定したポリシーは、ファミリー全体に適用されます。各バックアップストリーム（1台のマシン上の1つのリポジトリ）も個別に保護されます。保持期間によって、ストリームの最新のスナップショットや現在のアンカーが削除されることはなく、履歴をプルーニングするフォークが、別のストリームの下限を消費することもありません。

ポリシーを宣言しなければ、サーバーまたはプランの既定値が適用されます。

## ポリシーを宣言する

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. `rdc backup retention my-app`で、適用中のポリシーとその出どころを確認します。
2. `preview`を実行すると、次回のスイープで削除されるものと、解放される容量がわかります。何も削除されません。
3. 少なくとも1つのルールを付けて`set`を実行します。`set`はすべてのルールを置き換えるため、毎回ポリシー全体を渡す必要があります。ルールのない`set`は拒否されます。
4. `clear`を実行すると、既定に戻ります。何も保持しない、またはすべて保持するという意味にはなりません。

| ルール | 保持するもの |
|------|-------|
| `--keep-last <n>` | 直近のスナップショット |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | 指定した数の期間ごとの、最新のスナップショット |
| `--keep-within <duration>` | ストリームの最新のスナップショットから、`24h`などの期間内にあるすべてのスナップショット |
| `--stream <id>` | ポリシーを1つのストリームに適用します |

戦略に、対象リポジトリのポリシーを持たせることもできます。`rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`で設定し、`--retention none`で削除します。チェックに合格したスナップショットも保護されます。[検証と修復](/ja/docs/backup-restore-verify)を参照してください。

単一のスナップショットは`rdc backup snapshots delete my-app <snapshot-id>`で削除でき、そのスナップショットだけが使っていたデータは、次回のガベージコレクションで解放されます。フォークのスナップショットは、そのアプリの名前を指定して削除しようとすると拒否されるため、`my-app:test`の形でフォークを指定します。スナップショットのリポジトリがconfigにもうない場合は、人がターミナルで、そのIDを入力して削除します。アプリのフォークだけが残っている場合の`rdc backup purge --lineage <id>`も同様です。

## 破壊の遅延

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

`D`日（0〜30）の猶予を設定すると、スナップショットの削除、リポジトリの消去（`rdc backup purge`）、保持量を減らす保持ポリシーの変更は、すべて`D`日間待機します。その間は、`undelete`または`purge --cancel`で取り消せます。削除されたスナップショットは、待機中もリストアに使え、所有者と管理者にはただちに通知されます。保持量を増やす変更は、即座に適用されます。バイトが実際に削除されるのは、リクエストから`D + 7`日後です。

制限：猶予を強制するのはオブジェクトストアではなくアカウントサーバーであり、WORMストレージではありません。猶予が過ぎるのを待つ所有者や管理者に対する保護にはならず、バックアップ先が1つだけの場合のストレージそのものの喪失にも対応できません。

## 使用中と待機中のストレージ

`rdc backup usage`は、2つの値を報告します。使用中（Live）は、保持されているスナップショットがリストアに使える分で、プランのクォータに計上されるのはこれだけです。待機中（Waiting）は、保持されているどのスナップショットからも参照されなくなったストレージで、削除前に7日間の猶予があり、課金されません。

待機中のストレージの上限は、プランのクォータの2倍です。上限を超えると、60分以内にコミットしたストリームは、解消されるまで新しいアップロードを拒否され、その実行は目標未達として扱われます。1時間ごと、またはそれより遅い間隔で実行されるストリームが拒否されることはありません。`rdc backup reconcile --check`は、保存バイト数の台帳をストアと比較し、差があれば終了コード1で終了します。

## 関連ページ

- [バックアップとリストア](/ja/docs/backup-restore)
- [プルーニング](/ja/docs/pruning)
- [バックアップ先](/ja/docs/backup-destinations)
