---
title: "nginx2root ve PHP RCE'leri: Canlı Sunucuyu Tek Akşamda Yamalamak, Önce Fork"
description: "İki günde iki kritik güvenlik sürümü. 43 konteynerden 6'sı gerçekten açıktaydı. Riskli yükseltme önce gerçek veri içeren bir kopyada prova edildi ve canlı ortam aynı akşam yamalandı."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - nginx
  - php
  - case-study
featured: true
language: tr
audience: "Kendi web uygulamalarını çalıştıran ve kritik bir CVE geldiğinde hızla yama yapması gereken ekipler"
readerProblem: "Kritik bir güvenlik bildirimi her konteyneri acil duruma çevirir ve en riskli yükseltmenin, kimsenin bozmayı göze alamayacağı veriler üzerinde test edilmesi gerekir."
benefit: "Önce gerçekten açıkta olan konteynerleri yamalayın ve riskli yükseltmeyi, canlı ortam değişmeden önce canlı ortamın tam bir kopyasında prova edin."
proofSource:
  - packages/www/src/content/blog/en/patching-nginx2root-and-php-fork-first.md
  - packages/www/src/content/docs/en/repositories-storage.md
  - packages/www/src/content/docs/en/tutorial-forking.mdx
sourceHash: "36e9d58066f15650"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **Özet.** nginx ve PHP aynı hafta kritik düzeltmeler yayımladığında, kendi web uygulamalarını çalıştıran bir ekibin önünde 43 konteynerlik bir liste ve tek bir akşam vardı. Savunmasız olanı açıkta olandan ayırmak acil durumu 6 konteynere indirdi, en riskli yükseltme önce canlı ortamın tam bir kopyasında prova edildi ve her şey aynı gece veri kaybı olmadan yamalandı.
>
> - **43 konteyner**, her birine ne çalıştırdığı sorularak dakikalar içinde kontrol edildi.
> - **13**'ü eski bir sürüm çalıştırıyordu. Yalnızca **6**'sına bir saldırgan ulaşabiliyordu.
> - En riskli yükseltme, sekiz sürümlük veritabanı migration'ı, önce **gerçek veri içeren bir kopyada** çalıştırıldı.
> - İndirme sırasında dolan bir disk, uygulama hizmet vermeye devam ederken **3,9 saniyede** çevrim içi büyütüldü.

## Sorun

18 Kasım'da nginx, **nginx2root** (CVE-2026-123007 ve dört kardeş uzaktan kod çalıştırma hatası) için düzeltmeler yayımladı. Başlıca hata HTTP/2 akış kontrolünde bulunuyor, CVSS 4.0'a göre 9.2 puan alıyor ve HTTP/2 açık olan 1.9.5 ile 1.31.8 arasındaki nginx sürümlerini etkiliyor. Diğerleri, bir proxy arkasında HTTP/3, mail proxy ya da `mirror` ile kullanılan resolver gerektiriyor. Aynı gün herkese açık bir kavram kanıtı ortaya çıktı.

19 Kasım'da PHP 8.5.13, 8.4.28, 8.3.37 ve 8.2.36 sürümlerini yayımladı. Oturum yönetimindeki ve saat dilimi önbelleğindeki en kötü hatalar kod çalıştırmayla sonuçlanabiliyor. İkinci bir grup yalnızca PHP-FPM'i etkiliyor.

Çok sayıda uygulama barındıran bir sunucuda iki günde iki güvenlik bildirimi, tanıdık bir tuzaktır. nginx ya da PHP içeren her konteyner acil durum gibi görünür ve en çok risk taşıyan yükseltme, test için en az zamanın kaldığı yükseltmedir.

## Ne değişir

