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
sourceHash: "4fbfb4fe4b99e11f"
sourceCommit: "0d2a5ef2ac611508f5c4db4dfa4d963d39e4f11a"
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

1. ストアのロックを解除した状態で、**Machine secrets**ページでシークレットを発行します。`RM1-`のシークレットはIDとともに一度だけ表示され、範囲はポータルで選択中のチームに限定されます。
2. 同じチームで、`config:enroll`スコープのAPIトークンを作成します。別のチームのトークンでは、このシークレットを登録できません。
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

## 封印されたローカルキャッシュ

リモートストアを有効にした設定は、既定でディスク上で封印されます。キャッシュファイル内のシークレットはすべて、OSキーリング(Secret Service、Keychain、DPAPI、またはLinuxカーネルキーリング)に保管されたランダムな鍵で暗号文として保存されます。マシン名やリポジトリ名などの公開フィールドは読み取り可能なままなので、一覧表示に鍵は不要です。

- **封印は次の書き込み時に行われます。** 既存のリモート設定は、キャッシュの更新を含め、次に保存されるときに封印され、`.bak`コピーは封印済みのバイト列で上書きされます。ローカル設定はこの方法では封印されません。
- **マスターパスワードは任意です。** `rdc config master-password set`でキーリングの鍵に加えてパスワードを追加し、`change`と`remove`で管理します。パスワードはプロンプトまたは`--password-file`から読み取られ、値を取るフラグからは読み取られません。
- **封印の無効化。** `rdc config seal off`は設定を封印しないままにし、`rdc config seal on`は再び封印し、`rdc config seal status`は状態を表示します。
- **キーリングの鍵が失われた場合**(たとえばLinuxカーネルキーリングを空にする再起動の後)、CLIはストアから設定を再取得し、新しい鍵で封印して、通知を1回表示します。オフラインでも一覧表示は動作し、シークレットの読み取りでは`rdc vault refresh`が案内されます。保存済みのAPIトークンは鍵の喪失後は読み取れないため、`rdc auth login`を実行してください。
- **`REDIACC_SECRET_STORE=file`は封印を無効にします。** 鍵が設定の隣に平文で置かれることになるため、書き込みは通知付きで封印なしのまま続行され、`rdc config seal on`は失敗します。
- **ストアの無効化**(`rdc vault disable`または`--local`)は設定の封印を解除し、キーリングのエントリを削除します。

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
