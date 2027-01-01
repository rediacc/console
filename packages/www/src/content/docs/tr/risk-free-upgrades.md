---
title: Risksiz Yükseltmeler
description: >-
  Anında fork'lar, zamanlanmış yedekler ve bir promote ile veritabanı
  yükseltmelerini risk olmadan test edin.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: tr
sourceHash: "723b6fe2c2aba9e6"
sourceCommit: "b8478c7ce6539c18f938db5312fe5a9b54b45ea7"
---

> **Her Şeyi Test Edin. Risk Yok. Güvenle Yükseltin.**

Kısa not: Rediacc'ın henüz canlı ortamda çalışan bir müşterisi yok. Bu, mimarinin bu senaryoyu pratikte nasıl işlediğini gösteren bir kullanım örneğidir ve gerçek bir dağıtımdan bir vaka çalışması değildir. Bu büyüklük, buna izin veren bir Enterprise siparişi gerektirir: böyle bir sipariş yoksa bir uygulama en fazla 1 TB tutabilir.

**Kriz Senaryosu:** Veritabanı yükseltmesi sırasında, eski sürüme dönmeyi veya yeni sürüme geçmeyi engelleyen **beklenmeyen bir hata** oluştu. Müşteriler sistemlere erişemedi ve 5000'den fazla çalışan çalışamadı. Tek çözüm tam bir sistem geri yükleme yapılmaktan geçiyordu ve bu işletme çevrimdışıyken mühendis saatlerine mal oldu.

## Sorun

Mehmet, ekibi çevrimdışı alamayan üretim veritabanlarını yönetiyor. Bugün bir **100 TB PostgreSQL veritabanını sürüm 13'ten 14'e yükseltme** yapıyor. Planı:

1. **Yedek alın** → Ancak veri boyutu nedeniyle yedekleme **birkaç gün** sürer 
2. **Yükseltmeyi hafta sonu yapın** → Departmanlara **Cumartesi 01:00-05:00** arasında kesinti bildirilir.

## Krizin Etkisi

* Yükseltme sırasında **beklenmeyen bir hata** oluştu 
* Veritabanı **eski sürüme geri dönemez veya yeni sürüme geçemez** 
* Dış destek ekipleri bile sorunu çözemiyor

**Etkiler:** 
* Müşteriler **ödeme ve sipariş sistemlerine erişemez** 
* Şirket çalışanları (**5000+ kişi**) çalışamaz 
* **İtibar kaybı** ve şikayetlerin artması başlıyor

**Geçici Çözüm:** 
* Son yedekleme **yeni bir sunucuya** yüklenir → **Donanım maliyeti iki katına çıkar** 
* Perşembe ve Cuma verileri **yalnızca canlı ortamda** olduğundan veri kaybı meydana gelir 
* **Farklı versiyonlara sahip iki veri tabanı oluşturuldu** → Tutarsızlıklar artıyor

## Rediacc Çözümü

İşte Rediacc ile neler değişiyor:

![Risk-Free Upgrades](/img/risk-free-upgrades.svg)

### 1. **Anında Klonlama** 
* **100 TB'lik veritabanının bir kopyası saniyeler içinde oluşturulur** 
* Yükseltme testleri **canlı sistemi etkilemeden** gerçekleştirilir

### 2. **Zamanlanmış Yedekler** 
* Saatlik bir [yedekleme stratejisi](/tr/docs/backup-restore-schedules) her saat için bir geri yükleme noktası tutar ve her çalışma yalnızca değişen hücreleri yükler
* Provada başarısız olan bir adım yeni bir fork'tan yinelenir; yedekler canlı sistem için geri yükleme noktalarıdır, hangi adımın başarısız olduğunun kaydı değildir

### 3. **Promote** 
* Yükseltme fork'ta başarısız olursa **canlı ortam etkilenmez** 
* Başarılı olursa `rdc repo promote`, fork'un verisini canlı deponun kimliği altına alır ve eski veriyi bir yedek fork olarak saklar; böylece o fork'un bir promote'u geri döndürür
* Promote, değiştirme için iki depoyu da durdurur. Canlı sistemin fork'tan sonra yaptığı yazmalar, yükseltme canlı depoda yinelenmedikçe ya da yazmalar önce dondurulmadıkça (`rdc repo freeze`) promote edilen veride yer almaz

## Sonuç

**Zaman ve Maliyet Tasarrufu:** 
* Prova için tam bir kopya **günler süren bir yedek yerine saniyeler** aldı; 100 TB'ın ilk yedeği ise yükleme süresi kadar sürer

**Risksiz Yükseltme:** 
* Hatalar önce fork'ta bulundu, **canlı sisteme dokunulmadan önce**

**Kısa, Planlı Kesinti:** 
* Tek kesinti, hafta sonu penceresi yerine promote'un durdur ve değiştir adımıdır
