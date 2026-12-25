---
title: Kesinti Sırasında Bankacılık Sürekliliği
description: >-
  Kıtalararası veri yansıtma ile elektrik kesintileri sırasında bankacılık
  operasyonlarınızı sürdürün.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: tr
sourceHash: "deb68d9e91d5ad5a"
sourceCommit: "b8e332b73573133a282b5c508bc049af1fbeb581"
---

> **Işıklar Söndüğünde İşletmeniz Açık Kalır.**

**Not:** Bu, Rediacc'ın bu sorunu nasıl çözebileceğini gösteren bir **kullanım örneğidir**. Rediacc bir startup'tır ve bu senaryolar tamamlanmış vaka çalışmaları değil, potansiyel uygulamalardır.

**Kriz Senaryosu:** 28 Nisan 2025'te İspanya ve Portekiz'i etkileyen, İspanya şebekesindeki gerilimin hızla yükselmesinin ardından yaşanan büyük bir elektrik kesintisi. Elektrik kesintisi kritik BT altyapısını çökerterek büyük bankaların ve teknoloji şirketlerinin sistemlerine erişimlerini kaybetmelerine neden oldu.

## Sorun

İberya elektrik şebekesi feci bir arıza kademesiyle karşı karşıya kaldı:

* **Şebekedeki gerilim** hızla ve kontrolsüz biçimde **yükseldi**
* Çoğu İspanya'da olan elektrik santralleri **birbiri ardına devre dışı kaldı**
* İspanya ve Portekiz Avrupa şebekesinden **elektriksel olarak izole edildi**

**İşletmeler Üzerindeki Etkisi:** 
* İspanya genelindeki veri merkezlerinde **anında güç kaybı** yaşandı 
* Kontrol sistemi arızaları nedeniyle birçok lokasyonda yedek jeneratörler devreye giremedi 
* Bankacılık sistemleri çevrimdışı oldu ve ülke genelinde işlemler engellendi

**BT Altyapısı Zorlukları:** 
* **Yerel yedekleme sistemleri** aynı etkilenen bölgede bulundukları için etkisizdi 
* **Acil durum kurtarma prosedürleri** fiziksel sunuculara yerel erişime dayanıyordu 
* **İş sürekliliği planları** ülke çapında 4 saatten uzun süren elektrik kesintilerini hesaba katmıyordu

## Krizin Etkisi

BT hizmetindeki kesinti şunlara yol açtı: 
* Ülke genelinde **finansal işlemler gecikti**
* Kritik iş verilerine saatlerce ulaşılamadı
* Büyük e-ticaret platformları tamamen kapanıyor 
* Müşteri hizmetleri sistemleri birden fazla sektörde başarısız oluyor

## Rediacc Çözümü

Bir banka, başka bir kıtadaki ikinci bir merkezle şöyle hazırlanabilir:

![Banking Continuity During Blackout](/img/blackout-continuity.svg)

### 1. **Kıtalararası Veri Yansıtma** 
* Temel bankacılık veritabanlarının kopyaları **bir takvime göre** Amerika Birleşik Devletleri'ndeki veri merkezlerine gider
* Her kopya, son çalıştırması kadar eskidir. Sonraki değişiklikler içinde yoktur

### 2. **Sorunsuz Operasyonel Geçiş** 
* İspanya'daki sunucular elektriksiz kalınca ekip ABD sunucularında **kopyaları başlatır** ve alan adını oraya yönlendirir
* Müşteriler, kopyalar çalışana ve alan adı geçene kadar bir kesinti görür

### 3. **Uzaktan Hizmete Devam Etme** 
* Etkilenmeyen ülkelerdeki çağrı merkezleri, kopyalanan sistemlere erişip müşteri desteğini sürdürebilirdi 
* Mobil bankacılık uygulamaları alternatif veri merkezlerine bağlanarak işlevselliğini korurdu

## Potansiyel Sonuç

**İş Sürekliliği:** 
* Başka bir bölgede kopyası olan bir banka, yerelde elektrik hâlâ yokken müşterilerine yeniden hizmet verebilir

**Hizmet Sürekliliği:** 
* İkinci bir bölgesi olmayan kurumlar bunu yapamazken, o işlemleri işlemeye devam edebilirdi

**Finansal Koruma:** 
* Bir ödeme sisteminin devre dışı kaldığı her saat için biriken işlem başarısızlığı kayıplarından kaçınılırdı 
* Son kopyadan sonra yapılan değişiklikler, elektrik gelene kadar İspanya'daki sunucularda kalır
