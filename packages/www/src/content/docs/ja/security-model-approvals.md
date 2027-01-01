---
title: "セキュリティモデル：承認、キーの変更、リカバリー"
description: "一部のコマンドでパスキーのタップを求められる理由、最長8時間まとめて許可する方法、キーを変更するとどうなるか、何を復旧できるか。"
category: "Guides"
tags:
  - security
  - account
subcategory: account
order: 14.3
language: ja
sourceHash: "5d78d032166fbd28"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# セキュリティモデル：承認、キーの変更、リカバリー

このページでは、ロック解除と承認に使うパスキー、危険なコマンドの承認モード、キーの変更、リカバリーを説明します。全体のモデルは、[セキュリティモデル](/ja/docs/security-model)にあります。

## パスキーのロール

| ロール | パスキー | 用途 |
|---|---|---|
| ロック解除キー | PRF対応のパスキー：セキュリティキー、スマートフォン、iCloudキーチェーン、Googleパスワードマネージャー、1Password | configを開きます |
| 承認キー | Bitwardenを含む、任意のパスキー | 承認に署名します。configを開くことはありません |

ロックを解除できるパスキーは、既定では、1つで両方の役割を果たします。メンバーまたは組織は、別の承認キーを必須にできます。各メンバーは、リカバリーコードを保持します。別のデバイスに専用の承認キーを持つことをおすすめします。

## 承認

- **セーフモード（既定）。** 危険なコマンドごとに、1回のタップ。各承認は、そのコマンドだけに署名し、一度だけ有効です。
- **危険を承知で許可。** 組織が有効にします（既定ではオフ）。メンバーが15分〜8時間オンにできます。その時間内は、下に挙げる例外を除き、危険なコマンドがタップなしで実行されます。オンの間はバナーが表示され、configがロックされると終了します。
- **対象外のもの。** grandリポジトリとリポジトリ全体の削除は、「危険を承知で許可」がオンの間も確認が入ります。また、AIが提案するコマンドは「危険を承知で許可」の対象外です。AIは一部の手順の前に確認を求めますが、確認なしで実行される手順もあります。
- **スケジュールされたルーティン。** セキュリティチェック、バックアップ、ヘルスチェックは、管理者があらかじめ承認した修正の種類だけを、承認されたマシンとリポジトリに適用します。それ以外はすべて、人を待ちます。

## パスキーを求めるコマンド

ウェブコンソールでは、次のコマンドがパスキーを求めます。それ以外のコマンドは、パスキーなしで実行されます。プレビュー（`--dry-run`、または `--apply` を指定するまでプレビューにとどまるコマンド）は何も変更せず、パスキーも必要ありません。

| 分野 | コマンド |
|---|---|
| リポジトリ | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| バックアップ | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| マシン | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| クラスターとデータストア | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| configと保管庫 | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| その他 | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

一部のコマンドは、特定の場合にだけ求めます。

- **コピーではなく、元のリポジトリに対して実行する場合：**`repo merge`と`repo pull`。
- **マシンを購入するオプションを付けた場合：**`repo push --provision`と`repo migrate --provision`。
- **データを破棄するオプションを付けた場合：**`ops up --discard-snapshots`と`ops up --discard-disks`。
- **マシンのコマンドの処理範囲を広げるオプションを付けた場合：**`machine repair --with-backup`、`machine repair --window-override`と`machine restart-services --include-docker`。
- **マシンへの初回サインインにパスワードを使う場合：**`machine add --password`。

この一覧はコマンドの確認方法を示すもので、すべてのコマンドがウェブコンソールで実行できるという意味ではありません。

### ターミナルでのrdc

組織は、ターミナルでも`rdc`がパスキーを求めるように設定できます。スイッチは、「組織のセキュリティ」ページの**ターミナルでパスキーを求める**です。バージョン5.0.0以降に作成された組織では最初からオンで、それより前に作成された組織では最初はオフです。所有者または管理者は、本人確認の後にオンにし、パスキーを使ってオフにします。

スイッチがオンの間の動作は次のとおりです。

- `rdc`は、ウェブコンソールと同じコマンドでパスキーを求めます。コマンドがシークレットを表示する場合（`--reveal`）や、マシンシークレットでconfigをリンクする場合（`vault enable --machine-secret`）にも求めます。
- `rdc`はリンクと照合コードを表示します。ブラウザーまたはスマートフォンでリンクを開き、コードを照合して、パスキーで確認します。その後、コマンドが続行されます。
- パスキーを求めるのは、保管庫のconfigだけです。コンピューター上のファイルにすぎないconfigが求めることはありません。
- スクリプト、スケジュール、マシンシークレットでリンクされたコンピューターは、応答する人がいないため、これらのコマンドを実行できません。`rdc`はエラーを出してただちに停止します。これらで実行する唯一の方法は、組織全体でスイッチをオフにすることです。
- パスキーを持たない人には、ただちにエラーが表示されます。保管庫ページでパスキーを追加してから、コマンドをもう一度実行します。組織の所有者が一人だけで、その人にパスキーがない場合も、まず同じようにします。スイッチをオフにするときも同じです。

このスイッチは操作ミスを防ぐためのものです。盗まれたデバイスを持つ人を止めることはできません。バージョン5.0.0より前の`rdc`はパスキーを求めず、改変されたrdcはこの確認を省くことができるためです。ディスクの暗号化と画面ロックでデバイスを保護し、紛失したデバイスはすぐに削除してください。

## キーの変更

組織キーを変更すると、4つの効果があります。

1. 管理者がコードを照合した現在のメンバー全員が、新しいキーを受け取ります。
2. すべてのconfigとその履歴が、新しいキーで暗号化し直されます。
3. サーバー自身のシークレットが置き換えられます。
4. 削除されたメンバーには、何も渡されません。

2 つのコードを電話または対面で照合します。管理者は各メンバーのコードを入力し、各メンバーは新しいキーが使われる前に保管庫コードを入力します。サーバーはどちらのコードも表示しません。代わりに、組織はキーの変更後に全メンバーを再招待することもできます。

## 復旧できるもの

![ロック解除と復旧の経路](/img/security-unlock-recovery.svg)

| 状況 | 復旧方法 |
|---|---|
| ロック解除キーの紛失（専用の承認キーが手元にある） | リカバリーキットでロックを解除し、承認キーで紛失したキーを削除してから、新しいロック解除キーを追加します |
| ロック解除キーの紛失（承認キーがない） | リカバリーキットでロックを解除し、**キースロット**ページでキーの紛失を届け出ます。3〜7日後に削除できるようになり、その後、新しいロック解除キーを追加します |
| キットの紛失 | 使えるロック解除キーから再生成します。古い印刷物は使えなくなります |
| すべてを紛失 | 所有者または管理者が、メンバーを再追加します |
| 最後のキー保持者がすべてを紛失 | 復旧できません。そのため、リカバリーキットと、2人目のキー保持者が求められます |
| メンバーの削除 | そのキーとトークンは、ただちに削除されます |

サーバーは、キーを持つ人が2人未満になり、かつリカバリーコードもなくなる場合には、ロック解除キーの削除、メンバーの削除、メンバーの脱退を拒否します。

## 関連ページ

- [セキュリティモデル](/ja/docs/security-model)
- [セキュリティアドバイザリ](/ja/docs/security-advisories#approvals)
- [AIエージェントの安全性](/ja/docs/ai-agents-safety)
