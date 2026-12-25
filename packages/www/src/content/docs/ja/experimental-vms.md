---
title: "実験的なVM"
description: "rdc opsで、開発とテスト用のローカルVMクラスターを作成します。"
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: ja
sourceHash: "5b77a05c88b42191"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# 実験的なVM

`rdc ops`は、ワークステーション上に、小さな仮想マシンのクラスターを作成します。クラウドプロバイダーは不要で、CIの統合テストと同じインフラを使います。プラットフォームを分離された環境で試す、リポジトリの設定をデバッグする、ローカルでテストを実行する、といった用途に向いています。

## 対応プラットフォーム

| プラットフォーム | バックエンド | 状態 |
|---|---|---|
| Linux x86_64 | KVM（libvirt） | CIでテスト済み |
| macOS Intel | QEMU（HVF） | CIでテスト済み |
| Linux ARM64 | KVM（libvirt） | サポート対象、CIでは未テスト |
| macOS Apple Silicon | QEMU（HVF） | サポート対象、CIでは未テスト |
| Windows | Hyper-V | 計画中 |

KVMのVMはブリッジネットワークを使い、`192.168.111.x`の直接のIPを取得します。macOSでは、QEMUがユーザーモードのネットワークを使い、SSHは転送されたlocalhostのポートを経由します。

## セットアップ

1. 前提条件をインストールします。手動の手順に従うこともできます。

   ```bash
   rdc ops setup
   ```

   Linuxで手動の場合：`sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`を実行し、続けて`sudo systemctl enable --now libvirtd`を実行します。macOSの場合：`brew install qemu cdrtools`

2. 前提条件を確認します。コマンドが、各前提条件の合否を報告します。

   ```bash
   rdc ops check
   ```

## クラスターを作成して使う

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

`rdc ops up`をそのまま実行すると、ブリッジ（ID 1）と2つのワーカー（ID 11と12）が作成されます。`--basic`では、ブリッジと最初のワーカーだけが作成されます。

## `rdc ops up`のオプション

| オプション | 効果 |
|---|---|
| `--basic` | ブリッジとワーカー1つ |
| `--lite` | VMのプロビジョニングを省略し、SSHキーだけを設定します |
| `--force` | 既存のVMを再作成します |
| `--parallel` | VMを並列でプロビジョニングします |
| `--skip-orchestration` | Rediaccのサービスなしで、VMだけを作成します |
| `--backend <kvm\|qemu>` | 検出されたバックエンドを上書きします |
| `--os <name>` | OSイメージ。既定は`ubuntu-24.04`です |
| `--debug` | 詳細な出力 |

## VMのサイズ

ブリッジは、1 CPU、1024 MBのRAM、8 GBのディスクです。ワーカーの既定は、2 CPU、4096 MB、16 GBです。次の変数でワーカーのサイズを上書きできます。

| 変数 | 既定値 | 意味 |
|---|---|---|
| `VM_CPU` | 2 | ワーカーあたりのCPUコア数 |
| `VM_RAM` | 4096 | ワーカーあたりのRAM（MB） |
| `VM_DSK` | 16 | ワーカーあたりのディスク（GB） |
| `VM_NET_BASE` | `192.168.111` | ネットワークのプレフィックス（KVMのみ） |
| `RENET_DATA_DIR` | ホームディレクトリ内の隠しフォルダー | VMのディスクと設定の場所 |

## トラブルシューティング

詳細な出力を得るには、どのコマンドにも`--debug`を追加します。

- **KVMが使えない：** `/dev/kvm`が存在することを確認し、ファームウェアで仮想化を有効にして、`modprobe`で`kvm_intel`または`kvm_amd`を読み込みます。
- **libvirtdが動いていない：** `sudo systemctl enable --now libvirtd`を実行します。
- **macOSでQEMUがない：** `brew install qemu cdrtools`を実行します。
- **VMが起動しない：** VMのディスクを置いているディスク（既定ではホームディレクトリのあるディスク）の空き容量を確認し、`rdc ops check`を実行して、`rdc ops down`と`rdc ops up --force`を実行します。

## 関連ページ

- [要件](/ja/docs/requirements)
- [CLIとサーバーエージェント](/ja/docs/cli-and-server-agent)
- [Kubernetesクラスター](/ja/docs/kubernetes-clusters)
