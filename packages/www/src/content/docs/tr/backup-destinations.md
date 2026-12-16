---
title: "Yedekleme Hedefleri"
description: "Her yedekleme stratejisini birden fazla depoya gönderin, en iyi anlık görüntüyü tutan depodan geri yükleyin ve hedef başına bir durum satırı okuyun."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: tr
sourceHash: "81c58246e86e26b6"
sourceCommit: "9082b01b6e2fea0bd15a066613f3ddf4f34422c6"
---

# Yedekleme Hedefleri

Bir yedekleme stratejisi birden fazla depoya yazabilir. Her hedef, kendi anlık görüntüsü ve durum satırı olan ayrı bir kurtarma noktasıdır; bu yüzden başarısız bir depo bir diğerini bozmaz. Tüm depolar tek bir hesaba aittir.

## Depolar

Her abonelikte, bir depo belirtmeyen hedefin yazdığı `home` adlı bir depo bulunur. İki tür daha kaydedilebilir.

- `hosted-r2`: ikinci bir barındırılan bölge. Kayıt için bir kimlik ve bölge gerekir.
- `customer-s3`: S3, RustFS veya S3 uyumlu herhangi bir servisteki bir kova. Kayıt için bir kimlik, HTTPS uç noktası, kova, imzalama bölgesi (varsayılan `us-east-1`) ve bir erişim anahtarı çifti gerekir.

Bir makine müşteri kovasının anahtarlarını hiçbir zaman tutmaz; yalnızca tek bir depo için kısa ömürlü URL'ler alır.

Kayıt bir `rdc` komutu değil, hesap API çağrısıdır: `POST /backups/stores` kaydeder, `GET /backups/stores` listeler ve `DELETE /backups/stores/<id>` kullanımdan kaldırır. Değişiklikler, mevcut bir organizasyon sahibi veya yöneticisi tarafından oluşturulmuş `backup:manage` kapsamlı bir API token'ı ister; listeleme için `backup:read` gerekir. Her değişiklik denetlenir ve hiçbir liste gizli değer göstermez.

Sunucu bir depoyu kabul etmeden önce denetler. Sağlama toplamı uygulamayan depolar reddedilir, uç noktalar iç ağların dışında 443 numaralı bağlantı noktasında HTTPS olmalıdır ve silmeyi reddeden bir depo temizlik devre dışı olarak kaydedilir. Var olan bir kimliği yeniden kaydetmek kimlik bilgilerini döndürür. Etkin bir hedef bir depoyu adlandırırken o depo kullanımdan kaldırılamaz; `home` da kaldırılamaz.

Plan, `home` dahil depo sayısını sınırlar: Ücretsiz lisans 1, Ücretsiz 2, Professional 3, Business 5, Enterprise 10.

## Bir hedefin deposunu adlandırma

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` için `--destination` gerekir ve varsayılanı `home`'dur. Bir stratejinin iki etkin hedefi aynı depoyu adlandıramaz ve kayıtlı olmayan bir depo, kayıtlı kimliklerin listesiyle reddedilir.

Her zamanlanmış çalıştırma, tanımlanma sırasıyla etkin hedef başına bir anlık görüntü alır. Başarısız bir hedef bir sonrakini atlatmaz ve çalıştırma yine de sıfırdan farklı bir kodla çıkar. `--replicate-from <storeId>`, bir hedefi hesap sunucusunun başka bir depodan doldurduğu bir kopya yapar; böylece makine ona hiçbir şey yüklemez.

## Bir depodan geri yükleme

`backup restore`, `backup browse --at` ve `backup download --store`, `--from <storeId>` kabul eder.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

`--from` olmadan hesap sunucusu soy hattını tutan depoları sıralar; en yeni anlık görüntüsü son doğrulamasını geçen depo başa gelir. Komut oradan başlar ve hata depoya aitse bir sonrakine geçer: sunucu hatası, reddedilen grant veya yanıt vermeyen uç nokta. Eksik, süresi dolmuş veya bozuk bir anlık görüntü her yerde aynı görünür; bu yüzden bunun yerine o hata gösterilir. `--from` ile yalnızca o depo okunur. Sıralama okunamazsa `home` kullanılır.

## Hedef başına durum

`rdc backup status`, hedef başına bir satır yazdırır: depo, son çalıştırma ve sonucu, en yeni anlık görüntü, son doğrulama sonucu ve temizliğin etkin olup olmadığı. Hesabın raporlayamadığı bir depo `-` gösterir ve kaçırılan çalıştırma denetimi depo başına yapılır.

## Kota ve temizlik

Barındırılan depolar, `rdc backup usage` ile gösterilen fiziksel benzersiz saklanan bayt cinsinden plan kotasına sayılır. Müşteri kovasının baytları sayılmaz, ancak onun için tutulan üst veri, barındırılan bir depodaki gibi ölçülür.

Temizliği devre dışı bırakılmış bir depo her nesneyi saklar. Süresi dolan anlık görüntüler geri yükleme için sunulmaz ve kova, aynı kimlik silebilen anahtarlarla yeniden kaydedilene kadar büyür.

## İlgili sayfalar

- [Yedekleme ve Geri Yükleme](/en/docs/backup-restore)
- [Saklama ve depolama](/en/docs/backup-restore-retention)
- [Zamanlanmış yedekler](/en/docs/backup-restore-schedules)
