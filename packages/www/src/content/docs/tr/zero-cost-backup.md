---
title: "Yalnızca Değişeni Kopyalayan Yedekler"
description: "Büyük bir veritabanını her gün yedekleyin ve yalnızca son çalıştırmadan beri değişen verileri saklayın."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: tr
sourceHash: "c81d9aebd85c1470"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

> **Her Gün Yedekleyin, Yalnızca Değişeni Kopyalayın.**

**Not:** Bu, Rediacc'ın büyük bir veritabanını nasıl yedeklediğini gösteren bir **kullanım örneğidir**. Henüz ödeme yapan müşterimiz bulunmayan bir startup'ız; bu nedenle bunu, ürünü tasarlarken öngördüğümüz bir senaryo olarak değerlendirin, tamamlanmış bir vaka çalışması olarak değil. Bu büyüklük, buna izin veren bir Enterprise siparişi gerektirir: böyle bir sipariş yoksa bir uygulama en fazla 1 TB tutabilir.

## Sorun

Mehmet bir e-ticaret şirketinde DevOps sorumlusudur. Ekip her gün 10 TB'lik veritabanının **tam kopyasını** alır.

**Eski yaklaşımın çöktüğü noktalar:**
* Her tam kopya **10 TB'ın tamamını yeniden** okur, gönderir ve saklar
* Günden güne az şey değişse de depolama alanı dolar
* Bir kopya saatler sürer ve mesaiye sarkar

## Krizin Etkisi

* Depolama maliyetleri BT bütçesi için **sürdürülemez** hale geldi 
* Yedekleme pencereleri mevcut bakım süresini aştı 
* Yedekleme işlemleri sırasında sistem performansı düştü 
* Eksik yedeklemelerden dolayı veri kaybı riski arttı

## Rediacc Çözümü

Mehmet Rediacc'ı buldu. Bununla:

![Yedekleme Şeması](/img/backup-optimization.svg)

### Akıllı Yedekleme Teknolojisi 
* Her yedek **tam yedek** gibi geri yüklenebilir, ancak fiziksel olarak yalnızca **değişen veriler** depolanır
* Örneğin, 10 TB'lik bir veritabanında **ortalama günlük 100 GB** değişiklik varsa, sistem **yalnızca bu 100 GB'ı kaydeder** 
* Her anlık görüntü, artımlı yedek zinciri olmadan **doğrudan geri yüklenir**. Rediacc'te saklanan gizli değerler onunla geri gelmez ve `rdc repo secret set` ile yeniden ayarlanır

### Temel Avantajlar

**1. Maliyet Tasarrufu** 
* Günde **100 GB** değişiklikle, bir aylık günlük yedekler ilk 10 TB'a **yaklaşık 3 TB** ekler; günlük tam kopyalar ise **300 TB** tutardı

**2. Her Teknoloji Yığınıyla Çalışır**
* Rediacc bir deponun tüm diskini yedekler, bu yüzden orada çalışan her veritabanıyla uyumludur, örneğin **MySQL, PostgreSQL, MongoDB** veya SQL Server
* Farklı sistemler için **ayrı teknik bilgiye** gerek yok

**3. Daha Hızlı Döngüler, Daha Az Donanım**
* Sonraki yedekler yalnızca değişenleri yükler, bu yüzden ilkinden kısa sürer
* Bu örnekte sonraki her yedek, tam kopyaya göre **%99 daha az veri** kopyalar (10 TB yerine 100 GB)

## Sonuç

Rediacc ile ekip:
* Bu örnekte bir ay sonra 300 TB yerine **yaklaşık 13 TB** yer kaplar
* Standartlaştırılmış yedekleme ve geri yükleme işlemleri 
* Farklı veritabanı sistemleri için **tek bir çözüm** ile tüm ihtiyaçlarını karşıladı
