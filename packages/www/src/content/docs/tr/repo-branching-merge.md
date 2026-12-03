---
title: "Commit'leri birleştirme ve temizleme"
description: "Canlı bir depoyu değiştirmeden bir fork'u veya commit'i başka birine birleştirin, ardından erişilemeyen commit'leri toplayın ve referansları denetleyin."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: tr
sourceHash: "2712f21cf0a059ec"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Commit'leri birleştirme ve temizleme

`rdc repo merge`, bir kaynak commit'i veya fork'u bir hedef çalışma fork'una getirir. Sonuç bir kopyada oluşturulur ve yerine takılır; bu yüzden yarıda kesilen bir birleştirme özgün hedefi bozulmadan bırakır. `rdc repo gc` ve `rdc repo admin fsck` commit deposunu düzenli tutar. Commit'lerin ve dalların arkasındaki model için bkz. [Git benzeri dallanma](/en/docs/repo-branching).

## Birleştirme

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Seçenek | Açıklama |
|---|---|
| `--from <source>` | Kaynak commit veya fork. Zorunlu |
| `--force` | Önce bağlı veya çalışan bir hedefi kapatır, sonra birleştirir. Onsuz böyle bir hedef reddedilir |
| `--resolve <ours\|theirs>` | Dosya başına üç yönlü birleştirme. Her iki tarafta da değişen dosyalar hedefin sürümünü (`ours`) korur ya da kaynağınkini (`theirs`) alır |
| `--base <guid>` | Üç yönlü birleştirme için ortak ata. Varsayılan olarak kaynak commit'in üst öğesi veya hedefin mevcut commit'idir |

`--resolve` olmadan birleştirme kaynak imajın tamamını alır; böylece hedef kaynak olur. `--resolve` ile yalnızca bir tarafta değişen dosyalar o taraftan alınır ve her iki tarafta değişen dosyalar bayrağı izler. Çakışan yollar bildirilir:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Çözümleme tüm dosyalar üzerinde çalışır. Satır düzeyinde parçalar veya çakışma işaretleri üretmez.

## Erişilemeyen commit'leri toplama

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Bir commit, bir dal ucu veya `HEAD` ona üst zincir üzerinden ulaştığında erişilebilirdir. `gc`, makinedeki hiçbir referansın ulaşmadığı commit'leri listeler ve yalnızca `--apply` ile siler. Bağlı bir commit veya bir çalışma fork'u asla toplanmaz.

## Referansları denetleme

```bash
rdc repo admin fsck -m server-1
```

`fsck` salt okunurdur. Sarkan referansları (makinede bulunmayan bir commit'e işaret eden bir dal veya `HEAD`) ve yetim commit'leri (hiçbir referansın ulaşmadığı commit'ler) bildirir. Yetimleri `rdc repo gc --apply` ile geri kazanın.

## İlgili sayfalar

- [Git benzeri dallanma](/en/docs/repo-branching)
- [rdc repo diff](/en/docs/repo-diff)
