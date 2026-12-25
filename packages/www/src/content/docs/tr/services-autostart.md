---
title: "Açılışta otomatik başlatma"
description: "Bir makine açıldığında depoları bağlayın ve servislerini otomatik başlatın."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: tr
sourceHash: "9bc1fad33a3b86cb"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Açılışta otomatik başlatma

Otomatik başlatma olmadan, bir makine yeniden başladıktan sonra depolar elle bağlanmalı ve başlatılmalıdır. Otomatik başlatma etkinse makine açılışta depoyu bağlar, Docker daemon'unu başlatır ve `up()` çalıştırır. Kapanışta `down()` çalıştırır, daemon'ları durdurur ve şifreli birimleri kapatır.

Otomatik başlatmayı etkinleştirmek, makinenin diskinde deponun bir anahtar dosyasını saklar. Makinede root erişimi olan herkes bundan sonra depoyu disk anahtarı olmadan bağlayabilir. Önce bunu tehdit modelinizle tartın.

## Etkinleştirme ve devre dışı bırakma

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Otomatik başlatma açıkken disk anahtarı çalışmaya devam eder. Devre dışı bırakmak saklanan anahtarı kaldırır.

## Makineler arası aktarımdan sonra

`repo push`, `repo pull` veya bir taşımadan sonra yeni makinedeki anahtar dosyası artık eşleşmez. Otomatik başlatma etkinse `rdc repo up` bunu algılar ve anahtar dosyasını yeniden üretir; `Refreshing keyfile credential for <guid>` yazdırır. Disk anahtarı asla değişmez. Otomatik başlatma kapalıyken denetim atlanır ve bir başarısızlık dağıtımı engellemez.

## Açılıştan sonra kurtarma

Periyodik bir uzlaştırıcı, açılıştan sonra düşen depoları kurtarır. Bkz. [Otomatik başlatma ve kurtarma](/en/docs/autostart-recovery).

## İlgili sayfalar

- [Servisler](/en/docs/services)
- [Otomatik başlatma ve kurtarma](/en/docs/autostart-recovery)
- [Depolar](/en/docs/repositories)
