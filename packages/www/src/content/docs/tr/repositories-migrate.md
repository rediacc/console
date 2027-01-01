---
title: "Bir depoyu taşıma"
description: "Bir depoyu kısa bir kesintiyle başka bir makineye taşıyın ve başarısız işlemlerden sonra kalıntıları temizleyin."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: tr
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Bir depoyu taşıma

`rdc repo migrate`, bir depoyu bir makineden diğerine taşır. İlk kopya, uygulama çalışırken alınır. Ardından uygulama durur, o zamandan beri yapılan değişiklikler aktarılır ve uygulama yeni makinede başlar. Kesinti, uygulamanın kapanmasından, bu son kopyadan ve uygulamanın yeni makinede başlamasından oluşur; genellikle birkaç saniyeden birkaç dakikaya kadar sürer.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Bir taşıma nasıl çalışır

1. **Ön kopya.** Depo kaynakta çalışmaya devam ederken veri aktarılır.
2. **Geçiş.** Depo kaynakta durur, son bir geçiş kalan değişiklikleri eşitler ve depo hedefte başlar.
3. **Anahtarlama.** Yönlendirme yeni makineye işaret eder ve `--skip-dns` verilmedikçe DNS güncellenir.

Bir uygulama, fork'larıyla birlikte taşınır. Önce hepsi, çalışmaya devam ederken kopyalanır. Ardından her biri tek başına durur, taşınır ve başlar; ilk olarak uygulama. Disk şifreliyse ve yapılandırmada onun parolası yoksa, parola herhangi bir şey kopyalanmadan önce sorulur.

Her iki makinede de bu taşımayı bilen bir Rediacc sürümü gerekir. Birinde daha eski bir sürüm varsa hiçbir şey kopyalanmaz ve komut, güncellenmesi gereken makinenin adını verir: `rdc machine setup <machine>`.

## Eski disk

Eski makine, her uygulamanın diskini uygulamanın yeni makinede başlamasından sonra en az 7 gün saklar. Eski makine bu arada kapalı kalırsa süre uzar, çünkü yalnızca makinenin çalıştığı saatler sayılır. O diskten hiçbir şey başlatılmaz. `rdc repo deleted list` onu, en erken ne zaman kaldırılacağıyla birlikte gösterir. `--keep-source` ile, bir kişi onu bir terminalden silene kadar kalır: `rdc repo delete my-app@server-1 --now`.

Uygulamayı, o zamandan beri yazılan her şeyle birlikte geri taşımak için aynı komutu ters yönde kullanın. Bu hemen yapılabilir. Eski disk durduğu sürece yalnızca farklar aktarılır:

```bash
rdc repo migrate my-app --to server-1
```

Bunun için eski disk yalnızca okunur. Kendi kaldırılma tarihini korur; dolayısıyla eski makinede o zaman uygulamanın iki diski olur: kullanımda olan ve daha eski olan. `rdc repo deleted list` ikisini de belirtir. Bir terminaldeki kişi, daha eski olanı `rdc repo delete my-app@server-1 --old-disk` ile siler. O zamana kadar uygulama silinemez veya yeniden başka yere taşınamaz.

Eski diski, o zamandan beri yazılanlar olmadan olduğu gibi almak istiyorsanız, iki kopyanın aynı anda asla yeni veri almaması için önce yeni makinedeki uygulamayı silin, ardından eski diski geri getirin:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Fork'ları olan bir uygulama, silme komutunda etiketiyle birlikte yazılır; burada `my-app:latest@server-2`.

## Taşıma yarıda kesilirse

Komut, uygulamanın ve her fork'un nerede olduğunu söyler: eski makinede, yeni makinede ya da verisi eksiksiz olarak arada durmuş halde. Her birinin yanında devam etmeyi sağlayan komut yazar. Çoğu durumda bu yine aynı `rdc repo migrate` komutudur; her iki makineye de sorar ve taşımaya kaldığı yerden devam eder. `rdc repo status my-app`, hâlâ açık olan bir taşımayı da her iki yoluyla birlikte bildirir: onu tamamlayan komut ve ondan vazgeçen komut.

Uygulama hâlâ eski makinedeyken bir taşımadan vazgeçmek için aynı hedefi `--abandon` ile belirtin:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Uygulama olduğu yerde kalır ve hedefte bekleyen kopya silinir. Komut ayrıca uygulama ile fork'larından hangilerinin çalıştığını söyler. Yarıda kesilen bir taşıma, öncesinde kapalı olanı kapalı bırakır. Kesintinin hemen ardından makine uygulamayı hâlâ yeniden başlatıyor olabilir: bu durumda komut, birkaç dakika sonra tekrar çalıştırmanızı ister. Daha ileri bir aşamaya gelmiş bir taşımadan vazgeçme isteği reddedilir ve onu tamamlayan komut bildirilir. `--abandon`, bu arada eski makinesinde silinmiş bir uygulama için de çalışır. Böyle bir taşımadan yalnızca bir insan vazgeçebilir, o da ancak eski makine diskin tamamının hâlâ kendisinde olduğunu kanıtlayabildiği sürece.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Seçenekler

| Seçenek | Açıklama |
|---|---|
| `--to <place>` | Hedef makine veya küme |
| `--provision <provider>` | Önce hedefi `hetzner` veya `linode` gibi bir bulut sağlayıcı üzerinden sağlar |
| `--checkpoint` | Bu sürümde kabul edilmiyor. Uygulama kendi diskinden başlar |
| `--bwlimit <limit>` | `12.5M`, `12Mi` veya `100Mbps` gibi aktarım sınırı |
| `--skip-dns` | DNS kayıtlarını değiştirmez |
| `--keep-source` | Eski diski bir kişi silene kadar saklar. Bu seçenek olmadan en az 7 gün sonra kaldırılır |
| `--abandon` | Uygulama hâlâ eski makinedeyken, yarıda kesilen bir taşımadan vazgeçer |
| `--delta-base <guid>`, `--strategy <strategy>` | Geçiş deltasının gelişmiş denetimi. Bkz. [delta aktarımı](/tr/docs/repo-branching-delta) |

## Push mu taşıma mı

| | `repo push` | `repo migrate` |
|---|---|---|
| İşlem | Kopyalama | Taşıma |
| Sonrasında kaynak | Değişmez | Durdurulur, diski en az 7 gün, `--keep-source` ile ise bir kişi silene kadar saklanır |
| Kesinti | Yok | Kısa geçiş |
| DNS güncellemesi | Hayır | Evet, `--skip-dns` olmadıkça |
| Tipik kullanım | Yedek, staging klonu | Makine değişimi |

## Kalıntıları temizleme

Depoları sildikten veya başarısız işlemlerden kurtulduktan sonra yetim bağlama dizinleri ve kilit dosyaları kalabilir. Önizleyin, ardından kaldırın:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Yalnızca eşleşen depo imajı olmayan kaynaklar kaldırılır ve boş olmayan bağlama dizinleri asla kaldırılmaz. Tüm seçenekler için bkz. [Temizleme](/tr/docs/pruning).

## İlgili sayfalar

- [Depolar](/tr/docs/repositories)
- [Canlı taşıma eğitimi](/tr/docs/tutorial-live-migration)
- [Taşıma rehberi](/tr/docs/migration)
