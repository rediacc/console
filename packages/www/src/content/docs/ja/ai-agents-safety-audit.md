---
title: "AIエージェントの操作の監査ログ"
description: "rdcを通じて行われたすべての設定変更、拒否、公開を記録する、改ざん検知つきのローカル監査ログを読み取り、検証します。"
category: "Concepts"
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: ja
sourceHash: "e4ad9668090b51c9"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

`rdc`を通じて行われたconfigのすべての変更、すべての拒否、すべての`--reveal`の許可は、ローカルの監査ログに1行として書き込まれます。各行には直前の行のハッシュが含まれるため、どの行を編集または削除しても、それ以降のすべての行でチェーンが壊れます。ログにシークレットの値は含まれないため、セキュリティレビュアーとの共有やバグレポートへの添付も安全です。このチェーンには限界があります。ログは`rdc`を実行するコンピューター上のファイルなので、そのコンピューターを操作できる人は、ファイル全体を差し替えることができます。

## 1行に記録される内容

各行はJSONで、時刻、実行者（`human`、または識別に使われたシグナルを持つ`agent`）、コマンド、変更された設定のパス、結果、直前の行のハッシュが含まれます。結果は、`ok`、`refused`（理由つき）、`reveal_granted`のいずれかです。

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

ログはユーザーのRediacc設定ディレクトリにあり、そのユーザーだけが読み取れます。10 MBでローテーションされます。暗号化された設定ストアを使う組織では、サーバーが組織ごと、日ごとに2本目のチェーンを保持します。

## ログを読む

1. 最近のエントリを一覧表示する：`rdc config audit log --since 24h`
2. パスで絞り込む：`rdc config audit log --path '/credentials/*'`
3. エージェントの操作だけを表示する：`rdc config audit log --actor agent`
4. 新しいエントリをリアルタイムで追跡する：`rdc config audit tail`（Ctrl+Cで停止）

## チェーンを検証する

`rdc config audit verify`を実行します。N件のエントリにわたってチェーンが無傷であるか、ファイルが編集または破損された最初の行のどちらかが報告されます。

## ログに含まれないもの

- 平文のシークレットの値、パスフレーズ、トークン、SSHキー。
- 失敗した`--current`チェックの、古い値と新しい値。ダイジェストの先頭8文字だけが表示されます。

## 関連ページ

- [AIエージェントの安全性](/ja/docs/ai-agents-safety)
- [シークレット、マスキング、フォーク](/ja/docs/ai-agents-safety-secrets)
- [セキュリティモデル](/ja/docs/security-model)
