---
title: "Depo kaynak limitleri"
description: "Bir deponun belleğini, CPU'sunu, disk G/Ç'sini ve süreç sayısını sınırlayın ve ona bir RAM birimi verin."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: tr
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Depo kaynak limitleri

Bir depoda varsayılan olarak bellek, CPU veya G/Ç limiti yoktur; bu yüzden yoğun bir depo, ana makineden ve üzerindeki diğer her depodan kaynak alabilir. Bir limit depoyu bir bütün olarak sınırlar: konteynerlerini, Rediaccfile `up()` ve `down()` işlevlerini ve RAM birimini.

## Limit ayarlama

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Bayrak | Anlamı |
|---|---|
| `--memory-max` | Bellek üst sınırı (`10G`). Üst sınırda, deponun konteynerlerinden biri OOM ile öldürülür ve deponun dışındaki hiçbir şey öldürülmez |
| `--memory-high` | Üst sınırın altındaki kısma noktası; bunun üzerinde bellek daha sert geri alınır |
| `--cpu-max` | Çekirdek (`4`, `2.5`) veya yüzde (`250%`) cinsinden CPU üst sınırı |
| `--io-max` | Disk üst sınırı: `rbps=`, `wbps=` (saniyede bayt), `riops=`, `wiops=` (saniyede işlem) değerlerinin herhangi bir alt kümesi |
| `--pids-max` | Süreç üst sınırı |
| `--ram-volume` | RAM biriminin boyutu (aşağıya bakın) |
| `--clear-limits` | Her limiti ve RAM birimini kaldırır |
| `--force` | Deponun mevcut kullanımının altında bir bellek üst sınırına izin verir |

- `max` değeri tek bir limiti kaldırır; örneğin `--memory-max max` veya `--io-max wbps=max`.
- Bir değişiklik, yeniden başlatma olmadan çalışan depoya uygulanır.
- Üst sınıra ulaşıldığında yalnızca en büyük süreci tutan konteyner öldürülür. Diğer konteynerler ve diğer tüm depolar çalışmaya devam eder.
- `rdc machine status`, üst sınıra karşı bellek kullanımını, OOM ölümlerini ve RAM birimini gösterir ve bellek üst sınırı olmayan her depoyu adlandırır.

## Limitleri kim değiştirebilir

Deponun konteynerleri, Rediaccfile'ı ve terminal oturumları limitlerini ne okuyabilir ne değiştirebilir. Grand bir deponun limitlerini değiştiren bir yapay zekâ ajanı, bir yol izninde olduğu gibi `REDIACC_ALLOW_GRAND_REPO` gerektirir. Bir fork hiçbir şey gerektirmez.

Bir fork, üst deposunun limitlerini ve RAM birimini devralır; bu yüzden limitli bir deponun fork'u asla limitsiz çalışmaz.

## RAM birimi

`--ram-volume 8G`, depoya bağlama noktasının içinde `.ram` konumunda bir RAM diski verir. Konteynerler onun içindeki bir yolu, `./.ram/data:/var/lib/data` gibi herhangi bir depo yolu gibi bağlar.

Sayfaları bellek üst sınırına sayılır; bu yüzden üst sınır birim boyutunun en az 1 GB üzerinde kalmalıdır. `--memory-max 10G --ram-volume 8G` kabul edilir, `--memory-max 8G --ram-volume 8G` reddedilir.

| Olay | Nelerin kaybolduğu |
|---|---|
| `repo down --unmount`, planlı yeniden başlatma | `down()` işlevinin kaydetmediği her şey |
| Çökme, elektrik kaybı, plansız yeniden başlatma | Son `down()` işleminden bu yana her şey |
| Yedek veya fork | Birim imajın parçası değildir. Bir fork'un `up()` işlevi üst deponun son kaydından geri yükler |

