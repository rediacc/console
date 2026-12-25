---
title: "スケジュールされたバックアップ"
description: "名前付きのバックアップ戦略を定義し、マシンに紐づけ、マシン上のスケジュールとしてデプロイして、バックアップを実行、確認、キャンセルします。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: ja
sourceHash: "9abc81b10c621981"
sourceCommit: "b6bcdfd60d408f1e1fdb52e1d606f054f5ae3bb3"
---

# スケジュールされたバックアップ

戦略は、名前付きのスケジュールで、バックアップモード、任意の帯域幅制限、リポジトリのフィルター、保持ポリシーを持ちます。戦略はマシンに紐づけられ、デプロイすると、紐づいたものがマシン上のスケジュールされたタイマーになります。

よくある構成は、すべてのリポジトリに対する1時間ごとのホット戦略と、[アプリケーション整合のスナップショット](/ja/docs/backup-restore-cold)が必要なリポジトリに対する毎週のコールド戦略の組み合わせです。共有されるセルは1回だけ保存されます。

## 戦略を定義する

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include shop,mail --enable
```

| オプション | 効果 |
|--------|--------|
| `--destination <name>` | バックアップ先のラベル。ストアを選ぶには`--target <storeId>`を追加します。[バックアップ先](/ja/docs/backup-destinations)を参照してください |
| `--cron <expression>` | `"0 2 * * *"`などのスケジュール |
| `--mode <hot\|cold>` | バックアップモード |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | アップロード、ディスク読み取り、CPUの上限。`none`で後ろの2つを解除します |
| `--include <repos>`, `--exclude <repos>` | カンマ区切りのフィルター。一方を設定するともう一方は解除され、`none`でフィルターを解除します |
| `--retention <spec>` | たとえば`last=7,daily=7,weekly=4,monthly=6`。`none`で削除します |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | [クリティカルティアのバックアップ](/ja/docs/backup-restore-critical)を参照してください |
| `--enable`, `--disable` | 戦略をオンまたはオフにします |

`--include`を指定しない戦略は、データストア上のすべてのリポジトリが対象です。名前だけを指定すると、そのリポジトリとフォークが対象になり、`name:tag`なら1つのフォークだけが対象です。未知の名前は、戦略を保存するときに拒否されます。

一覧と確認は、`rdc backup strategy list`と`rdc backup strategy show <name>`で行います。削除は`rdc backup strategy remove <name>`で行い、すべてのマシンから外すには`--unbind`を、1つのバックアップ先だけを削除するには`--destination <name>`を追加します。

## 紐づけとデプロイ

どのマシンにも紐づいていない戦略は、デプロイされません。紐づけで変わるのはローカルのconfigだけで、デプロイするまでマシンには何も起こりません。

1. 紐づけ：`rdc backup strategy bind hourly-hot --machine server-1`。`unbind`で元に戻します。
2. プレビュー：`rdc backup schedule -m server-1 --dry-run`。各戦略を、`created`、`updated`、`unchanged`、`removed`として一覧表示します。
3. デプロイ：`rdc backup schedule -m server-1`。戦略や紐づけを変更するたびに、再実行します。最後の戦略を無効化または紐づけ解除した後は、このコマンドがマシンからタイマーを削除します。それまでタイマーは動き続けます。このコマンドは事前に確認を求めます。この操作でそのマシンのスケジュールされたバックアップがすべて停止し、別のconfigのタイマーも同じように見えることがあるためです。スクリプトでは`--adopt-origin`を指定して確認します。

デプロイが触れるのは内容が変わったスケジュールだけなので、繰り返しても何も起こりません。変更しようとしている戦略のバックアップが実行中の場合、デプロイは、キャンセルするか`--force`を渡すよう案内して停止します。`--force`は、実行中のものを強制終了せず、次のタイミングで変更を適用します。`--reset-failed`は、デプロイが成功した後にマシンに残る過去の失敗した実行の記録を消去します。以前の失敗がアラートから見えるよう、既定ではオフです。

## 実行、確認、キャンセル

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run`は、タイマーがデプロイされていなくても、バックアップを今すぐ開始します。`status`は、タイマー、最近の結果、バックアップ先ごとに1行を表示し、自身のバックアップが停止しているリポジトリをすべて名前で示します。戦略名を省略すると、すべてが対象になります。

## 大きなリポジトリを頻繁な戦略から外す

大きくても完全に再生成できるリポジトリや、バックアップが間隔より長くかかるリポジトリは、`--include`で毎週の戦略に入れます。実行が長引くと、その間のタイマーの発火がすべて破棄されるためです（[コールドスナップショット](/ja/docs/backup-restore-cold)）。元となるソースだけをバックアップすれば十分な場合も多くあります。

## プールの空き容量と中断

すべての実行は、データストアの一時的なスナップショットを元に動くため、リポジトリが書き込みを続けていても、データは整合しています。実行が終わるまで、そのスナップショットが共有ブロックを固定するので、削除や[トリム](/ja/docs/repositories-storage#reclaim-space-with-trim)で解放される容量は少なくなります。[ストレージのヘルスレポート](/ja/docs/monitoring#storage-health)で、固定されている量を確認できます。停止や再起動で転送が中断されても、次の実行は、すでに保存されたセルから再開します。

## 関連ページ

- [バックアップとリストア](/ja/docs/backup-restore)
- [バックアップ先](/ja/docs/backup-destinations)
- [保持期間とストレージ](/ja/docs/backup-restore-retention)
