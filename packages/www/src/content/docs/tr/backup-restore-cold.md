---
title: "Soğuk Anlık Görüntüler"
description: "Depolanan imajın uygulama tutarlı olması için bir deponun dondurma çevresinde durdurulması ve soğuk bir çalıştırmanın neyi reddettiği."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: tr
sourceHash: "2836918c2216fdac"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Soğuk Anlık Görüntüler

Sıcak bir anlık görüntü çökme tutarlıdır: kesinti yok, elektrik kesilmesindeki durum. Çoğu veritabanı ve kuyruk ondan kurtarılır. Soğuk bir anlık görüntü, dondurmadan önce deponun konteynerlerini durdurur; böylece uygulama imajı önce kurtarma yapmadan açar. Soğuk, bu garanti için kısa bir kesinti ister.

```bash
rdc backup snapshot my-app --cold
```

## Soğuk bir çalıştırma ne yapar

Seçilen her depo için:

1. Konteynerlerini Rediaccfile `down()` kancasıyla durdurur.
2. Depoyu diske boşaltır.
3. Konteynerlerin durduğunu doğrular.
4. Deponun anlık, belirli bir ana ait bir kopyasını alır.
5. Konteynerleri yeniden başlatır.

Yükleme, ancak her depo yeniden ayağa kalktıktan sonra başlar. Kesinti, durdurma ve başlatmadır ve depo boyutuyla büyümez; çünkü kopya, boyut ne olursa olsun aynı anda alınır. Çalışan konteyneri olmayan bir depo kesintisiz anlık görüntüye alınır.

Depo başına tipik durdurma ve başlatma: küçük biri için 5-15 sn, önbellekli bir web uygulaması için 20-45 sn, kuyruklu ve posta servisli bir veritabanı için 60-120 sn. Depolar eşzamanlı yeniden başlar; bu yüzden çalıştırmanın duvar saati süresi ana makineye bağlıdır.

## Soğuk bir çalıştırmanın reddettikleri

Soğuk bir çalıştırma sessizce sıcağa düşürülmez.

- **Durmayan konteynerler.** Depo reddedilir. Doğrulayamamak, durmamış sayılır.
- **Okunamayan bir lisans.** Böyle bir depo durdurulmadan atlanır. Hiçbiri okunamıyorsa çalıştırma, hiçbir şey durmadan önce reddedilir.
- **Aynı veri deposunda ikinci bir soğuk çalıştırma.** Meşgul bir kilit onu doğrudan reddeder.

Konteynerler durmuşken bir çalıştırma kesilirse, çıkmadan önce yeniden başlatılırlar; çalıştırma ortadan kalkmışsa makine kurtarma onları yeniden başlatır.

## Sonucu denetleme

Anlık görüntüden sonra `up()` başarısız olursa konteynerler doğrudan yeniden başlatılır ve bir bekçi, yeniden başlatma politikalarından bağımsız olarak çalışana kadar denemeyi sürdürür.

1. `rdc machine status <machine> --containers` çalıştırın ve beklenen kümeyle karşılaştırın.
2. Çalıştırmanın son günlük satırını okuyun: `Cold backup: post-snapshot restart summary`. Boş olmayan bir `failed_repos`, incelenecek depoları adlandırır.

## Çakışan zamanlamalar

Zamanlama aralığından uzun süren bir çalıştırma başka bir çalıştırmayı kuyruğa almaz. Çalıştırma sırasındaki zamanlayıcı tetiklenmeleri alarm veya telafi olmadan düşürülür ve `Persistent=true` bunları yeniden oynatmaz. Beklenenden uzun süredir etkinleşen bir servis için `systemctl show <unit> -p ActiveEnterTimestamp` değerine bakın. Her döngüyü çalıştırmak için `OnCalendar` yerine `OnUnitInactiveSec` kullanın; bu, her çalıştırmayı öncekinin bitişinden sonra başlatır ve günün saatinin kaymasına izin verir.

## Sıcak veya soğuk seçimi

| | Sıcak | Soğuk |
|---|-----|------|
| Tutarlılık | Çökme tutarlı | Uygulama tutarlı |
| Kesinti | Yok | Depo başına durdurma ve başlatma |
| Sıklık | Saatlik veya daha sık | Günlük veya haftalık |

İkisi de aynı parça deposuna yazar ve ikisinin de içerdiği veri bir kez saklanır. Bir depo saatlik sıcak bir stratejide ve haftalık soğuk bir stratejide olabilir. Stratejiler [Zamanlanmış yedekler](/tr/docs/backup-restore-schedules) sayfasındadır.

## İlgili sayfalar

- [Yedek Anlık Görüntüleri](/en/docs/backup-restore-snapshots)
- [Otomatik Başlatma ve Kurtarma](/en/docs/autostart-recovery)
