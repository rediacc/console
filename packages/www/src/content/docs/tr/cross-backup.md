---
title: Çapraz Yedekleme Stratejisi
description: "Yedeklemeleriniz makinesi çöktüğü anda çöker. Rediacc anlık görüntüleri ayrı bir makineye çoğaltarak, tek bir disk arızasının tüm verileri ele geçirmesini engeller."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: tr
sourceHash: "f117f85c835ef55c"
sourceCommit: "080291626bc44ee7bc452f029b614dfd5c6ca319"
---

> **Felaket Geldiğinde Verileriniz Kurtulacak mı? Başka Bir Makinede Bir Kopya Tutun.**

**Not:** Bu, Rediacc'ın bu sorunu nasıl çözebileceğini gösteren bir **kullanım örneğidir**. Bu senaryolar tamamlanmış vaka çalışmalarından ziyade potansiyel uygulamalardır.

**Kriz Senaryosu:** Müşteri çağrısı sorunu açığa çıkarır: **disk arızası**. Uzak yedekleme sunucusunun en son yedeği **3 hafta öncesinden**. Yani, haftalarca veri kaybedilmiş.

## Sorun

Tek yedeği, koruduğu veriyle aynı makinede tutmak bir strateji değildir. Tek bir olay ikisini de yok edebilir:
* Donanım arızaları 
* Siber saldırılar 
* Savaş, deprem, yangın, sel gibi fiziki afetler 
* Tüm makineyi silen bir hata

**Çözüm Arayın:** 
* 20 TB verinin **uzak bir sunucuya** yedeklenmesine karar verilmiştir. 
* Ancak geleneksel yöntemlerle tam kopya **2 hafta** sürer ve bağlantıyı doldurur

## Krizin Etkisi

Bir müşteri aramasından sonra: 
* **Hizmetlerin çalışmadığı** fark edildi 
* Bir **disk hatası** algılandı 
* Uzak yedekleme sunucusu kontrol edildiğinde **son yedeğin 3 hafta önce alındığı** anlaşılmaktadır.

**Sonuçlar:** 
* Manuel disk kurtarma girişimleri **başarısız** 
* 3 haftalık veri kaybı nedeniyle **müşteri sözleşmeleri iptal edilmiştir** 
* Şirketin **itibarı ciddi şekilde zedelendi**

## Rediacc Çözümü

![Cross Backup Strategy](/img/cross-backup.svg)

### 1. **İlk Yedekleme** 
* İlk defa 20 TB verinin uzaktaki bir sunucuya aktarılması 2 hafta sürer

### 2. **Saatlik Çapraz Yedeklemeler** 
* Her saat diğer makinedeki kopya **güncel hale getirilir**, ancak **yalnızca değişen veriler** aktarılır

### 3. **Afet Senaryolarına Hazırlık** 
* Veriler **kıtalararası** sunuculara bile yedeklenebilir 
* Ana makine çökerse, son saatlik çalıştırmanın kopyası diğer makinede başlatılabilir

## Sonuç

**Zaman Tasarrufu:** 
* İlk aktarımdan sonra her çalıştırma 20 TB'ı yeniden değil, **yalnızca değişen verileri** gönderir
* Bir arıza, son çalıştırmadan sonraki değişiklikleri kaybettirebilir; çalıştırmalar zamanında biterse bu **en fazla 1 saattir**

**Maliyet Optimizasyonu:** 
* Her saatlik çalıştırma yalnızca değişikliklerinin gerektirdiği bant genişliğini kullanır

**Kesintisiz İş Sürekliliği:** 
* Ana sunucu çökerse kopya ikinci sunucuda başlar. Süre uygulamaya bağlıdır
