---
title: "rdc repo diff"
description: "マウントしたり、2つのツリーを手作業でたどったりせずに、コピーオンライトでフォークされた2つのリポジトリの間の、git風のファイル単位の差分を表示します。"
category: "Reference"
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: ja
sourceHash: "e9e14218b4e35ca9"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# rdc repo diff

`rdc repo diff`は、関連する2つのリポジトリの間で変更されたファイルを一覧表示します。フォークとその親、またはコピーオンライトの祖先を共有する任意の2つのリポジトリです。このコマンドは読み取り専用で、マシン上で実行され、コストは、リポジトリのサイズではなく、変更されたブロックの数に比例します。そのため、同じ編集を含む1 GBのリポジトリと100 GBのリポジトリは、同じ時間で済みます。

## 使いどころ

- 変更を戻す前に、本番のフォークで、AIエージェントがどのファイルに触れたかを確認します。
- リストアの後で、期待したファイルの集合が戻り、ほかに変化がないことを確認します。
- 長期間使われているフォークに蓄積した、差異を調べます。

両側が、コピーオンライトの祖先を共有している必要があるため、無関係なリポジトリは比較できません。

## 差分を実行する

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

位置引数の参照は、ターゲット（新しい側）です。`--base`は古い側で、既定は、ローカルのconfigに記録された親です。

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A`は追加、`M`は変更、`D`は削除、`R`は名前の変更です。

## オプション

| オプション | 説明 |
|---|---|
| `--base <ref>` | 比較の対象とするリポジトリ |
| `--name-only` | 1行に1つのパス。ステータスの文字なし |
| `--stat` | ファイルごとのバイト数とブロックの変化と、合計 |
| `--content [path]` | 1つのテキストファイルのunified diff。バイナリファイルは、`Binary files differ`と報告されます |
| `--fast` | 内容の確認を省略します。高速ですが、ファイルが変更ありと過剰に報告されることがあります |
| `-o json` | スクリプトとエージェント向けの構造化された出力 |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON出力

結果は、標準のエンベロープの`data`に入ります（[JSON出力リファレンス](/ja/docs/ai-agents-json-output)）。`added`、`modified`、`deleted`、`renamed`の件数、`total_bytes_changed`、`entries`の配列です。進捗はstderrに出力されるため、stdoutは`jq`向けにきれいに保たれます。

| エントリのフィールド | 説明 |
|---|---|
| `status` | `A`、`M`、`D`、`R` |
| `path`、`old_path` | ターゲット側のパス。`old_path`は、名前の変更の場合に表示されます |
| `type` | `file`、`dir`、`symlink`、`other` |
| `old_size`、`size` | 各側のバイト単位のサイズ |
| `bytes_changed`、`blocks_changed` | 変更されたデータの量。ブロック単位に切り上げられます |
| `content_changed` | メタデータだけでなく、内容が変更されたかどうか |
| `mode_changed`、`uid_changed`、`gid_changed` | メタデータの変更。trueの場合は、古い値と新しい値が併記されます |
| `old_target`、`new_target` | 変更されたシンボリックリンクの、リンク先 |

## 制限

- 名前の変更が検出されるのは、同じファイルが同一性を保っている場合だけです。削除して作り直すと、削除と追加として表示されます。
- `--content`が扱うのは、テキストファイルだけです。
- ファイルシステムの断片化が激しいと、変更されたバイト数が少なくても、実行に時間がかかります。

## 関連ページ

- [Git風のブランチ](/ja/docs/repo-branching)
- [リポジトリ](/ja/docs/repositories)
- [暗号化されたディスクイメージのためのgit diff](/ja/blog/git-diff-for-encrypted-disk-images)
