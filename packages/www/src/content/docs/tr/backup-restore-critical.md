---
title: "Kritik Seviye Yedekler"
description: "Bir günü değil dakikaları kaybetmesi gereken bir depo için koruma hedefi tanımlayın, uygulamayı bir kancayla sessize alın ve hücre boyutunu ayarlayın."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: tr
sourceHash: "ee55e3ed023ec27a"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# Kritik Seviye Yedekler

Bir günü değil dakikaları kaybetmesi gereken bir depo, bir koruma hedefi tanımlar. Bunun üzerine anlık görüntüler kısa aralıklarla çalışır, yalnızca değişen hücreler yüklenir ve hesap hedefi izler.

## Hedef tanımlama

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Deponun ne kadar değiştiğini `rdc backup churn` ile ölçün. Sonuç bir projeksiyon ve bir hücre boyutu önerisi verir.
2. Hedefi tek bir depo için `--repo-rpo <repo>=<duration>` ile ya da stratejinin kapsadığı her depo için `--rpo <duration>` ile tanımlayın (en az `5m`, `none` temizler).
3. Komutun yazdırdığı aylık maliyet tahminini okuyun. Ölçümü olmayan bir depo, `churn` çalıştırılana veya `--no-estimate` verilene kadar reddedilir. `--dry-run` değişikliği yazmadan gösterir.

Hedef bir kayıp penceresidir: bir geri yüklemenin geri getirebileceği son değişiklik ile bir arıza arasındaki süre, yükleme süresi dahil. Hedeften geç biten bir çalıştırma, anlık görüntü başarılı olsa bile bir ıskalamadır. `rdc machine health`, ulaşılan değeri hedefin yanında gösterir.

Değişmeyen bir depo, yeni bir anlık görüntü yerine `unchanged` bir çalıştırma kaydeder. Her çalıştırmanın bir son tarihi vardır; bu yüzden takılan bir çalıştırma sonlandırılır ve ıskalama sayılır. Bir makinenin depoları tek bir çalıştırma yuvasını paylaşır.

## Hedef ıskalama uyarıları

Hedefi olan bir akış, sonraki çalıştırması gecikmişse veya son üç çalıştırması hedefi ıskalamışsa, akış başına 6 saatte en fazla bir kez olmak üzere kendi uyarısını gönderir. Uyarı hedefi, ulaşılan değeri ve nedeni belirtir. Algılama saatlik çalışır; bu yüzden uyarı bir ıskalamadan bir saate kadar geç gelebilir. Hedefi olmayan bir akış günlük özette kalır.

## Yedek öncesi kanca

Bir depo, iki isteğe bağlı Rediaccfile işleviyle uygulamasını dondurma çevresinde sessize alabilir.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Sıcak bir çalıştırmada `backup_prepare` çalışır, dosya sistemi dondurulur ve `backup_finish`, başarısız bir hazırlıktan sonra bile her zaman çalışır. Yükleme yalnızca `backup_finish` döndükten sonra başlar; böylece uygulama yükleme sırasında asla tutulmaz. Her işlev varsayılan olarak 30 saniye sonra zaman aşımına uğrar (en fazla 300) ve bunun ötesinde sonlandırılır. Kancayı kullanan bir anlık görüntü `app-quiesced`, kullanmayan `crash-consistent` olarak kaydedilir. Soğuk bir çalıştırma kancayı hiç kullanmaz.

Kanca depo kodudur ve yedekleme kimlik bilgileri olmadan çalışır. Başarısız olan veya zaman aşımına uğrayan bir kanca kaydedilir ve bildirilir; zaman aşımına uğrayan bir finish, uygulama hâlâ sessizde olabileceği için hemen uyarı verir.

## Hücre boyutu

Varsayılan hücre 4 MiB'tır. Posta deposu gibi küçük, dağınık yazmalardan oluşan bir depo 1 MiB ile çok daha az bayt yükler; büyük, kümelenmiş yazmalar ise daha küçük hücreden kazanç sağlamaz. `rdc backup churn` bir boyut önerir ve `--repo-cell-size mail=1M`, bunu `strategy set` sırasında uygular.

Hücre boyutunu değiştirmek depoyu yeniden tohumlar: her hücre yeniden yüklenir, saklama eski zinciri bırakana kadar canlı olarak ücretlendirilir ve eski ızgaradaki fork'lar tekilleştirmeyi bırakır. Zamanlanmış bir çalıştırma ızgarayı kendiliğinden asla değiştirmez. İmajı 262.144'ten fazla hücreye bölecek bir boyut reddedilir.

## İlgili sayfalar

- [Saklama ve depolama](/tr/docs/backup-restore-retention)
- [Zamanlanmış yedekler](/tr/docs/backup-restore-schedules)
- [Doğrulama ve onarım](/tr/docs/backup-restore-verify)
