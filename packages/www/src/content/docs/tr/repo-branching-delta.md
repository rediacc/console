---
title: "Delta push ve pull"
description: "İki uçta da bulunan değiştirilemez bir tabanı kullanarak, bir deponun yalnızca değişen bloklarını makineler arasında aktarın."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: tr
sourceHash: "1631dbc469c9833a"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Delta push ve pull

Aynı değiştirilemez taban iki makinede de bulunduğunda `rdc repo push` ve `rdc repo pull`, şifreli imajın tamamı yerine yalnızca değişen blokları taşır. Birkaç bloğu değişmiş 1 GB'lık bir depo megabaytlarla aktarılır.

## Otomatik delta

Normal durumda bayrak gerekmez. Tam bir push'tan sonra CLI, gönderilen imajı iki makinede de değiştirilemez bir taban olarak tutar ve kaydeder. O deponun sonraki push'u yalnızca deltayı gönderir.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Mevcut bir fork'un tam yeniden push'u, imajın tamamının yerini aldığı için `--force` gerektirir.

## Bir tabanı sabitleme

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b9d8e
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b9d8e
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>`, her iki makinede de var olan değiştirilemez bir commit'i adlandırır. İki uçta aynı olmalıdır; bunu bir commit veya `--immutable` bir fork garanti eder.
- `--strategy <auto|physical|shared>`, değişen blokların nasıl algılanacağını denetler. `auto` hemen hemen her durumda doğrudur.
- `pull --force`, mevcut bir yerel deponun üzerine yazar.

## Sınırlar

- Delta aktarımı yalnızca makineler arasında çalışır. Bulut nesne depolamasına push her zaman imajın tamamını gönderir.
- Taban her iki makinede de bulunmalı ve bayt bayt aynı olmalıdır.

Uygulamalı bir çalıştırma için [delta aktarım eğitimine](/en/docs/tutorial-delta-transfer) bakın.

## İlgili sayfalar

- [Git benzeri dallanma](/en/docs/repo-branching)
- [Bir depoyu taşıma](/en/docs/repositories-migrate)
