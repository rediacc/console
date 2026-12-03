---
title: "JSON出力リファレンス"
description: "rdcのJSON出力エンベロープ、エラーフィールド、次のアクションのヒント、ドライラン出力のリファレンス。"
category: "Reference"
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: ja
sourceHash: "5875edb26f7dbcfc"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

`rdc`のすべてのコマンドは、結果を1つのJSONエンベロープとして出力できます。スクリプトやAIエージェントは、テキストではなく決まった形式を解析できます。`rdc`がターミナルなしで実行されると（パイプ、サブシェル、エージェントからの起動など）、出力は自動的にJSONに切り替わります。強制するには、`--output json`（または`-o json`）を付けます。

## エンベロープ

```json
{
  "success": true,
  "command": "machine status",
  "data": { "name": "prod-1" },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 142 }
}
```

| フィールド | 型 | 説明 |
|-------|------|-------------|
| `success` | boolean | コマンドが完了したかどうか |
| `command` | string | `repo up`のような、コマンドパス全体 |
| `data` | object、array、またはnull | 成功時のペイロード。エラー時は`null` |
| `errors` | array、またはnull | 失敗時のエラーオブジェクト。成功時は`null` |
| `warnings` | string[] | 致命的ではない警告 |
| `metrics` | object | `duration_ms`などの実行メタデータ |

トークンの使用量を減らすには、`--fields`でペイロードを必要なキーだけに絞り込みます。

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## エラー

失敗したコマンドは、`success: false`、`data: null`、1つ以上のエラーオブジェクトを返します。

| フィールド | 型 | 説明 |
|-------|------|-------------|
| `code` | string | `NOT_FOUND`のような、安定した機械可読のコード |
| `message` | string | 人が読める説明 |
| `retryable` | boolean | 同じコマンドを再試行して成功する可能性があるかどうか |
| `guidance` | string | 自由記述のヒント（旧形式。`next`を優先） |
| `next` | object | 構造化された次のアクションのヒント。復旧手順が定義されているエラーにだけ含まれます |

再試行できるのは、`NETWORK_ERROR`、`RATE_LIMITED`、`API_ERROR`だけです。認証、未検出、引数が無効なエラーは、先に原因の修正が必要です。

### 構造化された次のアクションのヒント

`PRECONDITION_MISMATCH`などのエラーでは、`next`にユーザーへ提示するコマンドが正確に列挙されます。エージェントは`next.options[].run`をそのまま伝え、独自のコマンドを作ってはいけません。

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Re-read current digest, then retry with --current",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

`next.summary`は1行の判断を示し、`next.options[]`は選択肢を保持します。各選択肢には、`description`と`run`コマンドがあります。

### 失敗時のヒントとフィードバック

コマンドが失敗した後（使い方のエラーを除く、終了コードが0以外のすべての場合）、`rdc`は`Unexpected? rdc feedback report --last`をstderrに出力します。JSON出力では、同じ案内が`next.options[]`に加わります。使い方のエラーと、失敗した`rdc feedback`コマンドでは、このヒントは表示されません。`REDIACC_FEEDBACK_HINT=0`を設定すると、無効にできます。

`rdc feedback report`は、送信される内容をそのまま出力します。`--yes`を渡すか、人が確認するまで、何も送信されません。

## ドライラン

次のコマンドは`--dry-run`を受け付け、実行された場合の結果を`data`内の`"dryRun": true`とともに報告します：`repo up`、`repo down`、`repo delete`、`repo sync upload`、`repo sync download`。このオプションを受け付けるそのほかのコマンドは、`rdc <command> --help`で確認できます。

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## エンベロープを解析する

```bash
status=$(rdc machine status prod-1 -o json | jq -r '.data.name')
```

```python
import subprocess, json

out = subprocess.run(["rdc", "machine", "status", "prod-1", "-o", "json"],
                     capture_output=True, text=True).stdout
envelope = json.loads(out)
if not envelope["success"]:
    error = envelope["errors"][0]
    print(error["message"], error["retryable"])
```

## 関連ページ

- [AIエージェントの安全性](/ja/docs/ai-agents-safety)
- [AGENTS.mdテンプレート](/ja/docs/agents-md-template)
- [MCPサーバーのセットアップ](/ja/docs/ai-agents-mcp)
