---
title: "Makineden Makineye Kopyalar"
description: "Bir depoyu başka bir makineye gönderin, geri çekin, bir gönderimin bıraktıklarını listeleyin ve bir depoyu makineler arasında taşıyın."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: tr
sourceHash: "5dd0a8dd9f858783"
sourceCommit: "bbb25e931145d48e56ff90f5c1510e65aa8847a5"
---

# Makineden Makineye Kopyalar

`rdc repo push` ve `rdc repo pull`, yapılandırmada zaten bulunan iki makine arasında şifreli bir depoyu SSH üzerinden kopyalar. Kopyalamanın kendisinde hesap sunucusu veya bulut depolama devreye girmez. Her iki komut da geçerli bir depo lisansı gerektirir ve Ücretsiz Lisans yeterlidir ([Her işlemin ihtiyaç duyduğu](/tr/docs/subscription-licensing-operations)). Belirli bir zamana ait geçmiş için bunun yerine [anlık görüntüleri](/tr/docs/backup-restore-snapshots) kullanın.

Her komut, bir referansla (`name`, `name:tag` veya `name@machine`) adreslenen tek bir depo üzerinde çalışır. Tüm depoları kapsayan bir biçim yoktur.

## Gönderme

```bash
rdc repo push my-app --to server-1
```

İmaj aynı GUID ile kopyalanır; bu bir yedek veya taşımadır, fork değildir. Bağımsız bir kopya için önce `rdc repo fork` çalıştırın ve fork'u gönderin. İlk gönderim imajın tamamını taşır. Sonraki gönderimler, korunan bir temel imaja göre yalnızca değişen blokları gönderir ve bayrak gerektirmez. Kopya çalışan bir depo olarak değil, yedek yapıtı olarak iner. Onu çalışan bir depoya şöyle dönüştürün:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Seçenek | Etki |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Hedef. Bir depolama adı reddedilir |
| `--provision <provider>` | Hedef yoksa bir bulut sağlayıcı üzerinden oluşturur |
| `--checkpoint` | Bu sürümde kabul edilmiyor. Uygulama kendi diskinden başlar |
| `--force` | Mevcut bir yedeğin üzerine yazar |
| `--bwlimit <limit>` | `10M` gibi aktarım sınırı |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Temel imajı veya blok farkı stratejisini açıkça seçer |

## Çekme

```bash
rdc repo pull my-app --from server-1 --up
```

1. Depo bağlıysa bağlantısını kesin. Pull, dizin tabanlı olanlar dışında bağlı bir deponun üzerine yazmayı reddeder.
2. Pull'u çalıştırın. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` ve `--strategy` push ile aynıdır.
3. Aynı komutta bağlayıp dağıtmak için `--up` verin ya da sonrasında `rdc repo up` çalıştırın.

## Bir gönderimin bıraktıklarını görme

```bash
rdc repo list --machine server-1
```

Kopya kendi adı altında görünür. Ham bir GUID'li ikinci satır, bir sonraki gönderimi artımlı yapan korunan temeldir. `rdc backup list --machine <machine>` yalnızca zamanlanmış çalıştırmaların `hot/` ve `cold/` klasörlerini okur; bu yüzden gönderilmiş bir kopyayı göstermez.

## Taşıma

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Taşıma iki aşamada aktarır: depo çalışırken toplu bir kopya ve fark için kısa bir durdurma. Depoyu taşır; bu yüzden kaynak imajlar sonradan silinir. Onları korumak için `--keep-source` verin. Push kaynağa dokunmaz.

| Seçenek | Etki |
|--------|--------|
| `--provision <provider>` | Hedefi `hetzner` veya `linode` gibi bir sağlayıcı üzerinden oluşturur |
| `--checkpoint` | Bu sürümde kabul edilmiyor. Uygulama kendi diskinden başlar |
| `--skip-dns` | DNS kayıtlarının güncellenmesini atlar |
| `--bwlimit`, `--delta-base`, `--strategy` | Push ile aynı |

## İlgili sayfalar

- [Yedekleme ve Geri Yükleme](/en/docs/backup-restore)
- [Yedek İndirme](/en/docs/backup-download)
- [Depolar](/en/docs/repositories)
