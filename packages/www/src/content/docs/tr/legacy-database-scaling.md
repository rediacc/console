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
sourceHash: "2655892f756dd63a"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

> **Eski Veritabanınız Sizi Geride Tutuyor. Kırmadan Özgürleşin.**

**Not:** Bu, Rediacc'ın bu sorunu nasıl çözebileceğini gösteren bir **kullanım örneğidir**. Rediacc bir startup'tır ve bu senaryolar tamamlanmış vaka çalışmaları değil, potansiyel uygulamalardır.

**Kriz Senaryosu:** Kubernetes ile sunucuların 10 kez ölçeklendirilmesine rağmen performans yalnızca 2 kat arttı. Müşteriler yavaş sorgulama sürelerinden, tatmin edici sonuçlar alınamadan maliyetlerin artmasından ve itibarın risk altında olmasından şikayetçiydi.

## Sorun

Şirketin bulut ortamındaki hizmetleri **yanıt vermekte zorlanıyordu**. Çözüm olarak yazılım ekibi: 
* **Kubernetes ile yatay ölçeklendirme** yapıldı ve **sunucu sayısı 10 kat artırıldı** 
* Performans **yalnızca 2 kat** arttı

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

Sistem mühendisi Yüksel, Rediacc'ın çapraz yedekleme özelliğini kullanır:

![Eski Veritabanı Ölçeklendirmesi](/img/legacy-scaling.svg)

### 1. **Düzenli Veri Kopyaları**
* Eski veritabanındaki değişiklikler **10-15 dakika aralıklarla** diğer sunuculara aktarıldı** 
* Veritabanının tamamı değil, **yalnızca değişen veriler** aktarılır

### 2. **Sorgu Dağıtımı** 
* Okuma sorguları **birden fazla makineye dağıtıldı**. Bir kümede bunları Rediacc dağıtır. Tekil sunucularda ise uygulamanın onları oraya göndermesi gerekir
* Tutarlılığı sağlamak için yazma işlemleri **ana veritabanında** tutuldu

### 3. **Düşük Maliyetli Ölçeklendirme** 
* Eski veritabanı **değiştirilmeden** ek sunucularla desteklendi
* Yeni donanım alımına gerek yok → Maliyet optimizasyonu için **Bulut sunucular saatlik olarak kiralandı**

## Sonuç

**Performans Artışı:** 
* Okuma sorguları birkaç sunucuya dağılır, böylece ana veritabanı daha azını yanıtlar
* Gerektiğinde okuma sorguları için yeni sunucular eklenebilir

**Maliyet Kontrolü:** 
* Eski sistemin yeniden yazılması gerekmedi → **Finansal kaynaklar korundu**

**Zaman Kazanımı:** 
* Ne yeniden yazmaya ne de başka bir veritabanına geçmeye gerek vardır
* Kopyalar en fazla 15 dakika eskidir. Bu, raporlar ve aramalar için uygundur, en yeni veriyi isteyen sorgular için değildir