- **Sürüme göre değil, maruziyete göre önceliklendirme.** Savunmasız, kodda hatanın bulunduğu anlamına gelir. Açıkta, bir saldırganın ona ulaşabildiği anlamına gelir. Bu gecenin işi yalnızca açıkta olan konteynerlerdir.
- **Gerçek veri üzerinde prova.** Fork, bir uygulamanın verisiyle birlikte saniyeler içinde oluşturulan ve canlı ortamdan yalıtılmış tam bir kopyasıdır. Riskli bir yükseltme önce orada çalışır; canlı ortam yalnızca zaten işe yaramış adımları görür.
- **Her değişiklikten önce bir geri dönüş noktası.** Yükseltmeden hemen önce alınan bir fork, yükseltme ters giderse geri dönüş yoludur.

## Nasıl görünür

### 1. Her konteynere ne çalıştırdığını sorun

İmaj tag'leri içinde hangi PHP'nin olduğunu söylemez ve bir dağıtım paketi bir güvenlik düzeltmesinden önce ve sonra aynı nginx sürümünü bildirebilir. Bu yüzden çalışan her konteynere, her seferinde bir depo olmak üzere doğrudan soruldu:

```bash
rdc term connect orders -c 'for c in $(docker ps --format "{{.Names}}"); do
  echo "$c: $(docker exec "$c" sh -c "nginx -v 2>&1; php -v 2>/dev/null | head -1")"
done'
```

