---
title: "リポジトリのリソース制限"
description: "リポジトリのメモリ、CPU、ディスクI/O、プロセス数に上限を設け、RAMボリュームを与えます。"
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: ja
sourceHash: "80b5e823cf4a4121"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# リポジトリのリソース制限

リポジトリには、既定ではメモリ、CPU、I/Oの制限がないため、負荷の高い1つのリポジトリが、ホストと、同じホスト上のほかのすべてのリポジトリからリソースを奪うことがあります。制限は、リポジトリ全体に上限を設けます。コンテナー、Rediaccfileの`up()`と`down()`、RAMボリュームが対象です。

## 制限を設定する

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| フラグ | 意味 |
|---|---|
| `--memory-max` | メモリの上限（`10G`）。上限に達すると、リポジトリのコンテナーの1つがOOMで強制終了され、リポジトリ外のものは終了されません |
| `--memory-high` | 上限より低いスロットルポイント。これを超えると、メモリの回収が強化されます |
| `--cpu-max` | コア数（`4`、`2.5`）またはパーセンテージ（`250%`）でのCPUの上限 |
| `--io-max` | ディスクの上限。`rbps=`、`wbps=`（1秒あたりのバイト数）、`riops=`、`wiops=`（1秒あたりの操作数）の任意の組み合わせ |
| `--pids-max` | プロセス数の上限 |
| `--ram-volume` | RAMボリュームのサイズ（下記を参照） |
| `--clear-limits` | すべての制限と、RAMボリュームを削除します |
| `--force` | リポジトリの現在の使用量を下回るメモリの上限を許可します |

- 値`max`は、`--memory-max max`や`--io-max wbps=max`のように、1つの制限を解除します。
- 変更は、再起動なしで、稼働中のリポジトリに適用されます。
- 上限に達すると、最大のプロセスを持つコンテナーだけが強制終了されます。ほかのコンテナーと、ほかのすべてのリポジトリは、動作し続けます。
- `rdc machine status`は、上限に対するメモリ使用量、OOMによる強制終了、RAMボリュームを表示し、メモリの上限がないすべてのリポジトリを示します。

## 制限を変更できる人

リポジトリのコンテナー、Rediaccfile、ターミナルのセッションは、そのリポジトリの制限を読み取ることも、変更することもできません。grandリポジトリの制限を変更するAIエージェントには、パスのグラントと同様に、`REDIACC_ALLOW_GRAND_REPO`が必要です。フォークには、何も必要ありません。

フォークは、親の制限とRAMボリュームを引き継ぐため、上限のあるリポジトリのフォークが、上限なしで動くことはありません。

## RAMボリューム

`--ram-volume 8G`は、リポジトリのマウントの中の`.ram`に、RAMディスクを与えます。コンテナーは、その中のパスを、ほかのリポジトリのパスと同じようにバインドします。たとえば、`./.ram/data:/var/lib/data`です。

そのページはメモリの上限に計上されるため、上限は、ボリュームのサイズより1 GB以上大きくなければなりません。`--memory-max 10G --ram-volume 8G`は受け付けられ、`--memory-max 8G --ram-volume 8G`は拒否されます。

| イベント | 失われるもの |
|---|---|
| `repo down --unmount`、計画された再起動 | `down()`が保存しないもの |
| クラッシュ、停電、計画外の再起動 | 最後の`down()`以降のすべて |
| バックアップまたはフォーク | ボリュームはイメージに含まれません。フォークの`up()`は、親の最後の保存から復元します |

ボリュームがマウントされている間、`up()`と`down()`は`REDIACC_RAM_DIR`を受け取ります。パターンは次のとおりです。`up()`では、`$REDIACC_RAM_DIR/.restored`がない場合にだけ、保存したデータを`$REDIACC_RAM_DIR`に復元し、そのマーカーを作成します。`down()`では、サービスを停止してから、データをリポジトリ内の保存用のディレクトリにコピーします。

## フォークの外向き通信

`--egress <policy>`は、フォークがネットワークで到達できる範囲を設定します。`none`、`registry`、`open`、またはカンマ区切りのホストの一覧です。`--egress-shells bound|exempt`は、ターミナルとVS Codeのシェルが、そのポリシーに従うかどうかを選びます。

## 関連ページ

- [リポジトリ](/ja/docs/repositories)
- [ストレージとサイズ](/ja/docs/repositories-storage)
- [サービス](/ja/docs/services)
