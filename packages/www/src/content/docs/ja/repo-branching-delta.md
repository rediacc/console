---
title: "差分のプッシュとプル"
description: "両端に存在する不変のベースを使って、マシン間でリポジトリの変更されたブロックだけを転送します。"
category: "Reference"
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: ja
sourceHash: "d8c930220364651e"
sourceCommit: "b389db63c496da16f6b73e9c0f0b6bf3becb1395"
---

# 差分のプッシュとプル

同じ不変のベースが2台のマシンに存在する場合、`rdc repo push`と`rdc repo pull`は、暗号化されたイメージ全体ではなく、変更されたブロックだけを移動します。数ブロックしか変更されていない1 GBのリポジトリは、数MBで転送できます。

## 自動の差分

通常の場合、フラグは不要です。完全なプッシュの後、CLIは、プッシュしたイメージを、両方のマシンで不変のベースとして保持し、記録します。そのリポジトリの次のプッシュでは、差分だけが送られます。

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

既存のフォークを完全に再プッシュするには、イメージ全体が置き換えられるため、`--force`が必要です。

## ベースを固定する

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>`は、両方のマシンに存在する不変のコミットを指定します。両端で同一である必要があり、コミットまたは`--immutable`のフォークなら保証されます。
- `--strategy <auto|physical|shared>`は、変更されたブロックの検出方法を制御します。ほとんどの場合、`auto`が適切です。
- `pull --force`は、既存のローカルリポジトリを上書きします。

## 制限

- 差分の転送は、マシン間でのみ動作します。クラウドのオブジェクトストレージへのプッシュは、常にイメージ全体を送ります。
- ベースが、両方のマシンに存在し、バイト単位で同一である必要があります。

実際の実行例は、[差分転送のチュートリアル](/ja/docs/tutorial-delta-transfer)を参照してください。

## 関連ページ

- [Git風のブランチ](/ja/docs/repo-branching)
- [リポジトリを移行する](/ja/docs/repositories-migrate)