Birim bağlıyken `up()` ve `down()`, `REDIACC_RAM_DIR` alır. Desen: `up()` içinde, kaydedilmiş veriyi `$REDIACC_RAM_DIR` içine yalnızca `$REDIACC_RAM_DIR/.restored` eksikse geri yükleyin, ardından bu işaretçiyi oluşturun. `down()` içinde servisleri durdurun, ardından veriyi depodaki kaydedilmiş bir dizine kopyalayın.

## Fork çıkışı

`--egress <policy>`, bir fork'un ağda nelere ulaşabileceğini belirler: `none`, `registry`, `open` veya virgülle ayrılmış bir ana makine listesi. Bir fork'un imajlarını, `none` dışındaki her politikada kendi Docker daemon'u bilinen konteyner kayıt defterlerinden indirir. `--egress-shells bound|exempt`, terminal ve VS Code kabuklarının bu politikayı izleyip izlemeyeceğini seçer.

Kimsenin politika vermediği bir fork `registry` politikasıyla çalışır: fork'un kendisi dışarıda hiçbir şeye ulaşmaz, yalnızca Docker daemon'u imaj indirir. Fork'un dışarıya bağlanmasına izin vermek için ihtiyaç duyduğu adresleri adlarıyla belirtin: `rdc repo policy set orders:test --egress api.example.com`. Fork içinde bir kayıt defterine kendisi istek yapan bir programın, o kayıt defterinin ana makinesinin de orada yazılmasına ihtiyacı vardır. Bir fork, makinesinin ad sunucuları üzerinden yine de ad çözümleyebilir ve bir token ile makinenin metriklerini okuyabilir. `--egress none` ad çözümlemeyi de sona erdirir.

Bir fork, uygulamanın gerçek verilerini ve parolalarını taşır; bu yüzden ağını kimin açabileceği önemlidir:

| Ne | Terminaldeki bir kişi | Bir yapay zekâ ajanı veya betik |
|---|---|---|
| Konteynerler için tek tek adlar ve tek tek adresler | Evet | Evet, en fazla 16 tane; bir kişi `none` ayarlamışsa hayır |
| Tüm internet (`open`) veya `10.0.0.0/8` gibi bir aralık | Evet | Hayır |
| Kendi terminali için internet (`--egress-shells exempt`) | Evet | Evet |
| E-posta gönderen servislerin, zamanlanmış görevlerin ve worker'ların çalışmasına izin vermek (`--workers run`) | Evet | Hayır |
| Ağı kapatmak, worker'ları bekletmek | Evet | Evet |

Bir ajan gerçek bir posta servisinin adresini de belirtebilir. `rdc repo policy get orders:test` ve `rdc machine status <machine>`, hangi adresi kimin, ne zaman belirttiğini gösterir.

Bir ad tek bir ana makinenin adı olmalıdır: `com`, `github.io` veya `127.1` bir ajan için reddedilir. Bir ajanın verdiği ad en fazla 32 genel adres açar ve birkaç dakikada bir yeniden çözümlenir. Politika adrese göre çalışır. CDN gibi ortak bir ön uç arkasındaki bir ad, oradaki diğer siteleri de açar.

Bir fork, kendi makinesinin geri kalanına da ulaşamaz: başka bir depoya, yönlendiriciye veya ana makinedeki bir posta sunucusuna erişemez. Kendi genel adını çağıran bir uygulamanın, örneğin `auth-test.example.com` adresindeki bir giriş sayfasının, o adın politikada bulunmasına ihtiyacı vardır. Ad bu makineye çözümleniyorsa ve onu bir ajan verdiyse yalnızca 80 ve 443 numaralı bağlantı noktaları açılır. Kendi yönlendiricisinin (NAT) arkasındaki bir makine genel adresini bilmez; bu yüzden orada o adresin tüm bağlantı noktaları açılır. Bu durumda fork, gerçek uygulama dahil, bu makinedeki herhangi bir uygulamanın web üzerinden herkese sunduğu her şeyi kullanabilir.

Politika konteynerleri kapsar. Fork'un terminalinin kendine ait bir ayarı vardır: varsayılan olan `--egress-shells bound`, terminali aynı politikaya tabi tutar. Fork içinde bir yapay zekâ ajanı çalışıyorsa bu ayarı öyle bırakın.

