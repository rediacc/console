---
title: "GPU"
description: "CDIデバイスのグラントでリポジトリにGPUへのアクセスを与えます。マシンのGPUの一覧表示、デバイスの付与と取り消し、カードの排他的な予約、WSLでの実行を説明します。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: ja
sourceHash: "caa11265c095095e"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# GPU

リポジトリがGPUを使えるのは、**デバイスのグラント**を通じてだけです。マシンは、GPUを名前付きのデバイスとして公開し、運用担当者が、リポジトリに使ってよい名前を付与します。グラントのないリポジトリにはGPUが割り当てられず、[フォーク](/ja/docs/repositories)は、親にグラントがあっても、グラントのない状態から始まります。

デバイス名は、Docker 25以降で使われるContainer Device Interface（CDI）に従い、`<vendor>/<class>=<device>`の形式です。たとえば、`nvidia.com/gpu=all`です。

## グラントの仕組み

各リポジトリは独自のDockerデーモンで動作し、コンテナーにハードウェアを接続するあらゆる方法を拒否します。そのため、`docker run`へのフラグでGPUに到達することはできません。グラントが、唯一の入り口です。

- グラントは、ちょうど1つのデバイスを指定します。`nvidia.com/gpu=all`は、その名前を許可し、`nvidia.com/gpu=0`は許可しません。
- 次のDockerリクエストから有効になり、デーモンの再起動は不要です。
- 名前のつづりを間違えると、グラントの書き込み時に拒否されます。
- フォークやコピーには、それぞれ別のグラントが必要です。

## マシンをセットアップする

`rdc machine setup <machine>`は、マシンのGPUを検出します。NVIDIAのGPUがある場合、セットアップはNVIDIA Container Toolkitもインストールしてそのデバイスを公開し、ドライバーの変更に追従するよう、セットアップのたびに更新します。

デバイス名：

- NVIDIA：`nvidia.com/gpu=all`と、カードごとに1つの名前。
- ホストにベンダーのソフトウェアがないレンダーノード：`rediacc.io/dri=renderD128`
- AMD：カードごとの`rediacc.io/amd=gpu0`、または`all`。AMDのコンピュートには、コンテナーイメージの中にROCmライブラリが必要です。

## 一覧表示、付与、取り消し

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list`は、各GPUについて、名前、ドライバーのバージョン、メモリ、プラットフォーム（ネイティブまたはWSL）、付与できるすべてのデバイス名、各デバイスを保持しているリポジトリを表示します。完全なインベントリを得るには、`-o json`を追加します。`grant`と`revoke`は、どちらも`--device`の値を変えて、繰り返し指定できます。

グラントの後は、そのリポジトリで`docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L`が動作します。グラントがない場合は拒否され、メッセージには、不足しているグラントが示されます。取り消したデバイスは、すでにそれを保持しているコンテナーに、再起動するまで残ります。

## 排他的なグラント

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

排他的なグラントは、デバイスを1つのリポジトリのために予約します。別のリポジトリがその名前を保持している場合は拒否され、グラントが有効な間は、その名前の以降のグラントが拒否されます。これは予約であり、スケジューラーではないため、グラントされたリポジトリの中のコンテナーは、引き続きカードを共有します。

## RediaccfileでのHostツール

`up()`や`down()`から呼び出される`nvidia-smi`などのホストツールは、同じグラントを使います。グラントがないと、ツールはデバイスがないという理由で失敗し、ジャーナルにグラントのコマンドが示されます。デバイス以外にも必要なものがあるツールには、パスのグラントが必要です。[権限](/ja/docs/services-privileges)を参照してください。

## 拒否され続ける書き方

`docker run --gpus all`、`runtime: nvidia`、`gpus: all`、`deploy.resources.reservations.devices`、生の`/dev/dri`や`/dev/kfd`のデバイス、`/dev`以下のバインド、デバイスcgroupのルールは、グラントの有無に関係なく、すべて拒否されます。代わりに、CDI名を使います（`--device nvidia.com/gpu=all`、composeの`devices:`、または`rediacc.io/dri=renderD128`）。`video`や`render`を指定した`group_add`は受け付けられますが、何も付与しません。

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

WSL2では、WindowsのドライバーがGPUを提供します。マシンはプラットフォームを`wsl`として報告し、セットアップはNVIDIAのデバイスをWSL形式で公開します。Windowsでのドライバーの更新は、次に`rdc machine setup`を実行したときに反映されます。付与、一覧表示、取り消しは、ネイティブのマシンと同じように動作します。

## 関連ページ

- [権限とケーパビリティ](/ja/docs/services-privileges)
- [サービス](/ja/docs/services)
- [リポジトリ](/ja/docs/repositories)
