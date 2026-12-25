---
title: "Yedek İndirme"
description: "Bir deponun şifreli imajını yerel bir dizine veya harici bir sürücüye kopyalayın, her anlık görüntü için bir dosya tutun ya da makine olmadan yedek deposundan yeniden oluşturun."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: tr
sourceHash: "aa3dcbd956800867"
sourceCommit: "4293e210c76601e48da7afd05d3558e47058af15"
---

# Yedek İndirme

`rdc backup download`, bir deponun şifreli imajının bir kopyasını yerel bir dizinde veya harici bir sürücüde tutar. Kopya, makinede duran şifreli verinin aynısıdır ve onu açan kimlik bilgisi yapılandırmada kalır; bu yüzden onu güvende tutmanın yolu [yapılandırma depolama](/tr/docs/config-storage) kaydıdır. Kimlik bilgisi olmadan imaj açılamaz.

## Bir makineden indirme

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Sürücüyü bağlayın. `--to` mevcut, yazılabilir bir dizin olmalıdır ve asla oluşturulmaz.
2. Komutu çalıştırın. Her çalıştırma depoyu geçici olarak anlık görüntüye alır, farkları rsync ile gönderir ve bir sha256'yı makinenin anlık görüntüsüyle karşılaştırır.
3. İmajı `<machine>/<name>.<tag>.<time>.img` yolunda, yanında bir `.state.json` dosyasıyla bulun.

Her çalıştırma kendi dosyasını yazar, yani önceki kopyalar kalır. Aktarımdan ve yerden tasarruf etmek için `--update` ekleyin: çalıştırma o zaman en yeni önceki kopyayı rsync farkıyla yeni anlık görüntüye dönüştürür ve hedefte iki değil, bir kopyalık yer gerekir. Eski kopya sonrasında kalmaz ve çıktı iki anlık görüntüyü de adlandırır. `--update <file>` başka bir kopya seçer. Boş alan önce denetlenir.

Yararlı bayraklar: `--all -m <machine>` makinedeki her grand depoyu kopyalar (`--include-forks` fork'ları da ekler), `--bwlimit <rate>` bant genişliğini sınırlar (`100Mbps`, `12.5M`), `--checkpoint` depoyu önce dondurur, `--retries <n>` ağ hatasından sonraki deneme sayısını belirler (varsayılan 3), `--skip-verify` sha256 karşılaştırmasını atlar ve `--skip-space-check` boş alan yetersiz olabilirse reddetmek yerine uyarır.

### Yarıda kesilen çalıştırmalar

Durum dosyası, bir çalıştırma doğrulanana kadar `incomplete` (kullanılamaz) kalan `status` değerini kaydeder. Kesintiden sonra aynı komutu yeniden çalıştırın. Yalnızca farklar gönderilir ve durum `complete` olunca komut 0 koduyla çıkar.

### Gereksinimler ve sürücüler

Aktarım için yerelde rsync 3.1.3 veya daha yenisi gerekir; SFTP'ye geri dönüş yoktur. macOS'ta `brew install rsync` çalıştırın, çünkü yerleşik openrsync bunu çalıştıramaz. Windows'ta rsync ile MSYS2 kurun veya masaüstü uygulamasını kullanın. FAT32 4 GiB'tan büyük bir dosyayı tutamaz ve çalıştırma reddedilir. Seyrek dosya desteği olmayan exFAT, görünen boyutun tamamını depolar.

## Yedek deposundan indirme

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store`, hiçbir makine olmadan imajı parça deposundan yeniden oluşturur. Tam olarak bir depo adı alır ve yukarıdaki makine indirme bayraklarından hiçbirini almaz; çünkü yedek deposundan getirme her parçayı doğrular ve kendiliğinden devam eder.

- **Token.** `REDIACC_TOKEN` için `backup:read` ve `backup:restore` kapsamları gerekir. CLI oturumu hiçbir zaman `backup:restore` taşımaz; bu yüzden token'ı portalın API Tokens sayfasında, bir ekipte, kuruluş sahibi veya yöneticisi olarak oluşturun.
- **Anlık görüntü.** Adı verilen deponun en yeni anlık görüntüsü getirilir. Bir fork'un kendi anlık görüntüleri vardır, bu yüzden fork'u `name:tag` olarak adlandırın. `--at <time|snapshot>` başka birini seçer, `--from <storeId>` adı verilen bir [yedek deposunu](/tr/docs/backup-destinations) okur.
- **Betik.** Deponun yedekleri iki makineden geliyorsa ve `rdc` hangisinin kastedildiğini anlayamıyorsa betik reddedilir. Makineyi bir kez `mail@<machine>` olarak adlandırın; aynı komut her gece çalışır. Yapılandırmada bulunmayan bir makine için ret mesajı, adı yerine kullanılacak bir kod yazdırır.
- **Devam etme.** Yarıda kesilen bir getirme kısmi kopyayı korur ve aynı komut devam eder.

İmaj `<dir>/<name>.<tag>.<snapshot>.img` yoluna yazılır. `<snapshot>`, anlık görüntünün UTC zamanı ve kısa kimliğidir. Böylece her anlık görüntü kendi dosyasını korur ve bir indirme diğerini hiç değiştirmez. Linux dışında şifreli kalır ve yerelde açılamaz; bu yüzden onu `rdc backup upload` ile bir Linux makinesine gönderin.

Aktarımdan ve yerden tasarruf etmek için `--update <file>`, aynı dizindeki eski bir imajı getirilen anlık görüntüye dönüştürür. Eski imaj sonrasında kalmaz ve çıktı iki anlık görüntüyü de adlandırır.

## Kopyayı geri yükleme

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload`, indirilmiş bir imajı bir makineye gönderir ve onu yeni bir depo olarak kaydeder. Aktarım kesintiden sonra devam eder ve makine, imajı yerleştirmeden önce sha256'yı denetler ve imajın geçerli bir şifreli depo olduğunu doğrular. İmajın yanındaki durum dosyası kimlik bilgisini sağlar; dosya kaybolduysa kimlik bilgisini taşıyan depoyu `--from-repo <name>` adlandırır. Diğer bayraklar: `--as <name>` depoyu adlandırır, `--datastore <name>` veri deposunu seçer, `--up` depoyu başlatır, `--bwlimit` ve `--retries` indirmeyle aynıdır, `--skip-verify` sha256 karşılaştırmasını atlar.

Yüklenen bir imaj, müşterinin kendi verilerini geri getirir. Depo günler sonra veya aynı yapılandırmaya sahip başka bir bilgisayardan başlatılsa bile ilk lisansı makine sayısı yüzünden hiçbir zaman beklemez. Hesap, imajın kopyalandığı depoyu tanımıyorsa lisans yeni iş sayılır ve `rdc` bunu aktarımdan önce bildirir. Bu ilk lisanstan önce yapılandırmayı değiştiren daha eski bir `rdc` kaynağı düşürür ve lisans o zaman yeni iş sayılır: önce yapılandırmayı kullanan her `rdc` güncellenmelidir.

## Eski aktarım anlık görüntüleri

Ani sonlandırılan bir aktarım anlık görüntüsünü geride bırakabilir. `rdc machine prune <machine>` onu kaldırır (önce listelemek için `--dry-run`).

## İlgili sayfalar

- [Yedekleme ve Geri Yükleme](/tr/docs/backup-restore)
- [Makineden makineye kopyalar](/tr/docs/backup-restore-machine-copy)
- [Temizleme](/tr/docs/pruning)
