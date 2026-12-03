---
title: "ライブマイグレーションのルール"
description: "チェックポイントとリストア用にコンテナーにラベルを付け、リストアに耐えるアプリケーションを書きます。"
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: ja
sourceHash: "74182c661afa2aca"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# ライブマイグレーションのルール

チェックポイントとリストア（CRIU）は、実行中のコンテナーのメモリ状態を保存し、同じマシンでも別のマシンでも、止まった時点から続行できるようにします。コンテナーごとのオプトインで、アプリケーションは、リストアによる接続のリセットに耐えなければなりません。

## ラベルでオプトインする

プロセスの状態を保持したい各コンテナーに、`rediacc.checkpoint=true`を追加します。データベースやキャッシュなど、ラベルのないコンテナーは、新しく起動し、独自の仕組み（先行書き込みログやアペンドオンリーのファイル）で復旧します。CRIUは、`rdc machine setup`でインストールされます。

```yaml
labels:
  - "rediacc.checkpoint=true"
```

CRIUのケーパビリティを手作業で設定しないでください。`renet compose`が、ラベルのあるコンテナーに必要な最小限のものを追加します。少数の追加のケーパビリティ、AppArmorによる制限なし、ホストのユーザー名前空間です。ラベルのないコンテナーは、より厳格な既定の状態を維持します。Dockerの既定のseccompプロファイルは、そのまま適用されます。

## チェックポイントの流れ

| コマンド | 効果 |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | 停止する前に、プロセスの状態を保存します。次の`repo up`が、それを復元します。同じマシンでの主な流れです。 |
| `rdc repo push <repo> --to <machine> --checkpoint` | ラベルのあるコンテナーのメモリとディスクの状態を取得し、ボリュームを転送します。ターゲットでリストアします。 |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | 稼働中の親の状態を、フォークにクローンします。親が動き続けている間に、フォークの`repo up`が、それを復元します。 |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | プロセスの状態とともに、リポジトリを移動します。 |
| `rdc repo up <repo> --skip-checkpoint` | 保存された状態を無視して、新しく起動します。 |

`repo up`は、チェックポイントのデータがあれば、自動的に復元します。リストアは、composeの`depends_on`に従います。データベースが先に起動して正常になり、その後、ラベルのあるアプリケーションのコンテナーが復元されます。

親のループバックアドレスを保持している、復元されたプロセスは、フォーク自身のアドレスにリダイレクトされるため、フォークのデータを使い、親のデータを使うことはありません。

## リストアに耐えるアプリケーションを書く

- **TCP接続は、リストア後は無効になります。** 確立された接続を保持する対応済みの流れはないため、すべての永続的な接続（データベースのプール、WebSocket、キュー）は、`ECONNRESET`を処理して、再接続しなければなりません。
- 自動的に再接続する、接続プールのライブラリを使います。
- ライブラリの内部で発生する、古いソケットのエラーに備えた、安全策を追加します。たとえば、Node.jsの`uncaughtException`ハンドラーです。
- 再起動ポリシーには、手を加えないでください。自動的に管理されます。
- ほかのサービスには、DockerのDNS名ではなく、サービス名で接続します。

[ハートビートのテンプレート](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat)は、参考となる実装です。

## 関連ページ

- [Rediaccのルール](/ja/docs/rules-of-rediacc)
- [バックアップとリストア](/ja/docs/backup-restore)
- [リポジトリ](/ja/docs/repositories)
- [ライブマイグレーションのチュートリアル](/ja/docs/tutorial-live-migration)
