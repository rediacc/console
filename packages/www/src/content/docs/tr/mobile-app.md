---
title: Mobil Uygulama
description: Tarayıcıda ve mağaza uygulamasında uyarılar, sunucu ayarı, telefonla kilit açma ve Rediacc uygulamasının imzasız test sürümleri.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: tr
sourceHash: "8ec4ce92333883e2"
sourceCommit: "910deb4e3d0001d4d3a4c6641ed0cf525923f0ef"
---

# Mobil Uygulama

Rediacc uygulaması, web portalının etrafında ince bir yerel kabuktur. Hesabı barındıran sunucunun portalını açar, böylece her ekran o sunucuyla eşleşir.

## Uyarılar

Uyarılar yalnızca kimlik taşır, depo verisi asla taşımaz ve adını verdikleri onayı, vakayı ya da otomatik sohbeti açar.

- **Tarayıcı uyarıları** her kurulumda çalışır. Portal tarayıcıdan uygulama olarak kurulabilir ve sekme kapalıyken bile tarayıcı bir sistem bildirimi gösterir. Ayarlar kartından etkinleştirilir.
- **Mağaza uygulaması uyarıları**, Rediacc cloud'dan gönderilen yerel bildirimlerdir. Bir şirketin işlettiği kurulumlar bunları yalnızca yönetici aktarımı açtıktan sonra iletir. Aktarım bir kurulum kimliği ve anlamsız bir kimlik taşır, içerik asla taşımaz.

## Sunucuyu Seçme

İlk ekran, hesabın hangi Rediacc sunucusunda olduğunu sorar. Rediacc cloud eu, us ve asia bölgelerini sunar. Rediacc'i kendi işleten bir şirket kendi adresini girer, örneğin `https://portal.example.com`. Adres, kaydedilmeden önce sunucunun herkese açık bilgileri ve API sürümüyle karşılaştırılarak denetlenir. Birden çok sunucu kaydedilebilir ve uygulama seçili olanı açar.

## Telefonla Kilit Açma

Yapılandırmanın kilidi telefondaki bir passkey ile açılır. Uygulama, platformun passkey hizmetini PRF uzantısıyla çağırır; böylece anahtar cihazda türetilir ve sunucu onu hiçbir zaman görmez. Özel bir sunucuda iOS, sunucunun kendi sayfalarında sistemin web kimlik doğrulama sayfası üzerinden oturum açar.

## İmzasız Sürümler

Mağaza hesapları oluşana kadar test sürümleri imzasızdır: bir Android hata ayıklama APK'sı, bir Android paketi ve bir iOS simülatör sürümü. [İndirmeler sayfası](/tr/downloads) bunları SHA-256 sağlama toplamlarıyla listeler ve bir sürüm kurulmadan önce sağlama toplamıyla doğrulanmalıdır. Android sürümleri test kimlik bilgisi sağlayıcılı bir emülatörde çalışır; böylece kilit açma akışı fiziksel telefon olmadan test edilir.
