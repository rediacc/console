---
title: "差異推送與拉取"
description: "利用兩端都存在的不可變基底，在機器之間只傳輸儲存庫中變更過的區塊。"
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: zh-Hant
sourceHash: "d8c930220364651e"
---

# 差異推送與拉取

當兩台機器上存在相同的不可變基底時，`rdc repo push` 和 `rdc repo pull` 只搬移變更過的區塊，而不是整個加密映像檔。一個 1 GB、只有少數區塊變更的儲存庫，只需傳輸數 MB。

## 自動差異傳輸

一般情況下不需要任何旗標。完整推送之後，CLI 會在兩台機器上將推送的映像檔保留為不可變基底，並加以記錄。下次推送該儲存庫時，只傳送差異部分。

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

要對現有分叉重新執行完整推送，需要 `--force`，因為這會取代整個映像檔。

## 指定基底

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` 指定一個兩台機器上都存在的不可變提交。兩端必須完全相同，提交或 `--immutable` 分叉可保證這一點。
- `--strategy <auto|physical|shared>` 控制偵測變更區塊的方式。幾乎所有情況下 `auto` 都是正確選擇。
- `pull --force` 會覆寫現有的本機儲存庫。

## 限制

- 差異傳輸只能在機器之間進行。推送到雲端物件儲存空間時，一律傳送完整映像檔。
- 兩台機器上都必須有基底，且內容逐位元組相同。

完整示範請參閱[差異傳輸教學](/zh-Hant/docs/tutorial-delta-transfer)。

## 相關內容

- [類 Git 分支管理](/zh-Hant/docs/repo-branching)
- [遷移儲存庫](/zh-Hant/docs/repositories-migrate)
