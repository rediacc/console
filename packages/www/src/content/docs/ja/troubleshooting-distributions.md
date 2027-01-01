---
title: "トラブルシューティング：ディストリビューション"
description: "対応するサーバーのオペレーティングシステムでの、SELinuxとAppArmorの拒否、パッケージマネージャーのエラー、カーネルモジュールが見つからない問題の対処。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: ja
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# トラブルシューティング：ディストリビューション

対応するサーバーのオペレーティングシステムは、Ubuntu 24.04、Debian 13、Fedora 43、openSUSE Leap 16.0、Oracle Linux 10です（[要件](/ja/docs/requirements)）。セキュリティポリシーとパッケージマネージャーが異なります。ほとんどのセットアップは、そのまま動作します。以下は、例外となるケースです。

## SELinuxの拒否

Fedora 43とOracle Linux 10は、SELinuxをenforcingモードで実行します。セットアップは、独自のポリシーをインストールしません。セットアップがアクセスの拒否で失敗した場合は、監査ログで確認します。

```bash
sudo ausearch -m AVC -ts recent | head -40
```

拒否がファイルパスを示している場合は、SELinuxを無効にするのではなく、`restorecon -v /path`でラベルを付け直します。SELinuxが原因かどうかを一時的に切り分けるには、`sudo setenforce 0`を実行し、ラベルの修正が効いたら、`sudo setenforce 1`に戻します。

## AppArmorの拒否

Ubuntu 24.04とopenSUSE Leap 16.0は、AppArmorを実行します。コンテナーがブロックされた場合は、拒否を探します。

```bash
dmesg | grep -i apparmor
sudo aa-status
```

プロファイルによってブロックされるサービスは、composeファイルで`security_opt: [apparmor=unconfined]`を指定できます。その場合、サービスはこの保護なしで動作するため、ほかに解決できる方法がない場合にだけ指定してください。[Rediaccのルール](/ja/docs/rules-of-rediacc)を参照してください。

## パッケージマネージャーのエラー

| OS | エラー | 対処 |
|---|---|---|
| Ubuntu、Debian | `File has unexpected size ... Mirror sync in progress?` | キャッシュが一時的に遅れています。約15秒後に、`apt-get update`を再試行します |
| Fedora、Oracle Linux | `nothing provides rediacc-cli` | リポジトリのメタデータが古くなっています。`sudo dnf clean all && sudo dnf makecache`を実行します |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | `sudo zypper refresh rediacc`を一度実行します |

## カーネルモジュールが不足している

RHEL 10、Rocky Linux 10、AlmaLinux 10では、`rdc machine setup`が`failed to load`と`module`を含むメッセージを出して停止します。Rediaccがストレージに必要とするカーネルモジュールがありません。

標準のRHEL 10のカーネルには、このモジュールが含まれていません。これはディストリビューションの判断であり、Rediaccの不具合ではありません。代わりにOracle Linux 10を使ってください。既定のUnbreakable Enterprise Kernelには、このモジュールが含まれています。[要件](/ja/docs/requirements)を参照してください。

## 関連ページ

- [トラブルシューティング](/ja/docs/troubleshooting)
- [要件](/ja/docs/requirements)
