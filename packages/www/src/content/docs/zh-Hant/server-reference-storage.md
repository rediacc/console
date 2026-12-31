---
title: "伺服器參考：儲存空間"
description: "伺服器上的資料儲存區後端：本機磁碟或 Ceph、兩者上分叉的成本，以及叢集節點的部署指令。"
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: zh-Hant
sourceHash: "fbbb0debae14fc8c"
---

# 伺服器參考：儲存空間

資料儲存區存放一台機器的儲存庫。它可以是本機的（位於機器自己的磁碟上，為預設值），或由外部 Ceph 叢集提供。後端在建立資料儲存區時選定。儲存庫指令在兩者上的行為相同。指令總覽請參閱[伺服器參考：指令](/zh-Hant/docs/server-reference-commands)。

## 初始化資料儲存區

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

選項，以及移動與停用指令，請參閱[資料儲存區](/zh-Hant/docs/setup-datastore)。

## 分叉有何不同

- **本機：** 每個儲存庫以 `rdc repo fork` 各自分叉。
- **Ceph：** 儲存庫以相同方式分叉，也可以用 `rdc datastore fork {datastore} --tag {tag}` 一次分叉整個資料儲存區。

在兩者上，分叉都與來源共用未變更的資料，因此不論大小，幾秒內即可就緒，只有在內容變更時才占用額外的磁碟空間。此模型請參閱[架構](/zh-Hant/docs/architecture)。

在兩種後端上，每個儲存庫都以各自的金鑰加密。其下方的 Ceph 磁碟區不會再加密一次。Ceph 後端的節點記憶體依循 Ceph 叢集本身的調校。第二台機器可以以唯讀方式連接同一個資料儲存區，適合以讀取為主的水平擴充。

## openSUSE Leap 上的 Ceph 套件

在 openSUSE Leap 16.0 上，Rediacc 會從上游 OBS 套件庫安裝固定版本的 `ceph-common` 與 `cephadm` 組建。OBS 只保留最新的組建，因此 OBS 重新組建時，固定的版本就會消失。若要從副本安裝，請在 `/etc/rediacc/ceph-zypper-mirror` 的第一行放一個 URL：

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

鏡像站必須原封不動地提供 OBS 套件庫，因為簽章檢查保持開啟。重新簽署的套件庫會被拒絕。`REDIACC_CEPH_ZYPPER_MIRROR` 環境變數會覆寫該檔案，無效的值會被忽略並寫入一行紀錄。

## 叢集節點

叢集節點上不需要輸入任何指令。`rdc repo up` 會將儲存庫 `manifests/` 資料夾中的檔案套用到其命名空間。若要使用 `kubectl`，請在工作站上搭配叢集的 kubeconfig 執行：

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

使用者工作流程請參閱 [Kubernetes](/zh-Hant/docs/kubernetes)，由 `rdc cluster` 與儲存庫指令驅動。

## 相關內容

- [伺服器參考](/zh-Hant/docs/server-reference)
- [Kubernetes 平台](/zh-Hant/docs/kubernetes-platform)
- [機器建置](/zh-Hant/docs/setup)
