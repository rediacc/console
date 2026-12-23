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
sourceHash: "f82c6ac1acdcbd91"
sourceCommit: "b8e332b73573133a282b5c508bc049af1fbeb581"
---

> **Işıklar Söndüğünde İşletmeniz Açık Kalır.**

**Not:** Bu, Rediacc'ın bu sorunu nasıl çözebileceğini gösteren bir **kullanım örneğidir**. Bir startup olarak bu senaryolar, tamamlanmış vaka çalışmalarından ziyade potansiyel uygulamaları temsil ediyor.

**Kriz Senaryosu:** 28 Nisan 2025'te İspanya ve Portekiz'i etkileyen, Fransa'daki hasarlı bir iletim hattının tetiklediği büyük bir elektrik kesintisi. Elektrik kesintisi kritik BT altyapısını çökerterek büyük bankaların ve teknoloji şirketlerinin sistemlerine erişimlerini kaybetmelerine neden oldu.

## Sorun

İberya elektrik şebekesi feci bir arıza kademesiyle karşı karşıya kaldı:

* **Fransa'nın güneybatısındaki bir yangın** kritik bir iletim hattına zarar verdi 
* Sınır ötesi ara bağlantıların **aniden kopmasından** kaynaklanan hasar 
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
