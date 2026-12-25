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
sourceHash: "cdc6acbdaa08f607"
sourceCommit: "926e778be4326f21b0eab33ae6ceadadbad93ea7"
---

# Yedekleme Hedefleri

Bir yedekleme stratejisi birden fazla yedek deposuna yazabilir. Her hedef, kendi anlık görüntüsü ve durum satırı olan ayrı bir kurtarma noktasıdır; bu yüzden başarısız bir yedek deposu bir diğerini bozmaz. Tüm yedek depoları tek bir hesaba aittir.

## Yedek depoları

Her abonelikte, bir yedek deposu belirtmeyen hedefin yazdığı `home` adlı bir yedek deposu bulunur. İki tür daha kaydedilebilir.

- `hosted-r2`: ikinci bir barındırılan bölge. Kayıt için bir kimlik ve bölge gerekir.
- `customer-s3`: S3, RustFS veya S3 uyumlu herhangi bir servisteki bir kova. Kayıt için bir kimlik, HTTPS uç noktası, kova, imzalama bölgesi (varsayılan `us-east-1`) ve bir erişim anahtarı çifti gerekir.

Bir makine müşteri kovasının anahtarlarını hiçbir zaman tutmaz; yalnızca tek bir yedek deposu için kısa ömürlü URL'ler alır.

Kayıt bir `rdc` komutu değil, hesap API çağrısıdır: `POST /backups/stores` kaydeder, `GET /backups/stores` listeler ve `DELETE /backups/stores/<id>` kullanımdan kaldırır. Değişiklikler, mevcut bir kuruluş sahibi veya yöneticisi tarafından oluşturulmuş `backup:manage` kapsamlı bir API token'ı ister; listeleme için `backup:read` gerekir. Her değişiklik denetlenir ve hiçbir liste gizli değer göstermez.

Sunucu bir yedek deposunu kabul etmeden önce denetler. Sağlama toplamı uygulamayan yedek depoları reddedilir, uç noktalar iç ağların dışında 443 numaralı bağlantı noktasında HTTPS olmalıdır ve silmeyi reddeden bir yedek deposu temizlik devre dışı olarak kaydedilir. Var olan bir kimliği yeniden kaydetmek kimlik bilgilerini döndürür. Etkin bir hedef bir yedek deposunu adlandırırken o yedek deposu kullanımdan kaldırılamaz; `home` da kaldırılamaz.

Plan, `home` dahil yedek deposu sayısını sınırlar: Ücretsiz lisans 1, Ücretsiz 2, Professional 3, Business 5, Enterprise 10.

## Bir hedefin yedek deposunu adlandırma

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` için `--destination` gerekir ve varsayılanı `home`'dur. Bir stratejinin iki etkin hedefi aynı yedek deposunu adlandıramaz ve kayıtlı olmayan bir yedek deposu, kayıtlı kimliklerin listesiyle reddedilir.

Her zamanlanmış çalıştırma, tanımlanma sırasıyla etkin hedef başına bir anlık görüntü alır. Başarısız bir hedef bir sonrakini atlatmaz ve çalıştırma yine de sıfırdan farklı bir kodla çıkar. `--replicate-from <storeId>`, bir hedefi hesap sunucusunun başka bir yedek deposundan doldurduğu bir kopya yapar; böylece makine ona hiçbir şey yüklemez.

## Bir yedek deposundan geri yükleme

`backup restore`, `backup browse --at` ve `backup download --store`, `--from <storeId>` kabul eder.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

`--from` olmadan hesap sunucusu soy hattını tutan yedek depolarını sıralar; en yeni anlık görüntüsü son doğrulamasını geçen yedek deposu başa gelir. Komut oradan başlar ve hata yedek deposuna aitse bir sonrakine geçer: sunucu hatası, reddedilen grant veya yanıt vermeyen uç nokta. Eksik, süresi dolmuş veya bozuk bir anlık görüntü her yerde aynı görünür; bu yüzden bunun yerine o hata gösterilir. `--from` ile yalnızca o yedek deposu okunur. Sıralama okunamazsa `home` kullanılır.

## Hedef başına durum

`rdc backup status`, hedef başına bir satır yazdırır: yedek deposu, son çalıştırma ve sonucu, en yeni anlık görüntü, son doğrulama sonucu ve temizliğin etkin olup olmadığı. En yeni anlık görüntü makinedeki herhangi bir depoya ait olabilir, bu yüzden iki sütun daha depoları tek tek adlandırır: `stopped` kendi yedeği gecikmiş olanları, `noBackup` ise kendi yedeği olmayanları listeler. Durmuş bir yedek varsa komut 1 çıkış koduyla biter. Hiç yedeği olmayan bir depo için böyle olmaz, çünkü bir zamanlama bir depoyu bilerek dışarıda bırakabilir. Hesabın raporlayamadığı bir yedek deposu `-` gösterir ve kaçırılan çalıştırma denetimi yedek deposu başına yapılır.

## Kota ve temizlik

Barındırılan yedek depoları, `rdc backup usage` ile gösterilen fiziksel benzersiz saklanan bayt cinsinden plan kotasına sayılır. Müşteri kovasının baytları sayılmaz, ancak onun için tutulan üst veri, barındırılan bir yedek deposundaki gibi ölçülür.

Temizliği devre dışı bırakılmış bir yedek deposu her nesneyi saklar. Süresi dolan anlık görüntüler geri yükleme için sunulmaz ve kova, aynı kimlik silebilen anahtarlarla yeniden kaydedilene kadar büyür.

## İlgili sayfalar

- [Yedekleme ve Geri Yükleme](/tr/docs/backup-restore)
- [Saklama ve depolama](/tr/docs/backup-restore-retention)
- [Zamanlanmış yedekler](/tr/docs/backup-restore-schedules)
