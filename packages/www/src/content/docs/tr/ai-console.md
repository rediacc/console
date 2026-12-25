---
title: Web Portalında Yapay Zeka
description: Rediacc web portalındaki konsol asistanı sohbeti, yapay zeka sağlayıcı listesi ve yapay zeka kullanımı ile kredi sayfası.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: tr
sourceHash: "07363a9a4d1aebb3"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Web portalında üç yapay zeka sayfası bulunur: asistan sohbeti, sohbetin yararlandığı sağlayıcı listesi ve model kullanımını ile Rediacc yapay zeka kredi bakiyesini bildiren bir sayfa. Sohbet, yapay zeka profilini şifreli yapılandırmadan okur; bu yüzden yapılandırma kilitliyken gönderme devre dışıdır ([Yapılandırma Depolama](/en/docs/config-storage)).

## Asistan Sohbeti

**/account/console/ai** adresindeki sohbet, organizasyonun altyapısını [web konsolu](/en/docs/web-console) ile aynı komutlar üzerinden okuyabilen ve yönetebilen bir modelle yapılan konuşmadır. Hangi depoların çalıştığı, her yedeğin en son ne zaman çalıştığı veya sağlıksız bir şey olup olmadığı gibi sorulara yanıt verir ve yanıta göre harekete geçer.

1. Sohbeti açın ve bir soru ya da talimat yazın. Stop, hâlâ akmakta olan bir yanıtı sonlandırır.
2. Bir kaynağı adlandırmayı atlamak için sohbeti bir makine veya depo sayfasından açın; bu, onu bağlam olarak ekler.
3. İsteğe bağlı olarak modeli ve çabayı seçin. İkisi de varsayılan olarak sağlayıcı profilinden gelir ve sonraki mesaja uygulanır.
4. Sohbetin onay için beklettiği her komutu kontrol edin. Sohbet tam komutu gösterir ve onay, o komutu bir kez çalıştırır. Bazı onaylar için passkey dokunuşu gerekir. Dangerously allow, yapay zekanın önerdiği komutları kapsamaz ([Onaylar](/en/docs/config-storage#approvals)).

Yapay zeka yanılabilir. Bazı adımlardan önce sorar, diğer adımlar ise sorulmadan çalışabilir: günlükleri ve dosyaları okur, yedek anlık görüntüleri alır, fork oluşturur ve bir fork içinde geri alınabilen değişiklikler yapar. Bir fork içinde izin verilen bir kabuk komutu, oradaki dosyaları silebilir. Başlamadan önce test edilmiş bir yedeğiniz olsun.

Düzenlenen bir mesaj önceki sürümü saklar ve sürüm okları dallar arasında gezinir. Konuşmalar son kullanıma göre listelenir; sabitlenebilir, yeniden açılabilir ve silinebilir. Kayıtlı bir konuşmayı açmak için yapılandırmanın kilidinin açık olması gerekir. Yanıtın yanındaki token sayaçları girdi ve çıktı token'larını gösterir; sağlayıcı Rediacc yapay zekası olduğunda bir kredi rozeti bakiyeyi gösterir.

## Yapay Zeka Sağlayıcıları

**/account/console/ai-providers** adresindeki liste, asistanın hangi modelleri kullanabileceğine karar verir. Sağlayıcı bir profildir: bir ön ayar (Anthropic veya özel bir uç nokta gibi), bir temel URL, bir model, en büyük çıktı boyutu ve isteğe bağlı bir varsayılan çaba. Anahtarlar şifreli yapılandırmaya yazılır. Barındırılan komut hizmetimizi kullanırsanız, hizmet sağlayıcınızı çağırmak için onları çalışma belleğinde açar; hesap sunucumuz onları yalnızca şifreli biçimde saklar. Kendi hizmetinizi çalıştırıyorsanız sunucularınızda kalırlar.

1. **Add provider**'ı seçin, profili doldurun ve kaydedin. Edit mevcut bir profili değiştirir; boş bırakılan anahtar, saklı olanı korur.
2. **Test**'i seçin. Gerçek bir çağrı bir test aracı kullanmalı ve yanıt vermelidir. Sonuç; geçti veya kaldı bilgisini nedeniyle, HTTP durumunu, gecikmeyi ve gözlemlenen yetenekleri (akış, araçlar) gösterir.
3. Asistanın başlayacağı profili belirlemek için **Make default**'u seçin. **Remove** onu yapılandırmadan siler.

Sağlayıcılar bir yapılandırmaya bağlıdır. Organizasyon sağlayıcıları, kendine ait olmayan her ekibe uygulanır; ekip sağlayıcıları ise o ekip için önceliklidir. Organizasyonun sağlayıcılarını sahipler ve yöneticiler, ekibinkileri ekip yöneticileri yönetir. Aynı sayfadaki model politikası bloğu, üyelerin hangi modelleri kullanabileceğini kısıtlar.

## Yapay Zeka Kullanımı ve Krediler

Hesap ayarlarının AI sekmesi olarak gösterilen **/account/ai-credits** sayfası, model kullanımını ve Rediacc yapay zeka kredi bakiyesini bildirir.

1. Bir dönem seçin. Bu, her tablo için pencereyi belirler.
2. Kullanımı güne, modele ve üyeye göre okuyun: çağrılar, başarısız çağrılar ile girdi, çıktı ve önbelleğe alınmış token'lar. Sahipler ve yöneticiler her üyeyi görür, üyeler yalnızca kendilerini.
3. Dönemi indirmek için **Export CSV**'yi seçin.

Rediacc yapay zekasını içeren planlarda kredi partileri nelerin verildiğini, her birinin ne zaman sona erdiğini ve durumunu (active, expired veya refunded) gösterir. Düşük bakiye işaretlenir ve krediler destek aracılığıyla eklenir. Rediacc yapay zekası organizasyon için kapalıysa veya herkes için duraklatılmışsa sayfa bunu belirtir. Organizasyonun kendi sağlayıcı anahtarlarındaki kullanım da burada görünür.

## İlgili sayfalar

- [Ajan Operasyonları](/en/docs/agentic-operations)
- [Web konsolu](/en/docs/web-console)
- [Yapılandırma Depolama](/en/docs/config-storage)
