---
title: Eski Veritabanı Ölçeklendirme
description: "Eski veritabanlarını taşımadan ölçeklendirin: verileri düzenli olarak başka sunuculara kopyalayın ve okuma sorgularını dağıtın."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: tr
sourceHash: "f172e9770cdb71aa"
sourceCommit: "8b37b0a2c25c0ba7e5a8a63c8d3ed0da48b78a10"
---

> **Eski Veritabanınız Sizi Geride Tutuyor. Kırmadan Özgürleşin.**

**Not:** Bu, Rediacc'ın bu sorunu nasıl çözebileceğini gösteren bir **kullanım örneğidir**. Bir startup olarak bu senaryolar, tamamlanmış vaka çalışmalarından ziyade potansiyel uygulamaları temsil ediyor.

**Kriz Senaryosu:** Kubernetes ile sunucuların 10 kez ölçeklendirilmesine rağmen performans yalnızca 2 kat arttı. Müşteriler yavaş sorgulama sürelerinden, tatmin edici sonuçlar alınamadan maliyetlerin artmasından ve itibarın risk altında olmasından şikayetçiydi.

## Sorun

Şirketin bulut ortamındaki hizmetleri **yanıt vermekte zorlanıyordu**. Çözüm olarak yazılım ekibi: 
* **Kubernetes ile yatay ölçeklendirme** yapıldı ve **sunucu sayısı 10 kat artırıldı** 
* Ancak performans **yalnızca 2 kat** arttı

**Darboğaz Tespiti:** 
* Sorunun kaynağının **ölçeklendirilemeyen eski bir veritabanı** olduğu anlaşıldı 
* Veritabanı modern mimarilerdeki gibi dağınık bir şekilde çalışamıyordu

**İkilem:** 
* Modern bir veritabanına geçiş **yıllar sürebilir** → Kodun yeniden yazılması, veri geçişi ve test süreçleri gerekiyordu 
* Maliyet ve zaman kaybı kabul edilemezdi

## Krizin Etkisi

* Müşteriler **yavaş sorgu süreleri** nedeniyle şikayetçi 
* Sunucu maliyetleri artıyor ancak **performans tatmin edici değil** 
* Rekabetçi bir piyasada **itibar kaybı** riskinin artması

## Rediacc Çözümü

Rediacc'ın çapraz yedekleme özelliğini kullanan sistem mühendisi Yüksel:

![Eski Veritabanı Ölçeklendirmesi](/img/legacy-scaling.svg)

### 1. **Düzenli Veri Kopyaları**
* Eski veritabanındaki değişiklikler **10-15 dakika aralıklarla** diğer sunuculara aktarıldı** 
* Veritabanının tamamı değil, **yalnızca değişen veriler** aktarılır

### 2. **Sorgu Dağıtımı** 
* Okuma sorguları **birden fazla makineye dağıtıldı** 
* Tutarlılığı sağlamak için yazma işlemleri **ana veritabanında** tutuldu

### 3. **Ücretsiz Ölçeklendirme** 
* Eski sistem **değiştirilmeden** ek sunucularla desteklendi 
* Yeni donanım alımına gerek yok → Maliyet optimizasyonu için **Bulut sunucular saatlik olarak kiralandı**

## Sonuç

**Performans Artışı:** 
* Okuma sorguları birkaç sunucuya dağılır, böylece ana veritabanı daha azını yanıtlar
* Gerektiğinde okuma sorguları için yeni sunucular eklenebilir

**Maliyet Kontrolü:** 
* Eski sistemin yeniden yazılmasıyla elde edilen tasarruf → **Finansal kaynaklar korundu**

**Zaman Kazanımı:** 
* Ne yeniden yazmaya ne de başka bir veritabanına geçmeye gerek vardır
* Kopyalar en fazla 15 dakika eskidir. Bu, raporlar ve aramalar için uygundur, en yeni veriyi isteyen sorgular için değildir
