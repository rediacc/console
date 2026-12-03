---
title: "Config Storageの登録と同期"
description: "CLIをConfig Storageに接続し、ヘッドレスマシンを登録し、オフラインで読み取り、バージョンをリストアします"
category: "Guides"
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: ja
sourceHash: "c105feffbce711ba"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# 登録と同期

`rdc vault enable`は、有効なCLIのconfigを、暗号化されたストアに接続します。接続すると、configはコマンドのたびに同期され、オフラインでも読み取れ、古いバージョンもリストアできます。

## CLIを接続する

1. `rdc auth login`でサインインします。
2. `rdc vault enable`を実行します。CLIが、リンクと`7KQ2-M9XD-P4RT`のような**ペアリングコード**を表示します。
3. 同じアカウントでサインインしているブラウザーでリンクを開き、ターミナルに表示されたペアリングコードを入力します。
4. ロック解除キーでロックを解除します。
5. CLIがデバイスキーをOSのキーリングに保存し、成功を報告します。

リクエストの有効期限は10分で、Ctrl+Cでキャンセルできます。CLIとブラウザーが直接通信することはないため、ブラウザーのないサーバー、ブラウザーがWindows側にあるWSL、スマートフォンでも利用できます。すり替えられたリンクは、ペアリングコードの照合に失敗し、何も渡されません。

ストアが空の場合、有効にすると、ローカルのconfigでストアを初期化し、それをプルし直して、往復できることを確認します。ストアにすでに内容がある場合は、それと突き合わせ、本当に食い違いがあれば、`--force`を渡さない限り中止します。`--config-id <id>`で、既存のconfigに接続します。

## ヘッドレスマシン

ブラウザーのないサーバーやCIランナーは、マシンシークレットで登録します。

1. ストアのロックを解除した状態で、**Machine secrets**ページでシークレットを発行します。`RM1-`のシークレットはIDとともに一度だけ表示され、範囲は組織、チーム、または1つのconfigに限定されます。
2. `config:enroll`スコープのAPIトークンを作成します。
3. 登録します。

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

シークレットは、`REDIACC_MACHINE_SECRET`、なければ標準入力、それもなければ非表示のプロンプトから読み取られ、コマンドライン引数として渡すことはできません。マシンシークレットは、それを発行したメンバーとして動作します。失効させると、新しい登録とそのトークンが使えなくなります。

## オフラインでの読み取りと書き込み

- **読み取りはオフラインで動作します。** 暗号化されたキャッシュから読み取り、キャッシュされたバージョンと時刻を示す、古さの警告が表示されます。
- **書き込みにはサーバーが必要です。** 失敗時は、安全側に倒れて中止されます。コマンドが成功したなら、変更はサーバーにあります。
- **同時編集。** 2台のマシンからの編集は、プル、再生、プッシュでマージされるため、別の場所で同時に行われた編集が上書きされることはありません。
- **ローカルのconfig。** `remote`ブロックのないconfigは、完全にオフラインで動作します。

## 同期される内容

configのすべてが同期されます。ただし、次のデバイス固有のフィールドは除きます。`schemaVersion`、`version`、`remote`、`encryption`、`renetPath`、`credentials.masterPasswordVerifier`、`account.accountServer`、`account.e2ePublicKey`。

## バージョンとリストア

サーバーは、各configの直近50バージョンを保持します。

```bash
rdc vault versions
rdc vault restore <version>
```

リストアは、古い内容を、現在のバージョンの上に新しいバージョンとして公開し、すべてのデバイスが次回のプルで受け取ります。`rdc vault status`は接続状態を表示し、`rdc vault disable`は接続を解除します。

## 関連ページ

- [Config Storage](/ja/docs/config-storage)
- [キーとリカバリー](/ja/docs/config-storage-keys)
- [設定ファイルの構造](/ja/docs/architecture-config)
