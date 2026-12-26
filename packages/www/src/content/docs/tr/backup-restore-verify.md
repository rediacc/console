---
title: "Yedekleri Doğrulama ve Onarma"
description: "Anlık görüntülerin geri yüklendiğini denetleyin, disk anahtarının çalıştığını kanıtlayın, hasarlı parçaları onarın, kalanı kurtarın ve hata uyarılarını okuyun."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: tr
sourceHash: "c85e91efbd4a61a6"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Yedekleri Doğrulama ve Onarma

Yüklenmiş bir anlık görüntü henüz geri yüklenen bir anlık görüntü değildir. Her anlık görüntü bir doğrulama durumu taşır ve aşağıdaki denetimler onu ilerletir.

| Durum | Neyle ayarlanır | Neyi kanıtlar |
|-------|--------|--------|
| `unverified` | Her yeni anlık görüntü | Henüz hiçbir şeyi |
| `verified` | Çalıştırma sonrası örnek denetim, `--deep` veya temiz bir `--store` geçişi | Çapa veya saklanan parçalar özetleriyle eşleşir |
| `proven` | `rdc backup check` veya `--restore-test` | Disk anahtarı gerçek içeriği açar |
| `failed` | Sorun bulan herhangi bir denetim | Güvenilmemelidir |

`failed` bir anlık görüntü, aynı veriyi okuyan bir denetim geçene kadar başarısız kalır. Saklama ayrıca her akışın en yeni `verified` ve en yeni `proven` anlık görüntüsünü korur ve ikisinden birinin silinmesi reddedilir.

## Denetim çalıştırma

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep`, makinedeki her hücreyi yeniden özetler.
- `--store`, sunucunun saklanan her parçayı yeniden özetlemesini sağlar ve eksik ya da bozuk olanları adlandırır. Parçaları paylaştıkları için depoyu fork'ları ve diğer makinelerdeki kopyalarıyla birlikte kapsar.
- `--restore-test`, çapanın anlık görüntüsünü yedek deposundan geçici bir adla geri yükler, karşılaştırır ve kopyayı siler. Kaynakta boş alan yoksa `--restore-to <machine>` bunu başka yerde çalıştırır.
- `rdc backup check`, bu deponun kendi makinesinden alınmış en yeni anlık görüntüsünü alır, listesini disk anahtarıyla açar ve bir dosyayı geçici bir dizine geri yükler. Bir fork'u `name:tag` olarak denetleyin. `--path <file>` dosyayı seçer. Saklanan listesi olmayan bir anlık görüntü `proven` olmaz.

İlk üçü birleştirilemez. Zamanlanmış birimler disk anahtarı tutmaz; bu yüzden `check` ve `--restore-test` CLI'dan çalışır. Her ay bir `check` ve her üç ayda bir `--restore-test` makul bir sıklıktır.

## Zamanlanmış doğrulama

`rdc backup schedule`, her çalıştırmadan sonra rastgele hücrelerin örnek denetimini ve her çalıştırmada bir depoyu tamamen doğrulayan, hepsini sırayla dolaşan günlük bir zamanlayıcı ekler. Bir stratejinin `verify` bloğu bunu ayarlar.

## Geri yüklemeyi her makinede kanıtlama

Hiç gidip gelmemiş bir makine yedeklenmiş sayılmaz.

1. `rdc backup snapshot my-app` çalıştırın.
2. `rdc backup manifests my-app -o json` ile doğrulayın.
3. `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>` çalıştırın.
4. Kopyayı karşılaştırın, ardından `rdc repo delete my-app-drill --yes` çalıştırın.

Canlı depoya dokunulmaz. Bu geçilene kadar eski yedekleme düzenini çalışır durumda tutun.

## Onarım ve kurtarma

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair`, sunucunun her hasarlı nesneyi yeniden okumasını, yalnızca hâlâ yanlışsa silmesini ve hücreyi makinenin çapasından yeniden yüklemesini sağlar. Bir yedek soy hattını tutarken reddeder, etkilenen anlık görüntüleri `failed` olarak işaretler ve çapada bir parça eksikse sıfırdan farklı bir kodla çıkar. `--dry-run` hiçbir şeyi değiştirmez.

`--salvage`, onarılamayan anlık görüntüler içindir. Yalnızca yeni bir adla geri yükler, bozuk hücreleri boşluk olarak yazar, bunları bayt aralığına göre listeler ve `restored-damaged` ile sıfırdan farklı bir kodla çıkar. Deponun şifreleme başlığındaki bir boşluk imajı açılamaz kılar; ancak bozuk bir hücrenin uzağındaki tek bir dosya `--path` ile yine de geri yüklenir.

## Liste anahtarları

Anlık görüntü listeleri, zamanlama dağıtılırken CLI'ın kurduğu bir ortak anahtara mühürlenir. `rdc backup toc-key sync my-app --dry-run` onu denetler, `--replace` farklı birini değiştirir. Listesi olmayan bir anlık görüntü yine bütün olarak geri yüklenir.

## Hata uyarıları

Başarısız bir anlık görüntü veya doğrulama ya da raporlamayı bırakan bir akış, abonelik başına günlük bir özet e-postası olarak hesaba ulaşır; bu, portalın Bildirimler sayfasındaki yedek sağlığı tercihiyle denetlenir. `rdc machine health` başarısız bir doğrulamayı gösterir ve sıfırdan farklı bir kodla çıkar. Hedefler kendi uyarılarını ekler, bkz. [Kritik seviye yedekler](/tr/docs/backup-restore-critical).

## İlgili sayfalar

- [Yedekleme ve Geri Yükleme](/tr/docs/backup-restore)
- [Yedek Anlık Görüntüleri](/tr/docs/backup-restore-snapshots)
