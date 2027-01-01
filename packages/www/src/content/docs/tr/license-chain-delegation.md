---
title: "Yetki Devri Sertifikaları"
description: "Şirket içi kurulumlardaki yetki devri sertifikaları için geçerlilik kuralları, tek etkin sertifika sınırı ve portal iş akışı."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: tr
sourceHash: "a3d1a527c6db0f6e"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Yetki Devri Sertifikaları

Yetki devri sertifikası, şirket içi bir kurulumun lisansları aboneliğin sınırları içinde kendi anahtarıyla imzalamasına yetki verir. Makineleri Rediacc hesap sunucusuna ulaşan kuruluşların buna ihtiyacı yoktur. **/account/delegation-certs** adresindeki portal sayfası her müşteriye görünür; plana göre yalnızca geçerlilik sınırları farklıdır.

## Sertifikanın taşıdıkları

Sertifika aboneliği adlandırır ve plan limitlerini içine işler: makineler, depo boyutu ve aylık düzenlemeler. Ayrıca toplam düzenleme için bir üst sınır, şirket içi sunucunun açık anahtarı, zincir başlangıç noktası ve geçerlilik penceresi belirler. Rediacc onu imzalar; bu yüzden düzenlenemez.

## Geçerlilik

| Plan | Varsayılan geçerlilik | Üst sınır |
|---|---|---|
| Ücretsiz | 15 gün | 30 gün |
| Professional | 60 gün | 120 gün |
| Business | 90 gün | 180 gün |
| Enterprise | 120 gün | 365 gün |

Süre istenmediğinde varsayılan uygulanır; üst sınır istenebilecek en uzun süredir. Destek ekibi bir abonelikte, hem varsayılanın hem üst sınırın yerini alan, 1 ile 365 gün arasında özel bir değer belirleyebilir. Her sertifika ayrıca abonelik bitiş tarihi artı 3 günlük ek süre ile sınırlanır; böylece aylık abonelikler faturalama döngüsüne hizalı sertifikalar alır.

Oluşturma iletişim kutusu, etkin süreyi önizler ve neden kısaltıldığını belirtir: plan üst sınırı, bir abonelik geçersiz kılması veya abonelik sonu.

Otomatik yenilenen kurulumlar, geçerliliğin yaklaşık üçte biri kaldığında yenilenir, ancak sona erme tarihinden, yapılandırılan gün sayısından (varsayılan 14) daha erken asla yenilenmez.

## Tek etkin sertifika

Bir aboneliğin en fazla bir etkin sertifikası olur. Her kurulum kotalarını kendi yerel defterine karşı uygular; bu yüzden birden fazla sertifika, uzlaştırma yolu olmadan kotayı çoğaltır. Üretim, staging ve felaket kurtarma gibi ortamların her biri için bir abonelik gerekir.

İkinci bir sertifika oluşturmak iki seçenekli bir iletişim kutusu gösterir:

- **Renew (önerilir).** Mevcut zinciri uzatır. Zaten verilmiş lisanslar çalışmaya devam eder.
- **Revoke and Create New.** Yeni bir zincir başlatır. Eski sertifika altında verilen lisanslar, geçerliliği bitince doğrulanmayı bırakır. Yalnızca farklı bir anahtarlı yeni bir kuruluma geçtikten sonra veya anahtar ele geçirildikten sonra kullanın.

Oluşturma, abonelik başına kayan 24 saatte başarısız denemeler dahil 10 denemeyle sınırlıdır. Portal ne zaman yeniden deneneceğini gösterir.

## Kim ne yapabilir

| Eylem | Sahip | Yönetici | Üye |
|---|---|---|---|
| Listeleme, görüntüleme, indirme | Evet | Evet | Evet |
| Oluşturma, iptal etme, otomatik yenileme token'ı üretme, internete kapalı bir yenilemeyi işleme | Evet | Evet | Hayır |

## Otomatik yenilemeyi etkinleştirme

Oturum açılmış hesap sertifikayı düzenlediğinde `rdc server install` bunu açar. Bir token oluşturur ve `UPSTREAM_URL` ile `UPSTREAM_API_KEY` değerlerini sunucunun ayarlarına yazar. Portalda bu token için bir düğme yoktur.

Token asla sona ermez ve hesaba erişim vermez: sertifikayı yenileyebilir ve anlık bildirim aktarımını açarsanız bu bildirimleri gönderebilir. Ortam ayarları [Şirket İçi Kurulum](/tr/docs/on-premise) sayfasındadır.

## İlgili sayfalar

- [Lisans Zinciri ve Yetki Devri](/tr/docs/license-chain)
- [İnternete kapalı yenileme ve denetim](/tr/docs/license-chain-air-gapped)
- [Şirket İçi Kurulum](/tr/docs/on-premise)
