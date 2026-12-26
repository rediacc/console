---
title: "対応システムとチェックポイントの制限"
description: "対応するオペレーティングシステムとカーネルの要件。"
category: "Reference"
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: ja
sourceHash: "a19b6b4d82c5a57e"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# 対応システムとチェックポイントの制限

リモートマシンは、CIでテストされた以下のシステムのいずれかと、**6.1以降**のカーネルで動作している必要があります。古いカーネルは、セットアップ時に明確なエラーで拒否されます。一覧は、[要件](/ja/docs/requirements)と一致しています。

## 対応するオペレーティングシステム

| OS | 最小バージョン | 既定のカーネル |
|---|---|---|
| Ubuntu | 24.04 LTS（推奨） | 6.8 |
| Debian | 13（Trixie） | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4以降 |
| Oracle Linux | 10（UEK） | UEK 7以降 |

カーネル6.1には、大きなデータストアで重要になるストレージの改善が含まれており、リポジトリを分離するネットワークの分離にも必要です。Rocky Linux 10とRHEL 10は、標準のカーネルにRediaccが必要とするストレージモジュールが含まれていないため、サポートされません。Oracle Linux 10は、Unbreakable Enterprise Kernelにそれが含まれているため、動作します。

5つのシステムはすべて、cgroups v2を含め、Rediaccが必要とするカーネル機能を提供します。Landlockは必須です。サンドボックスのチェックでLandlockが利用可能と報告されない場合、Rediaccは、リポジトリキーのシェルと転送を拒否します。4つのシステムでは、Landlockが既定で有効です。Oracle Linux 10では、ブート時の`lsm=`のリストに追加する必要があります。[要件](/ja/docs/requirements)を参照してください。

## チェックポイントとリストアの制限

`--checkpoint`はこのバージョンでは受け付けられません。アプリはディスクから起動します。それがアプリにとって何を意味するかは、[ライブマイグレーションのルール](/ja/docs/rules-of-rediacc-criu)で説明しています。

## 関連ページ

- [要件](/ja/docs/requirements)
- [制限とクォータ](/ja/docs/limits)