Fork içindeki bir konteyner `--network host` veya `none` kullanır. Ağı sınırlı olduğu sürece diğer Docker ağları reddedilir.

## Fork worker'ları

Bir fork; e-posta gönderen, zamanlanmış görev çalıştıran veya bir kuyruk üzerinden iş yapan servisleri bekletir. `renet compose up` onları dışarıda bırakır ve Docker bunlardan birini başka yoldan başlatma girişimlerinin hepsini reddeder. Bir `up()` işlevi bunlardan birine ihtiyaç duyarsa, örneğin `renet compose exec worker` ile, başarısız olur ve servisin adını belirtir. Bir worker'ın imajında, veritabanı geçişi gibi kendine ait bir komut yine de çalışır: `renet compose run worker bin/migrate`. Bir servis iki yoldan tanınır:

- `rediacc.park` etiketini taşır.
- Adı şunlardan birini tam bir kelime olarak içerir: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Kelimenin çoğulu veya arkasındaki bir sayı da sayılır: `mail-worker-2` veya `webhooks` gibi. `mail-sender` örneğinde olduğu gibi, ardından başka bir kelime gelen `mail` de sayılır. Kelimenin bir parçası sayılmaz: `micronaut` çalışmaya devam eder.

Tanınmayan bir servis, kendiliğinden e-posta gönderse bile bekletilmez. Onu belirtmek için `rediacc.park` etiketini verin. Tersi durumda, yalnızca adı bir worker adı olan bir servisin, örneğin `queue` adlı bir mesaj aracısının, başlaması için `rediacc.park: none` etiketine ihtiyacı vardır.

`rdc repo policy set orders:test --workers run`, yalnızca o fork'ta, bir sonraki başlatmasından itibaren bunların çalışmasına izin verir; `--workers held` ise onları yeniden bekletir. Fork'un ağı politikasının belirlediği gibi kalır; bu yüzden `registry` altında çalışan bir e-posta servisi yine hiçbir posta sunucusuna ulaşamaz. `run` talimatını yalnızca terminaldeki bir kişi verebilir. Komut, yapay zekâ ajanını, betiği ve `--yes` seçeneğini reddeder.

Bir Kubernetes kümesinde bir sonraki başlatma, Rediacc'ın durdurmuş olduğu CronJob'ları ve worker'ları devam ettirir. Başka biri tarafından askıya alınmış bir CronJob askıda kalır ve komut onun adını belirtir. Bir fork'un ağ politikası kümeyi kapsamaz: `--egress` kümenin pod'larını etkilemez.

| Fork'a ne olur | Ağ politikası ve worker'ları |
|---|---|
| Yeniden fork'lanır veya başka bir makineye gönderilir | Yeni kopya `registry` ve `held` ile başlar |
| `rdc repo migrate` ile taşınır | İkisi de onunla birlikte gider. Taşımayı bir kişi emretmediğinde worker'lar bekletilmeye devam eder ve açık bir ağ birlikte gelmez. Bir kişi iki makinenin her birinde bunlardan birini ayarladıysa daha dar olan ayar geçerlidir |
| Yükseltilir (promote) | Uygulama özgün uygulama (original) olur ve worker'larını çalıştırır. Eski verisi `registry` ve `held` ayarlı bir fork olur |

## Eski bir sürümle oluşturulmuş fork'lar

Eski bir sürümle oluşturulmuş bir fork'un henüz bir politikası yoktur ve biri onunla her gün çalışıyor olabilir. Bir makine güncellendiğinde her fork'a bir kez bakılır:

| Fork'un o andaki durumu | Ne olur |
|---|---|
| Çalışıyor | Olduğu gibi kalır: ağı açık, worker'ları çalışır durumda |
| Bir çökme veya yeniden başlatma onu durdurdu ve otomatik başlatması açık | Aynısı |
| Kapalı | Bir sonraki başlatmasında `registry` ve `held` alır; bu başlatma, fork'un daha önce açık olduğunu bildirir |
| Kapalı ve kendi lisansı ya da makinedeki kaydı onun bir uygulama olduğunu söylüyor | İmajı uygulamadan kopyalandığını göstermedikçe hiçbir şey olmaz. `rdc` onun adını bildirir ve terminaldeki bir sonraki başlatmasında sorar |

