---
title: "Makineden Makineye Kopyalar"
description: "Bir depoyu başka bir makineye gönderin, geri çekin, bir gönderimin bıraktıklarını listeleyin ve bir depoyu makineler arasında taşıyın."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: tr
sourceHash: "a0edcb303573dd26"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Makineden Makineye Kopyalar

`rdc repo push` ve `rdc repo pull`, yapılandırmada zaten bulunan iki makine arasında şifreli bir depoyu SSH üzerinden kopyalar. Kopyalamanın kendisinde hesap sunucusu veya bulut depolama devreye girmez. Her iki komut da geçerli bir depo lisansı gerektirir ve Ücretsiz Lisans yeterlidir ([Her işlemin ihtiyaç duyduğu](/tr/docs/subscription-licensing-operations)). Belirli bir zamana ait geçmiş için bunun yerine [anlık görüntüleri](/tr/docs/backup-restore-snapshots) kullanın.

Her komut, bir referansla (`name`, `name:tag` veya `name@machine`) adreslenen tek bir depo üzerinde çalışır. Tüm depoları kapsayan bir biçim yoktur.

## Başka bir makinede fork

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Bu komut geçici bir fork oluşturur, onu `server-1` makinesine gönderir, geçici fork'u ilk makineden kaldırır ve kopyayı diğer makinede başlatır. Kopya yapılandırmaya `my-app-server-1:staging` adıyla kaydedilir. `--up` olmadan kopya başlatılmaz.

- Asıl uygulama çalışmaya devam eder ve değişmez.
- Kayıtlı parolalar dahil uygulamanın tüm verileri birlikte gider. Kaynak sınırları da gider.
- Bir kesintiden sonra aynı komutu yeniden çalıştırın. Kaldığı yerden devam eder.

`server-1` makinesinin bir alan adı yoksa kopyanın herkese açık bir adresi olmaz. Ona bir adres vermek için:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Gönderme

```bash
rdc repo push my-app --to server-1
```

İmaj aynı GUID ile kopyalanır; bu bir yedek veya taşımadır, fork değildir. Bağımsız bir kopya için [diğer makinede bir fork oluşturun](#a-fork-on-another-machine). İlk gönderim imajın tamamını taşır. Sonraki gönderimler, korunan bir temel imaja göre yalnızca değişen blokları gönderir ve bayrak gerektirmez. Kopya çalışan bir depo olarak değil, yedek yapıtı olarak iner. Onu çalışan bir depoya şöyle dönüştürün:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Seçenek | Etki |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Hedef. Bir depolama adı reddedilir |
| `--provision <provider>` | Hedef yoksa bir bulut sağlayıcı üzerinden oluşturur |
| `--checkpoint` | Bu sürümde kabul edilmiyor. Uygulama kendi diskinden başlar |
| `--force` | Mevcut bir yedeğin üzerine yazar |
| `--bwlimit <limit>` | `10M` gibi aktarım sınırı |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Temel imajı veya blok farkı stratejisini açıkça seçer |

## Çekme

```bash
rdc repo pull my-app --from server-1 --up
```

1. Depo bağlıysa bağlantısını kesin. Pull, dizin tabanlı olanlar dahil, kullanımda olan bir deponun yerine yenisini koymayı reddeder.
2. Pull'u çalıştırın. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` ve `--strategy` push ile aynıdır.
3. Aynı komutta bağlayıp dağıtmak için `--up` verin ya da sonrasında `rdc repo up` çalıştırın.

## Hedefteki kopya daha yeni olabileceğinde

Push veya pull, hedefteki kopyanın yerine yenisini yalnızca o kopya gönderilen şeyin daha önceki bir hali olduğunda koyar. Her olağan yenileme böyledir ve hiçbir şey sorulmaz.

| Hedefteki kopya | Ne olur |
|-----------------------------|--------------|
| Buradan yapılan daha önceki bir aktarımın orada bıraktığı şeydir | Yerine yenisi konur |
| O zamandan beri orada kullanıldı veya yerine başka bir şey kondu | Hiçbir şey gönderilmeden aktarım reddedilir, `--force` ile de |
| Hangisinin daha eski olduğunu kanıtlayan bir şey yok | Kenara ayrılır ve aktarım sürer |

Aktarımın sonucu, kenara ayrılan kopyanın adını, boyutu ve son yazma zamanıyla birlikte bildirir. Bir kişi silene kadar kalır. `rdc machine health` onu raporlar; reddedilen aktarımları da raporlar ve biri karar verene kadar çıkış kodu 1 olur. Kopyayı tutan makinede aşağıdaki komut, her birini geri getiren veya silen komutlarla birlikte gösterir:

```bash
sudo renet repository put-aside --list
```

Güncellemeden sonraki ilk aktarım, daha önceki hiçbir aktarım kayıt bırakmadığı için bir kez bir kopyayı kenara ayırabilir. Her depo için bir kopya saklanır. İkinci bir kopya için şüphe doğarsa aktarım reddedilir.

Yedekte bekleyen bir kopyayı başlatmak onu kullanmak sayılır ve ona yapılacak bir sonraki push reddedilir. Yedekte bekleyen kopyayı denemek için orada kopyayı fork'layın ve fork'u başlatın.

Bir yazma, zaman damgasına göre değerlendirilir. rdc, dizin tabanlı bir depodaki bir dosyaya tam eski zamanını geri veren bir yazmayı görmez; `rsync --inplace -t` veya bir VeraCrypt konteyneri bunu yapabilir.

Pull önce boş alanı denetlemez. Çeken makinede deponun boyutu kadar alana ihtiyaç duyabilir. Disk dolarsa pull başarısız olur, indirdiği kaldırılır ve oradaki kopya olduğu gibi kalır.

Buna aktarımı başlatan rdc karar verir; bu yüzden push yapan her bilgisayarın ve her işin güncel bir rdc kullanması gerekir.

## Bir gönderimin bıraktıklarını görme

```bash
rdc repo list --machine server-1
```

Kopya kendi adı altında görünür. Ham bir GUID'li ikinci satır, bir sonraki gönderimi artımlı yapan korunan temeldir. `rdc backup list --machine <machine>` yalnızca zamanlanmış çalıştırmaların `hot/` ve `cold/` klasörlerini okur; bu yüzden gönderilmiş bir kopyayı göstermez.

## Taşıma

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Taşıma iki aşamada aktarır: depo çalışırken toplu bir kopya ve fark için kısa bir durdurma. Depoyu taşır: sonrasında eski makinede hiçbir şey çalışmaz. Diski orada en az 7 gün, `--keep-source` ile ise bir kişi silene kadar saklanır. [Eski disk](/tr/docs/repositories-migrate#the-old-disk) bölümüne bakın. Push kaynağa dokunmaz.

| Seçenek | Etki |
|--------|--------|
| `--provision <provider>` | Hedefi `hetzner` veya `linode` gibi bir sağlayıcı üzerinden oluşturur |
| `--checkpoint` | Bu sürümde kabul edilmiyor. Uygulama kendi diskinden başlar |
| `--skip-dns` | DNS kayıtlarının güncellenmesini atlar |
| `--bwlimit`, `--delta-base`, `--strategy` | Push ile aynı |

## İlgili sayfalar

- [Yedekleme ve Geri Yükleme](/tr/docs/backup-restore)
- [Yedek İndirme](/tr/docs/backup-download)
- [Depolar](/tr/docs/repositories)
