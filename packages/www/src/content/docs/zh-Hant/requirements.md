---
title: 系統需求
description: 執行 Rediacc 支援的工作站與伺服器平台。
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: zh-Hant
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# 系統需求

需要用到兩台機器：一台執行 `rdc` CLI 的工作站，以及一台或多台存放儲存庫的伺服器。工作站透過 SSH 操作伺服器，因此兩端的需求不同。

## 工作站

| 平台 | 最低需求 |
|----------|---------|
| macOS | 12（Monterey），Intel 或 Apple Silicon |
| Linux x86_64 | glibc 2.31 以上（Ubuntu 20.04、Debian 11、Fedora 34 或更新版本） |
| Windows | 10，透過 PowerShell 安裝程式 |

工作站還需要一組 SSH 金鑰配對，以及能以網路連到每台伺服器的 SSH 連接埠（預設 22）。Alpine 3.19+ 與 Arch Linux 也可以安裝 CLI，但不能作為伺服器。請參閱[安裝](/zh-Hant/docs/installation)。

## 伺服器

伺服器以 root 執行 Rediacc 代理程式。它讓每個儲存庫保持加密，並為每個儲存庫提供各自隔離的 Docker 常駐程式。哪個工具在哪裡執行，請參閱 [CLI 與伺服器代理程式](/zh-Hant/docs/cli-and-server-agent)。

### 支援的作業系統

每個 pull request 都會測試以下五個發行版，也只支援這五個。它們都在 `x86_64` 上執行。

| 作業系統 | 版本 | 核心 | 強制存取控制 |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS（建議） | 6.8 | AppArmor |
| Debian | 13 | 6.12 | 可使用 AppArmor |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10，搭配 UEK | UEK | SELinux enforcing |

其他使用 systemd 且裝有 Docker 的發行版也許可以運作，但可能在升級時毫無預警地故障。

Rediacc 的加密儲存空間需要一個核心儲存模組，而原廠 RHEL 10 核心並未附帶，因此 Rocky Linux 10、AlmaLinux 10 與 RHEL 10 不能作為伺服器。Oracle Linux 10 可以，因為它的 Unbreakable Enterprise Kernel（UEK）內含此模組。

### Oracle Linux 10：啟用 Landlock

Landlock 已編譯進 UEK，但不在預設開機清單中，而儲存庫 shell 與傳輸需要它。請將它加入，然後重新開機：

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### 安全政策

建置過程不會安裝自訂的 SELinux 政策或 AppArmor 設定檔。在每個支援的作業系統上，儲存庫容器都在主機的預設容器政策下執行。只有當服務的 compose 檔案寫明 `security_opt: [apparmor=unconfined]` 時，該服務才會脫離 AppArmor 設定檔。需要更嚴格容器限制的主機，必須在部署前自行設定。建置期間遭拒的情況，請參閱 [Rediacc 規則](/zh-Hant/docs/rules-of-rediacc)與[疑難排解](/zh-Hant/docs/troubleshooting)。

### 帳戶與資源

- 具有 `sudo` 權限的使用者，最好免密碼
- 工作站的公開金鑰位於 `~/.ssh/authorized_keys`
- 至少 20 GB 的可用磁碟空間，較大的工作負載需要更多
- 可存取網際網路以拉取 Docker 映像檔，或使用私有登錄庫

### 由建置流程安裝

`rdc machine setup` 會安裝 Docker、containerd、磁碟加密工具與 Rediacc 代理程式。這些都不需要手動安裝。使用 `--offline` 時，Docker 及其工具必須已經存在。

**超過一台機器。** 一台伺服器就足以開始。要擴充到更多機器，最多有四個步驟，每一步都可自行選用：

1. **一台伺服器。** `rdc machine setup` 在伺服器自己的磁碟上建立本機資料儲存區。請參閱[資料儲存區](/zh-Hant/docs/setup-datastore)。
2. **多台伺服器。** `rdc repo push <repo> --to <machine>` 將儲存庫複製到另一台伺服器，`rdc repo migrate <repo> --to <machine>` 則將它移到另一台伺服器，只需短暫停機。請參閱[機器對機器複製](/zh-Hant/docs/backup-restore-machine-copy)與[遷移儲存庫](/zh-Hant/docs/repositories-migrate)。
3. **共用儲存空間。** 位於外部 Ceph 叢集上的資料儲存區，會把資料分散到許多磁碟與機器上。同一時間由一台機器持有，`rdc datastore attach <datastore> --to <machine>` 可將它移到另一台，因此故障機器的儲存空間可以被接手（`--force` 會隔離未正常交出的持有者）。請參閱[使用 Ceph 作為共用儲存空間](/zh-Hant/docs/setup-datastore#use-ceph-for-shared-storage)。
4. **叢集。** `rdc cluster create` 建立 Kubernetes（k3s）叢集。當其磁碟區位於 Ceph 上時，`rdc cluster fork` 與 `rdc cluster migrate` 可將整個執行中的叢集複製或移動到同一 Ceph 儲存空間上的其他機器。請參閱 [Kubernetes](/zh-Hant/docs/kubernetes) 與 [Kubernetes 叢集](/zh-Hant/docs/kubernetes-clusters)。

每個叢集節點算作一台機器。請參閱[機器與叢集](/zh-Hant/docs/subscription-licensing-slots#clusters)。

## 本機虛擬機器

用 `rdc ops` 在本機測試部署，Linux 需要 KVM，macOS 需要 QEMU。請參閱[實驗用虛擬機器](/zh-Hant/docs/experimental-vms)。

## 相關內容

- [安裝](/zh-Hant/docs/installation)
- [機器建置](/zh-Hant/docs/setup)
- [快速入門](/zh-Hant/docs/quick-start)
- 方案的機器上限請參閱[限制與配額](/zh-Hant/docs/limits)與[訂閱與授權](/zh-Hant/docs/subscription-licensing)
