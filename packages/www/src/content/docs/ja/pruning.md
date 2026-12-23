---
title: "プルーニング"
description: "孤立したデータストアの成果物、不明なリポジトリイメージ、ローカルconfigの残存物を削除して、ディスク容量を回復し、状態の整合性を保ちます。"
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: ja
sourceHash: "7c796148c7e3e6a2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# プルーニング

プルーニングは、稼働中のリソースに対応しなくなった状態を削除します。2つのコマンドが2つの範囲を扱い、どちらも、もう一方なしで実行できます。どちらも既定で変更を適用するため、先に`--dry-run`で実行してください。

| コマンド | 整理する対象 |
|---|---|
| `rdc machine prune <machine>` | マシン上のデータストアの成果物と、必要に応じて、孤立した、または不明なリポジトリイメージ |
| `rdc config prune` | ローカルのconfigに残ったもの：証明書のキャッシュ、期限切れのアーカイブ、ぶら下がった参照 |

チャンクストアのスナップショットは、ここではプルーニングされません。サーバーが、[保持ポリシー](/ja/docs/backup-restore-retention)に従ってプルーニングします。稼働中のリポジトリ内の領域を回収するには、[`rdc repo trim`](/ja/docs/repositories-storage#reclaim-space-with-trim)を使います。

## マシンのプルーニング

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

基本の実行は、削除されたリポジトリが残したものを整理します。空のマウントディレクトリ、古いロックファイル、強制終了されたバックアップ実行のスナップショット、孤立したVS Codeのサンドボックス、孤立したファイアウォールのチェーン、すでに有効でないリポジトリの孤立したSSH `authorized_keys`のエントリです。あるカテゴリを消すと別のカテゴリが見つかることがあるため、2回目の実行で、連鎖した分を拾えます。データストアがきれいな場合、ドライランは`No orphaned resources found. Datastore is clean.`で終わります。

### リポジトリイメージを削除する

オプトインの2つのフラグは、リポジトリのイメージも削除します。どちらも、事前に確認します。マシン上でマウントされている、または実行中のリポジトリは、報告されてスキップされ、`--force-delete-mounted`でそれを上書きできます。

- `--orphaned-repos`は、大まかです。`~/.config/rediacc/`にあるすべてのconfigファイルに存在しないイメージを、他のツールで作られたフォークも含めて、すべて削除します。
- `--prune-unknown`は、的を絞った方法で、定期的な整理に向いています。どのconfigにもなく、マシンの状態ミラーにフォークの印もないイメージだけを削除します。

### フェーズ3：`--prune-unknown`（的を絞った方法）

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

状態ミラーが存在する前に作成され、その後マウントし直されていないリポジトリは、実際の状態にかかわらず、`rdc repo list -m`で`unknown`と表示されます。削除する前に、ドライランの結果を確認してください。

## configのプルーニング

`rdc config prune`は、SSHを使わず、ローカルのconfigファイルだけを対象にします。3つのバケットを整理します。

1. リポジトリ、マシン、GUIDがconfigにもうない、**証明書キャッシュのエントリ**。
2. 削除から90日を過ぎた、**期限切れのアーカイブされたリポジトリ**。それより新しいエントリは保持され、残り日数とともに報告されます。各エントリには、そのリポジトリのバックアップを開くディスク鍵が入っているためです。
3. **ぶら下がった参照**：すでに存在しない戦略に紐づいたマシンと、すでに存在しないリポジトリを指定している戦略のフィルター。

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| フラグ | 効果 |
|------|--------|
| `--purge-archived` | 猶予期間にかかわらず、アーカイブされたすべてのリポジトリをディスク鍵ごと削除します。これらのリポジトリのバックアップは二度と開けなくなります。実行前に確認し、エージェントは拒否します |
| `--orphan-repos` | どのマシンにも配置されていないリポジトリのエントリを削除します。認証情報は完全に失われるため、先に`rdc config reconcile`を実行してください |
| `--gone-machine-repos` | configにもうないマシンに配置されていたエントリをアーカイブします。このバケットだけが対象になります |

有効なリソース、認証情報、アカウントブロック、既知のホストに、触れることはありません。

## 移行：状態ミラーのバックフィル

`--prune-unknown`が使う状態ミラーは、フォーク時と、リポジトリの状態を保存するたびに書き込まれるため、一度もマウントし直されていない古いリポジトリには、ありません。バックフィルは、マシン上で運用担当者が行う作業です。`sudo renet repository backfill-state-mirror --mark-as-fork <guid>,...`を実行します。

## 安全性

- **複数のconfig。** `--orphaned-repos`は、すべてのconfigファイルを読み取るため、`production.json`にあるリポジトリは、`staging.json`に対するプルーニングでも残ります。古いconfigは、この保護を失います。
- **アーカイブされたエントリ。** `--archive-config`で削除されたリポジトリは、90日間、`rdc repo admin archive restore <guid>`でリストアできます。バックアップの保持期間と同じです。その後、両方のプルーニングコマンドがエントリを削除します。
- **イメージの猶予期間。** `rdc machine prune --orphaned-repos`は、アーカイブされたリポジトリのイメージを7日間マシンに残します。`--grace-days`が`defaults.pruneGraceDays`より優先され、それが7より優先されます。既定値は、`rdc config field set --pointer /defaults/pruneGraceDays --new 14`で設定します。90日が短くなることはありません。

## 関連ページ

- [保持期間とストレージ](/ja/docs/backup-restore-retention)
- [リポジトリ](/ja/docs/repositories)
- [バックアップのダウンロード](/ja/docs/backup-download)
