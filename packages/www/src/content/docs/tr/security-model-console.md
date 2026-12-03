---
title: "Güvenlik Modeli: Konsol, Makineler ve Tarayıcı"
description: "Komut servisinin, makine geçişlerinin ve tarayıcının gizli değerleri nasıl koruduğu ve hiçbir tasarımın neleri durduramadığı."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: tr
sourceHash: "af1132aef1930d98"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Güvenlik modeli: konsol, makineler ve tarayıcı

Bu sayfa, web konsolundan çalıştırılan bir komutu neyin koruduğunu, insanların makinelere nasıl eriştiğini ve tarayıcının neyi koruduğunu kapsar. Daha geniş model [Güvenlik modeli](/en/docs/security-model) sayfasındadır.

## Komut servisi

Komut servisi, [web konsolu](/en/docs/web-console) için komutları çalıştırır ([Vekil ve Yürütücü](/en/docs/proxy-and-executor)).

- Tarayıcı, ona bir şey mühürlemeden önce, web uygulamasına ve CLI'a sabitlenmiş servisin imzalı anahtarını doğrular.
- Tarayıcının mühürlediği şey oturuma, organizasyona ve hedefe bağlıdır.
- Oturumlar 30 dakika boşta kalınca ve en fazla 8 saat sonra sona erer.
- Her komut ve çıktısı uçtan uca mühürlenir. Servis yalnızca her komutun ihtiyaç duyduğunu alır ve gözetimsiz işler yalnızca kendisi için onaylanan makineleri ve depoları alır.
- Kayıtlı ana makine kimliği olmayan bir makine, bir yönetici onu bir kez kaydedene kadar reddedilir: tara, ardından onayla.

Barındırılan servis yalnızca bir komutun ihtiyaç duyduğunu, dakikalar boyunca görür. Kendi sunucunuzda barındırılan bir servis ve CLI organizasyonun kendi ana makinelerinde çalışır; bu yüzden hiçbir Rediacc sistemi gizli değeri görmez.

## Makine erişimi

İnsanlar makinelere kısa ömürlü makine geçişleriyle erişir: yöneticilerin tuttuğu bir otorite altında düzenlenen, yaklaşık 8 saat geçerli SSH sertifikaları. Çıkarılan bir üye, geçiş sona erdiğinde ya da acil durum kesmesiyle hemen makine erişimini kaybeder.

## Tarayıcıda

- Organizasyon anahtarı tek bir arka plan çalışanı içinde kalır ve dışa aktarılamaz.
- Sayfalar gizli değerleri maskeli gösterir ve bir seferde bir değeri 2 dakika boyunca gösterir.
- Katı bir içerik güvenlik politikası, betiklere yalnızca web uygulamasının kendi kaynağından izin verir.

## Hiçbir tasarımın durduramadıkları

- Kişinin kendi kilidi açık tarayıcısındaki geliştirici araçları.
- Kilit açıkken sayfada çalışan bir betik.
- Güvenilmeyen bir sunucunun sunduğu kötü amaçlı bir web uygulaması.
- Sayfaya erişimi olan tarayıcı uzantıları.

## İlgili sayfalar

- [Güvenlik modeli](/en/docs/security-model)
- [Web konsolu](/en/docs/web-console)
- [Vekil ve Yürütücü](/en/docs/proxy-and-executor)
