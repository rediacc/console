---
title: Ajan Operasyonları
description: Rediacc web portalındaki bulgular, ekip bekçisi, otomatik sohbetler, yığın etiketleri ve Geri Bildirim Paylaş.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: tr
sourceHash: "65ce84b8bfcd76de"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

Ajan operasyonları, bir ekibin makinelerindeki sorunları ekibin görebileceği ve harekete geçebileceği işe dönüştürür. Durmuş bir konteyner veya gecikmiş bir yedek gibi, kontrollerin bulduğu her sorun ortak bir sohbet açar. Bir güvenlik duyurusu ise bunun yerine bir vaka açar ve sohbeti, bir üye **Yapay zekâyla düzelt** seçtiğinde başlar. Sorunları bulan kontroller deterministiktir ve hiçbir model çağırmaz. Model yalnızca bir kişinin tıklamasından sonra çalışır.

## Bulgular

Her sorun; bir kaynağı (advisory, health, backup, forensics veya feedback), bir kodu, bir önem derecesini (info, warning, error veya critical) ve bir konusu olan bir bulgudur. Bir bulgu open, fixing, fixed, snoozed veya dismissed durumunda olur. Ortadan kalkan bir bulgu sohbetini çözüldü olarak işaretler ve saklar.

Her kod, ajanın özerkliğini sınırlayan bir düzeltme sınıfına eşlenir:

- **Auto-safe.** Bir konteyneri yeniden başlatmak veya kullanılmayan imajları temizlemek gibi düşük riskli onarımlar. Bir ekip üyesi başındayken ve bir [gözetimsiz pencere](/en/docs/agentic-operations-unattended) içinde çalışır.
- **Auto-with-backup.** Yalnızca başarılı bir anlık görüntüden sonra ve bir kişi soru kartını yanıtladıktan sonra çalışır.
- **Operator-only.** Sohbet tam komutu yazdırır ve asla çalıştırmaz.

Danışma niteliğindeki düzeltmeler hiçbir zaman otomatik değildir ([Güvenlik Duyuruları](/en/docs/security-advisories)).

Sunucu yalnızca kodları, önem derecelerini, durumları ve özetlenmiş (hash) konuları tutar. Depo adları, konteyner adları ve günlük satırları, yalnızca yapılandırmanın kilidi açıkken okunabilen şifreli sohbet gövdesinde kalır. Yedek hatası bir neden koduyla gelir ve serbest metin ayrıntısı makinede şifrelenir.

## Ekip bekçisini açma

1. Bir ekip yöneticisi ekip ayarlarını açar.
2. Kontrol aralığını belirleyin: kapalı (varsayılan), 15 dakika, 30 dakika, 1 saat veya 4 saat.

Kontroller, konsolu açık ve kilidi açılmış tutan tek bir ekip üyesinin tarayıcısında çalışır; böyle bir üye olmadan hiçbir şey çalışmaz. 1 saatlik bir aralıkta, 09:10'da duran bir konteyner 10:10'a kadar bir sohbet açar. Aynı anda yalnızca kilidi açılmış tek bir oturum kontrol çalıştırır.

## Otomatik sohbetler

Yeni veya değişmiş her açık bulgu, konteyner, çıkış kodu ve son günlük satırları gibi deterministik bir metinle başlayan bir sohbet açar veya günceller. Otomatik sohbetler ekiple paylaşılır ve sohbet geçmişinde Pinned'in üstündeki **Otomatik** bölümünde listelenir.

Bir yanıt, kullanılmakta olan yapay zekâ sağlayıcısının modelini başlatan onay tıklamasıdır. Auto-safe bir düzeltmede **Düzelt**, bulguyu tüm ekip için düzeltiliyor olarak işaretler ve sohbetini açar. Asistan bazı adımlardan önce size sorar, diğer adımlar ise soru sorulmadan çalışabilir ([Asistan Sohbeti](/tr/docs/ai-console#assistant-chat)).

## Yığın Etiketleri

Yığın etiketleri, bir deponun çalıştırdığı bileşenleri adlandırır; örneğin nginx, postgres veya php. Güvenlik uyarılarını doğru ekibe yönlendirirler. Şifrelenmeden saklanırlar ve sabit bir bileşen listesinden gelirler.

1. Bir depoda **Propose labels** seçin. Kısa bir ajan konuşması compose dosyalarını, imajları ve çalışan süreçleri okur. Bir etiket için kanıt olarak çalışan bir süreç, bir imaj katmanı veya yüklü bir paket gerekir ve her etiket bunun bir satırını taşır.
2. Her etiketi onaylayın, düzenleyin veya reddedin. Bundan önce hiçbir şey kaydedilmez.
3. Ya da ajan olmadan, bileşenleri listeden elle ekleyin ve kaldırın.

## Geri Bildirim Paylaş

**Geri bildirim paylaş**, yazma alanının artı menüsünde bulunur. Bir yürütücü çökmesinden, başarısız bir turdan veya bir sayfa hatasından sonra sohbet, bunu öneren bir kart da gösterir ve karta tıklanana kadar hiçbir model çağrısı yapılmaz. Ajan birkaç soru sorar, ardından hassas ayrıntıları temizlenmiş bir rapor taslağı hazırlar. Taslak onaylanana kadar hiçbir şey gönderilmez.

Sohbet çubuğunun altındaki bir satırda "Rediacc uses AI and can make mistakes." yazar ve bu sayfaya bağlantı verir.

## İlgili sayfalar

- [Gözetimsiz pencere ve makine anahtarı](/en/docs/agentic-operations-unattended)
- [Güvenlik Duyuruları](/en/docs/security-advisories)
- [Web Portalında Yapay Zekâ](/en/docs/ai-console)