![Triyaj hunisi: 43 konteyner, 13'ünde nginx veya PHP var, 13'ü eski sürümde, 6'sı açıkta](/img/blog-cve-triage-funnel.svg)

13 konteynerde nginx ya da PHP vardı ve 13'ü de düzeltmeden eskiydi. Bu, 13 acil durum gibi görünüyordu.

### 2. Savunmasız olanı açıkta olandan ayırın

![Trafik yolu: ziyaretçiler HTTPS ve HTTP/2 ile ters proxy'ye bağlanır, ters proxy her uygulamaya düz HTTP/1.1 iletir](/img/blog-cve-traffic-path.svg)

Uygulamaların önündeki ters proxy TLS'i ve HTTP/2'yi sonlandırır ve her uygulamayla düz HTTP/1.1 üzerinden konuşur. Uygulamaların içindeki nginx yapılandırmalarında HTTP/2, HTTP/3, `mirror` ya da mail proxy yoktu; bu yüzden nginx2root'un içeri girecek bir yolu yoktu. Bu konteynerler "bu hafta yamala" listesine geçti.

PHP hataları sıradan web isteklerinin içinde taşınır. Herkese açık üç web uygulaması PHP'yi bir Apache modülü olarak çalıştırıyor, internete açık duruyor ve bir yama sürümü geride kalıyordu. Bunların 6 konteyneri ilk sıraya alındı. Hiçbiri PHP-FPM kullanmadığı için yalnızca FPM'i etkileyen hatalar geçerli değildi.

### 3. Resmi düzeltmeyi bulun

Web makaleleri hangi imajların düzeltildiği konusunda birbirini tutmuyordu. Kesin cevabı kayıt deposu verir: resmi PHP tabanlı imajlar `PHP_VERSION` değerini imaj yapılandırmalarına yazar ve bu, imajı indirmeden okunabilir. Dağıtım paketi olarak gelen bir düzeltme için tek güvenilir cevap imajın içindeki paket build'idir (`dpkg-query -W nginx`), çünkü sürüm dizesi değişmez.

### 4. Riskli yükseltmeyi bir fork üzerinde prova edin

Küçük yama sürümleri düşük riskliydi. Bir uygulama, `accounting` sistemi, gerçek finansal veriler üzerinde veritabanı migration'ları içeren sekiz sürümlük bir atlama gerektiriyordu. Prova ona yapıldı:

![Önce fork ile devreye alma: geri dönüş noktası, test fork'u, yükselt ve kontrol et, sonra canlı ortam](/img/blog-cve-fork-first-rollout.svg)

```bash
rdc repo fork accounting --tag cve-test
rdc repo up accounting:cve-test --no-start   # mount only, start nothing yet
```

Fork başlatılmadan önce zamanlayıcısı ve iş kuyrukları compose dosyasında kapatıldı; böylece gerçek verinin bir kopyası gerçek müşterilere gerçek e-postalar gönderemezdi. Ardından fork tam yükseltmeyi çalıştırdı: migration'lar sorunsuz tamamlandı, sağlık uç noktası yanıt verdi ve giriş sayfası fork'un kendi URL'sinde yüklendi. Yeni imajın yamalı nginx paketini de taşıdığı ortaya çıktı; sürüm notlarının cevaplayamadığı tek soru buydu.

İmaj hâlâ eski paketi taşısaydı plan, fork'u silip bir sonraki build'i beklemekti; canlı ortam hiçbir şeyi düzeltmeyen bir yükseltme için hiç yeniden başlatılmamış olurdu.

### 5. Canlı ortam, her seferinde bir uygulama

Her uygulama aynı rutini izledi: bir geri dönüş noktası fork'la, düzeltilmiş tam tag'i pin'le, çek, `rdc repo up <app> -y` ile dağıt, uygulamanın kendi yükseltme adımını çalıştır, ardından içeriden (sürümler, migration'lar) ve dışarıdan (herkese açık URL) doğrula.

Bir imaj indirmesi `no space left on device` hatasıyla başarısız olduğunda depo, uygulama hizmet vermeye devam ederken büyütüldü:

```bash
rdc repo expand website --size 12G
# Repository expanded (3.9s)
```

## Kanıt

20 Kasım'da kendi canlı sunucumuzda ölçüldü:

| Ölçüm | Sonuç |
|---|---|
| Kontrol edilen konteynerler | 43 |
| Eski bir nginx ya da PHP çalıştıranlar | 13 |
| Gerçekten açıkta olanlar | 6 |
| O akşam yamalanan uygulamalar | 4 |
| Her uygulamanın konteynerlerinin yeniden ayağa kalkma süresi | 6 ila 66 sn |
| Çevrim içi depo büyütme, 8 GB'tan 12 GB'a | 3,9 sn |
| Sonrasında başarısız sağlık kontrolü olmadan çalışan konteynerler | 43'te 43 |

Güvenlik bildirimlerini okumaktan son kontrole kadar tüm süreç, oturum başlamadan önce operatörün verdiği canlı ortam erişimiyle `rdc` üzerinden çalışan bir yapay zekâ ajanı (Claude Code) tarafından yürütüldü. Ajan deneylerini kopyalar üzerinde yaptı; canlı ortam yalnızca zaten işe yaramış adımları gördü.

## Sınırlar

- **Geri dönüş noktaları hiç test edilmedi.** Her yükseltme işe yaradı, bu yüzden her değişiklikten önce alınan fork'lar hiç geri yüklenmedi. Hiç prova edilmemiş bir geri dönüş bir garanti değil, bir plandır.
- **Çalışan uygulamaların kopyaları çökme tutarlıdır.** Bir uygulama çalışırken alınan fork, elektrik kesintisinden sonraki durumun aynısını taşır. Veritabanları bundan toparlanır, ancak önce temiz bir kapatma daha temiz bir kopya verir.
- **Fork yazılımı prova eder, çekirdeği değil.** Fork'lar sunucunun çekirdeğini paylaşır, bu yüzden bir çekirdek ya da işletim sistemi güncellemesi bu şekilde test edilemez.
- **Önceliklendirme ağ yoluna bağlıdır.** "Açıkta değil" kararı, HTTP/2 proxy'de sona erdiği için geçerliydi. Farklı bir kurulum kendi kontrolünü gerektirir.
- **Değişken tag'ler eskimiş imajları gizler.** `docker compose up -d` zaten sahip olduğu bir imajı yeniden çekmez; bu yüzden değişken bir tag düzeltmeyi gösterirken sunucu eskisini tutmaya devam edebilir. Tam tag'leri pin'lemek çalışan sürümü görünür kılar.

## Sonraki adım

Önce fork rutini [fork'lama eğitimiyle](/tr/docs/tutorial-forking) başlar: bir fork, bir yükseltme, bir karşılaştırma.
