---
title: "İzleme: Onarım"
description: "Makine ve depo sağlığı bulguları için güvenli düzeltmeleri uygulayın, bir bakım penceresi ayarlayın ve ACME sınama çakışmalarını düzeltin."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: tr
sourceHash: "c839e2225723c3cc"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# İzleme: onarım

`rdc machine health` yalnızca bildirir. `rdc machine repair`, güvenli bir düzeltmesi olan bulgular üzerinde işlem yapar, ardından makineyi yeniden denetler. Her düzeltme önce bulgusunun hâlâ var olduğunu doğrular; bu yüzden ikinci bir çalıştırma yapılacak bir şey bildirmez.

## Onarım çalıştırma

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Nelerin çalışacağını listelemek için `--dry-run` ile çalıştırın.
2. Varsayılan olarak izin verilen düzeltmeleri uygulamak için onsuz çalıştırın.
3. Sondaki yeniden denetimi okuyun. Çıkış kodu, hiçbir şey kalmadığında `0`, uyarılar veya yalnızca operatörün yapabileceği öğeler kaldığında `1`, bir hata ya da kritik bulgu kaldığında veya bir düzeltme başarısız olduğunda `2`'dir. Onarım asla `3` ile çıkmaz.

Her eylem, `rediacc-repair` etiketiyle makine günlüğüne yazılır ve `--output json` çıktısındaki `actions` dizisinde listelenir.

## Düzeltme sınıfları

| Sınıf | Davranış |
|---|---|
| `auto-safe` | Varsayılan olarak çalışır |
| `auto-with-backup` | Yalnızca `--with-backup` ile, başarılı bir anlık görüntüden sonra çalışır; başarısız bir anlık görüntü düzeltmeyi iptal eder |
| `operator-only` | Asla çalışmaz. Komut, elle neyin çalıştırılacağını yazdırır |

Adlandırılmış veriyi silen veya para harcayan her şey `operator-only`'dir.

| Bulgu | Düzeltme |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, ardından durmuş konteynerleri, askıdaki birimleri ve kullanılmayan imajları temizleme |
| `container.unhealthy`, `container.restart-loop` | Konteyneri yeniden başlatma |
| Bir Rediacc servisi hâlâ değiştirilmiş eski bir sürümü çalıştırıyor (kod `.binary.replaced` ile biter) | Etkilenen depo servislerini yeniden başlatma (yalnızca bakım penceresinde) |
| `cert.expiry.near` | Yenilemeyi yeniden denemesi için vekil sunucuyu yeniden başlatma |
| `acme.challenge.cname-shared` | Bir ACME çapa kaydı ekleme (aşağıda) |
| `repo.health.warning`, `repo.health.error` | Deponun `repair()` işlevini çalıştırma |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Çalıştırılacak komut olarak yazdırılır |

SMART hataları, sıcaklık, bellek ve başarısız bir yedek doğrulaması gibi düzeltmesi olmayan bulgular yalnızca bildirilir. Temizleme, Hub kullanıcı ev dizinlerine asla dokunmaz.

## Bakım penceresi

Bazı düzeltmeler yalnızca makinenin, UTC cinsinden `HH:MM-HH:MM` olarak yazılan bakım penceresi içinde çalışır (gece yarısını aşabilir). Penceresi olmayan bir makine bunları kendiliğinden hiç çalıştırmaz.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override`, yalnızca pencerede çalışan düzeltmeleri elle çalıştırır.

## Depo onarımı

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Komut, bir Rediaccfile'ın bildirdiği `repair()` işlevlerini aynı sınıflarla çalıştırır ([Servisler](/tr/docs/services)). Bildirimi olmayan bir `repair()`, `operator-only`'dir ve yalnızca bir istemden sonra ya da `--yes` ile çalışır. Sonrasında sağlık yeniden denetlenir ve çıkış kodu son düzeyi izler: `0` tamam veya denetim yok, `1` uyarı, `2` hata ya da başarısız bir onarım.

## ACME sınama çakışmaları

CNAME olan bir joker DNS kaydı, her `_acme-challenge.<host>` adının onu izlemesine yol açar; bu yüzden sertifika yenilemeleri çakışır. Düzeltme, vekil sunucunun Cloudflare token'ını kullanarak çakışan her ada `rediacc-acme-anchor` değerli bir TXT kaydı ekler, ardından vekil sunucuyu yeniden başlatır. Mevcut kayıtlar asla değiştirilmez. Ayrıca `rdc machine infra push` sırasında da çalışır.

`_acme-challenge.mail.example.com` adının başka bir bölgeye işaret etmesi gibi kasıtlı bir yetki devri için sertifika adını vekil sunucunun `config.env` dosyasındaki `ACME_DELEGATED_NAMES` içine yazın. Listelenen adlara asla çapa eklenmez ve bildirilmez. Kullanılabilir bir Cloudflare token'ı olmadan bir yetki devri, bulguyu `operator-only` bırakır. Denetim bir adı çözemediğinde `acme.challenge.unknown` bulgusunu uyarı olarak bildirir.

## İlgili sayfalar

- [İzleme](/tr/docs/monitoring)
- [Servisler](/tr/docs/services)
- [Depolar](/tr/docs/repositories)
