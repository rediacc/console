---
title: Zaman Yolculuğu Kurtarma
description: "Haftalar önce silinen verileri depo anlık görüntülerinden kurtarın; normal yedeklemeler o noktayı geçmiş olsa bile."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: tr
sourceHash: "56c06a26fc47d2f6"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

> **Başkaları Verilerini Sonsuza Kadar Kaybedince, Zamanda Geriye Yolculuk Yapabilirsiniz.**

**Not:** Bu, Rediacc'ın bu tür sorunları nasıl ele aldığını gösteren bir **kullanım örneğidir**. Bir startup'ız. Bunlar ürünün tasarlandığı gerçekçi senaryolardır; önceden tamamlanmış müşteri vaka çalışmaları değil.

**Kriz Senaryosu:** Yeni işe alınan bir çalışan, 3 hafta önce canlı veritabanınızdaki kritik satırları **yanlışlıkla sildi**. Yedekleme sisteminiz yalnızca 2 haftalık geçmişi saklıyor. Normal bir kurulumda bu veri kaybolmuş demektir.

## Sorun

Mehmet, büyük bir e-ticaret platformunun veritabanını yönetiyor. Bir sabah müşteriler geçmiş sipariş kayıtlarının **görünmediğinden** şikayet etmeye başlıyor. Araştırıyor. Yeni işe alınan bir mühendis, 3 hafta önce canlı veritabanından kritik satırları **yanlışlıkla silmiş**; **test ortamı yerine canlı veritabanına bağlanmış**. Her DBA'nın ya bizzat yaşadığı ya da bir aceminin yaptığını izlediği klasik hata.

**Mevcut Yedekleme Sistemi:** 
* Haftada bir kez tam yedekleme alınır 
* **Artımlı yedeklemeler** günlük olarak kaydedilir

**Sorun:** Silme işlemi **tam yedekleme tarihinden önce** gerçekleşti, dolayısıyla kayıp veriler hiçbir yedek dosyasında yer almıyor. Günlük yedeklemeler **yalnızca en son verileri kaydeder**, dolayısıyla **silinen öğeler kurtarılamaz**.

## Krizin Etkisi

Kayıp veriler nedeniyle: 
* Müşteriler **geri ödeme isteklerini işleme koyamaz** 
* Ödeme sisteminde tutarsızlıklar meydana gelir 
* Şikayetler sosyal medyada hızla yayıldı

**Sonuçlar:** 
* Müşteri destek ekibi **yoğun baskı** altındadır 
* Şirketin itibarı **hızla zarar görüyor** 
* Elle veri kurtarma **verilerin yalnızca bir kısmını** geri getirir

**Ek Zorluk:** 
* Depolama maliyetlerini azaltmak için şirket **yalnızca son 2 haftalık yedekleri** saklıyor 
* Silinen veriler **son yedeklemelerde** yer almıyor

## Rediacc Çözümü

Mehmet'in Rediacc ile kurduğu zaman makinesi çözümü şu şekilde:

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Anlık görüntüler** 
* Rediacc her saat başı otomatik olarak sistemin anlık görüntüsünü alır 
* Bu anlık görüntüler aynı zamanda verilerin silinmesinden hemen önceki anları da kapsamaktadır

### 2. **Zamanda Geriye Dönmek** 
* Mehmet, `rdc backup restore --at` ile silme işleminden hemen önceki bir zamanı seçer
* 3 hafta önceki anlık görüntü, canlı veritabanının yanına yeni bir adla geri yüklenir. Süre, boyutuna bağlıdır

### 3. **Tam Kurtarma** 
* Geri yüklenen kopyada silinen satırlar hâlâ durur. Mehmet bunları canlı veritabanına geri kopyalar
* Geri yükleme, Rediacc'te saklanan gizli değerleri geri getirmez. Mehmet, kopyanın ihtiyaç duyduklarını `rdc repo secret set` ile yeniden ayarlar

## Sonuç

* Silinen satırlar **canlı veritabanına geri döndü**
* Canlı veritabanı geri yükleme sırasında **çalışmaya devam etti**
* Saatlik her anlık görüntü **yalnızca değişen verileri** sakladı
