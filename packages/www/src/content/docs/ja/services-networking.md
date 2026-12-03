---
title: "サービスのネットワーク"
description: "サービスがループバックIPを取得する仕組み、コンテナー同士が名前で到達する方法、再起動ポリシーの動作。"
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: ja
sourceHash: "3e717c7f0501abc7"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# サービスのネットワーク

各リポジトリには、`127.x.x.x`の範囲に、64個のループバックアドレスからなる独自のサブネットがあり、各サービスは、その中の固有のアドレスにバインドします。異なるリポジトリのサービスは、競合することなく、同じポートを使えます。サービスをリバースプロキシで公開する方法については、[ネットワーク](/ja/docs/networking)を参照してください。

## サービスマップ

リポジトリのルートにある`.rediacc.json`は、各サービス名を**スロット**に対応づけ、各スロットは、サブネット内の1つのアドレスです。

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

ファイルを手作業で書く必要はありません。`rdc repo up`は、Rediaccfileがあるすべてのディレクトリで、composeファイル（`docker-compose.yml`、`docker-compose.yaml`、`compose.yml`、`compose.yaml`）をスキャンし、新しいサービスを次の空きスロットに追加して、結果を保存します。

サービスのアドレスは、リポジトリのサブネット内の`slot + 2`です。最初の2つのアドレスと最後のアドレスは予約されているため、1つのリポジトリが保持できるサービスは、最大で61個（スロット0〜60）です。ネットワークID `2816`の場合、ベースは`127.0.11.0`です。

| サービス | スロット | アドレス |
|---|---|---|
| api | 0 | `127.0.11.2` |
| postgres | 1 | `127.0.11.3` |
| redis | 2 | `127.0.11.4` |

各アドレスは、`{SERVICE}_IP`としてRediaccfileにエクスポートされます。名前は大文字になり、ハイフンはアンダースコアに変換されます。`listmonk-app`は、`LISTMONK_APP_IP`になります。

## composeでサービスを使う

`renet compose`は、すべてのサービスにホストネットワーキングを設定します。`network_mode: host`を手作業で追加しないでください。サービスは、`0.0.0.0`または`localhost`にバインドしても、自身のアドレスに行き着きます。別のサービスに接続するには、**サービス名**を使います。サービス名は、フォークを含め、正しいアドレスに解決されます。

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

データベースや設定ファイルに保存される接続文字列に、`${POSTGRES_IP}`を入れないでください。生のIPが埋め込まれ、フォークの分離が壊れ、検証にも失敗します。

フォークのルートは、親のサブドメインの下の`{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`になります。フォークには、カスタムドメインは適用されません。

## 再起動ポリシー

`restart: always`、`unless-stopped`、`on-failure`は、composeにそのまま残しても安全です。Rediaccは、実行中のコンテナーでは、これらを`restart: no`に置き換えるため、Docker自身の再起動が、チェックポイントとリストアの間に、古い状態からコンテナーを再開してしまうことがありません。元の値は、`.rediacc.json`の`services.<name>.restart_policy`に保存され、マシンレベルのウォッチドッグが、それに従って、停止したコンテナーを再起動します。

- ウォッチドッグは、停止から30秒待ってから動くため、たった今`docker stop`を実行した運用担当者と争うことはありません。
- `on-failure`が再起動するのは、0以外の終了コードの後だけです。正常な停止（終了コード0）は失敗ではなく、停止したままです。
- コールドバックアップのために意図的に停止されたコンテナーは、ポリシーに関係なく、その後で再起動されます。
- `docker inspect`には、常に`no`と表示されます。実際の意図は、`.rediacc.json`に保存されたポリシーです。
- 古くなった保存済みのポリシーは、`rdc repo up`をもう一度実行して、コンテナーを再作成すれば、修正されます。

## ブリッジネットワークはオフ

リポジトリのDockerデーモンには、ブリッジネットワークがありません。リポジトリのシェルでの素の`docker run <image>`は、起動しますが、コンテナーにはループバックのインターフェースしかなく、DNSも外向きのアクセスもありません。リポジトリ間のループバックの分離が、そうでなければ迂回されてしまうためです。サービスには、`renet compose`を使ってください。その場限りのデバッグには、`--network host`を渡します。

```bash
docker run --rm --network host -it ubuntu bash
```

## 関連ページ

- [サービス](/ja/docs/services)
- [ネットワーク](/ja/docs/networking)
- [バックアップとリストア](/ja/docs/backup-restore)