Yeniden başlayan bir makine hiçbir şeye bakmaz. Kendiliğinden başlayan bir fork, `rdc` o makineyle yeniden çalışana kadar eskisi gibi çalışır.

Bir kişi böyle bir fork hakkında karar verene kadar `rdc machine status` ve `rdc repo list` onun adını gösterir. Kararı bir kez verin:

- `rdc repo policy set orders:test --egress open --workers run` onu açık tutar.
- `rdc repo policy set orders:test --egress registry --workers held` onu mühürler.

## Fork mu, geri yüklenen uygulama mı

`rdc repo fork` ile oluşturulan bir deponun fork olduğu bilinir. Bir yedek ise ister kopya olacak ister uygulamanın kendisi olacak, aynı görünür. Bir kopya, fork gibi sınırlı başlar ve bir fork'un yedeği her zaman kopya olur. Bir uygulamanın yedeği için `rdc backup restore` önce uygulamanın hâlâ makinesinde olup olmadığına bakar:

| Uygulamanın durumu | Terminalde | Betikte |
|---|---|---|
| Hâlâ makinesinde | Sorulur. Enter, kopya demektir | Kopya; böylece hiçbir şey e-postalarını iki kez göndermez |
| Makinesinde artık yok | Sorulur. Enter, uygulamanın kendisi demektir | Uygulamanın kendisi |
| Yanıt vermeyen bir makinede | Sorulur. Enter, uygulamanın kendisi demektir | Bir uyarıyla birlikte uygulamanın kendisi |

`--lineage fork` veya `--lineage original` bunu önceden belirtir. Makine yanıt vermediğinde web konsolu bu seçimi ister ve yapay zekâ ajanı reddedilir. Bir yapay zekâ ajanı yalnızca `fork` diyebilir. Uygulamanın kendisi açık bir ağla ve tüm worker'larıyla başlar.

Mevcut bir uygulamanın `orders:old` gibi bir etiketine daha önce geri yüklenmiş veya yüklenmiş bir depo ikisinden biri olabilir. Biri onun ne olduğunu söyleyene kadar ağını ve worker'larını korur ve her başlatma bir uyarı yazdırır. Bunu bir kez söyleyin:

- Gerçek bir uygulama için `rdc repo policy set orders:old --lineage original`.
- Bir kopya için `rdc repo policy set orders:old --lineage fork`.

Bunu yalnızca terminaldeki bir kişi söyleyebilir. Komut, yapay zekâ ajanını, betiği ve `--yes` seçeneğini reddeder ve bu durumda hiçbir şeyi değiştirmez. Ona kopya demek, yapay zekâ ajanlarının onu diğer herhangi bir fork gibi değiştirmesine veya silmesine de izin verir; bu yüzden komut bunu yapmadan önce sorar.

Bundan önce bir kişi `--egress` ile ağını da sınırlayabilir. Bir fork için ayarlanmış olanlar, makine bunun kaydını kaybettiğinde de yürürlükte kalır: worker'larını bekleten bir fork onları bekletmeye devam eder.

`rdc machine status <machine>` her fork'un politikasını, worker'larının çalışıp çalışmadığını ve bunu kimin ne zaman söylediğini gösterir. Hâlâ yanıt bekleyen her deponun adını belirtir. Bu kurallar `rdc` üzerinden verilen talimatlar için geçerlidir. Makinede root olan kişi bunlarla bağlı değildir; bu yüzden root erişimi yalnızca bu konuda karar vermeye yetkili kişilerde olmalıdır.

## İlgili sayfalar

- [Depolar](/tr/docs/repositories)
- [Depolama ve boyutlandırma](/tr/docs/repositories-storage)
- [Servisler](/tr/docs/services)
