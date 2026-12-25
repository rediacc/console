---
title: "コミットのマージと整理"
description: "稼働中のリポジトリを変更せずに、1つのフォークまたはコミットを別のものにマージし、到達できないコミットを回収して、参照を確認します。"
category: "Reference"
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: ja
sourceHash: "825a40ffd0b50bf9"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# コミットのマージと整理

`rdc repo merge`は、ソースのコミットまたはフォークを、ターゲットの作業用フォークに取り込みます。結果はコピーの中で組み立てられてから入れ替えられるため、マージが中断されても、元のターゲットはそのまま残ります。`rdc repo gc`と`rdc repo admin fsck`は、コミットストアを整えます。コミットとブランチの背景にあるモデルについては、[Git風のブランチ](/ja/docs/repo-branching)を参照してください。

## マージ

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| オプション | 説明 |
|---|---|
| `--from <source>` | ソースのコミットまたはフォーク。必須です |
| `--force` | マウント済みまたは実行中のターゲットを先にシャットダウンしてから、マージします。指定しないと、そのようなターゲットは拒否されます |
| `--resolve <ours\|theirs>` | ファイル単位の3-wayマージ。両側で変更されたファイルは、ターゲットのバージョン（`ours`）を維持するか、ソースのバージョン（`theirs`）を取り込みます |
| `--base <guid>` | 3-wayマージの共通の祖先。既定は、ソースのコミットの親、またはターゲットの現在のコミットです |

`--resolve`がない場合、マージはソースのイメージ全体を取り込むため、ターゲットはソースと同じになります。`--resolve`を指定すると、片側だけで変更されたファイルはその側から取り込まれ、両側で変更されたファイルはフラグに従います。競合したパスは、報告されます。

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

解決は、ファイル全体を単位に行われます。行単位のハンクや、競合マーカーは生成されません。

## 到達できないコミットを回収する

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

ブランチの先端または`HEAD`が、親のチェーンをたどってコミットに到達できる場合、そのコミットは到達可能です。`gc`は、どの参照も到達できない、マシン上のコミットを一覧表示し、`--apply`を付けた場合にだけ削除します。マウント中のコミットや作業用フォークが、回収されることはありません。昇格で置き換えられたデータも回収されません。`gc`はこれらの`pre-promote-`項目を別の一覧に表示します。不要になったものは`rdc repo delete <name>:pre-promote-<date>`で削除します。コロンより後ろの部分は必ず書いてください。これがないと、名前はアプリそのものを指します。その場合、configにそのアプリのフォークがある間はコマンドは拒否され、ない場合はアプリが削除されます。

## 参照を確認する

```bash
rdc repo admin fsck -m server-1
```

`fsck`は読み取り専用です。ぶら下がった参照（マシン上にないコミットを指すブランチまたは`HEAD`）と、孤立したコミット（どの参照も到達できないコミット）を報告します。孤立したコミットを削除するには、まず`rdc repo gc -m server-1`のプレビューを確認してから、`--apply`を追加します。

## 関連ページ

- [Git風のブランチ](/ja/docs/repo-branching)
- [rdc repo diff](/ja/docs/repo-diff)
