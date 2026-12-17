---
title: "İzleme"
description: "Makine sağlığını, depo sağlığını, konteynerleri, servisleri ve depolamayı denetleyin ve CLI'dan tanılama çalıştırın."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: tr
sourceHash: "a9d0d8c631051be2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# İzleme

CLI; bir makinenin, depolarının, konteynerlerinin ve servislerinin ve yerel ortamın sağlığını bildirir. Her denetim salt okunurdur ve bir çıkış kodu döndürür; bu yüzden aynı komutlar elle ve CI'da çalışır.

## Makine sağlığı

```bash
rdc machine health server-1
```

Rapor; sistem kaynaklarını, konteynerleri, systemd servislerini, disk sağlığını, depo bağlamalarını ve kullanımını, yedekleri, lisansları, eski Rediacc ajanı süreçlerini, depo sağlığını ve vekil sunucu sertifikalarını kapsar. Her bulgunun bir kodu, bir önem derecesi (`info`, `warning`, `error` veya `critical`), bir konusu ve bir ayrıntısı vardır. Güvenli bir düzeltmesi olan bulgular ayrıca bir `fix` taşır.

| Çıkış kodu | Anlamı |
|---|---|
| `0` | Bulgu yok |
| `1` | Uyarı |
| `2` | Hata |
| `3` | Kritik: arızalı bir disk veya yeniden başlatma döngüsündeki bir konteyner ya da servis |

`findings` ve depo başına bir `repo_health` girdisi dahil tam rapor için `--output json` ekleyin.

Sona ermesine 21 günden az kalan sertifikalar `cert.expiry.near` bulgusu üretir (bir uyarı, 7 günden azda hata). Vekil sunucu 30 gün önceden yeniler; bu yüzden bir uyarı, yenilemenin günlerdir başarısız olduğu anlamına gelir. `acme.challenge.cname-shared`, yenilemelerin çakışmasına yol açan DNS kayıtlarını işaretler. İkisi de [onarım](/en/docs/monitoring-repair) ile düzeltilir.

## Depo sağlığı

Bir Rediaccfile bir `health()` işlevi tanımlayabilir: çıkış `0` tamam, `1` uyarı ve `2` hata anlamına gelir ([Servisler](/en/docs/services)).

```bash
rdc repo health my-app@server-1
```

`health()` denetimi olmayan bir depo **no check** yazdırır ve `0` ile çıkar; asla sağlıklı olarak bildirilmez. Zaman aşımına uğrayan, sonlandırılan veya makineye ulaşamayan bir denetim hatadır. `rdc machine health`, bağlı her deponun denetimini çalıştırır ve en kötü düzeyi kendi çıkış koduna katar.

## Konteynerler, servisler ve depolar

`rdc machine status` görünüm başına bir bayrak alır. Her görünüm `--output json` kabul eder.

| Komut | Gösterir |
|---|---|
| `rdc machine status server-1` | Ana makine, bellek, disk, veri deposu ve depo başına genel bakış |
| `rdc machine status server-1 --containers` | Konteyner durumu, sağlığı, CPU, bellek ve sahibi olan depo |
| `rdc machine status server-1 --services` | systemd birimleri, durum ve yeniden başlatma sayıları |
| `rdc machine status server-1 --repositories` | Boyut, bağlama durumu, Docker daemon'u, konteynerler ve disk kullanımı |

`--health-check` etkin konteyner denetimleri ekler. `--stability-check`, başarısız birimleri ve 3'ten fazla yeniden başlatması olan birimleri işaretler. `--search <text>`, depoları ada veya bağlama yoluna göre filtreler.

## Depolama sağlığı

`rdc machine status server-1 --storage-health`, depo başına kotayı, ayırmayı, benzersiz ve paylaşılan veriyi ve geri kazanılabilir alanı, ayrıca bir havuz özetini bildirir. Bkz. [Depolama sağlığı ve scrub](/en/docs/monitoring-storage).

## Onarım

`rdc machine repair`, sağlık bulguları için güvenli düzeltmeleri uygular ve yeniden denetler. Sınıflar, bakım pencereleri, depo onarımı ve ACME çapası [Onarım](/en/docs/monitoring-repair) sayfasındadır.

## Tanılama

```bash
rdc doctor
```

`rdc doctor`, CLI'ı, Node.js'i, Rediacc ajanını, Docker'ı, etkin yapılandırmayı, SSH anahtarını ve yerel sanal makine desteğini denetler. Her denetim OK, Warning veya Error bildirir ve çıkış kodu buna göre `0`, `1` veya `2`'dir. Bir şey başarısız olduğunda önce bunu çalıştırın.

## Dağıtımlar sırasında servis hazırlığı

`repo up` sırasında, Docker'ın sağlıklı bildirdiği servislere hemen güvenilir. Diğer HTTP servisleri en fazla 15 saniye TCP üzerinden yoklanır. Yavaş başlayan servislerdeki bir [Docker sağlık denetimi](https://docs.docker.com/reference/dockerfile/#healthcheck), dağıtımlara net bir hazır sinyali verir.

## İlgili sayfalar

- [İzleme: onarım](/en/docs/monitoring-repair)
- [İzleme: depolama sağlığı ve scrub](/en/docs/monitoring-storage)
- [Sorun Giderme](/en/docs/troubleshooting)
- [Servisler](/en/docs/services)
- [SIEM entegrasyonu](/en/docs/siem-integration)
