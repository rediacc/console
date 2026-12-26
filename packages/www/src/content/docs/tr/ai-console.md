---
title: Web Portalında Yapay Zekâ
description: Rediacc web portalındaki konsol asistanı sohbeti, yapay zekâ sağlayıcı listesi ve yapay zekâ kullanımı ile kredi sayfası.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: tr
sourceHash: "68b625fcf225de60"
sourceCommit: "d52f64e6408198f440d11ed4e1d5c3c0eb67a570"
---

Web portalında üç yapay zekâ sayfası bulunur: asistan sohbeti, sohbetin yararlandığı sağlayıcı listesi ve model kullanımını ile Rediacc AI kredi bakiyesini bildiren bir sayfa. Sohbet, yapay zekâ profilini şifreli yapılandırmadan okur; bu yüzden yapılandırma kilitliyken gönderme devre dışıdır ([Yapılandırma Depolama](/tr/docs/config-storage)).

## Asistan Sohbeti

**/account/console/ai** adresindeki sohbet, kuruluşun altyapısını [web konsolu](/tr/docs/web-console) ile aynı komutlar üzerinden okuyabilen ve yönetebilen bir modelle yapılan konuşmadır. Hangi depoların çalıştığı, her yedeğin en son ne zaman çalıştığı veya sağlıksız bir şey olup olmadığı gibi sorulara yanıt verir ve yanıta göre harekete geçer.

1. Sohbeti açın ve bir soru ya da talimat yazın. Stop, hâlâ akmakta olan bir yanıtı sonlandırır.
2. Bir kaynağı adlandırmayı atlamak için sohbeti bir makine veya depo sayfasından açın; bu, onu bağlam olarak ekler.
3. İsteğe bağlı olarak modeli ve çabayı seçin. İkisi de varsayılan olarak sağlayıcı profilinden gelir ve sonraki mesaja uygulanır.
4. Sohbetin onay için beklettiği her komutu kontrol edin. Sohbet tam komutu gösterir ve onay, o komutu bir kez çalıştırır. Bazı onaylar için passkey dokunuşu gerekir. Riskli izin, yapay zekânın önerdiği komutları kapsamaz ([Onaylar](/tr/docs/config-storage#approvals)).

Yapay zekâ yanılabilir. Bazı adımlardan önce sorar, diğer adımlar ise sorulmadan çalışabilir: günlükleri ve dosyaları okur, yedek anlık görüntüleri alır, fork oluşturur ve bir fork içinde geri alınabilen değişiklikler yapar. Bir fork içinde izin verilen bir kabuk komutu, oradaki dosyaları silebilir. Başlamadan önce test edilmiş bir yedeğiniz olsun.

Düzenlenen bir mesaj önceki sürümü saklar ve sürüm okları dallar arasında gezinir. Konuşmalar son kullanıma göre listelenir; sabitlenebilir, yeniden açılabilir ve silinebilir. Kayıtlı bir konuşmayı açmak için yapılandırmanın kilidinin açık olması gerekir. Yanıtın yanındaki token sayaçları girdi ve çıktı token'larını gösterir; sağlayıcı Rediacc AI olduğunda bir kredi rozeti bakiyeyi gösterir.

## Yapay Zekâ Sağlayıcıları

**/account/console/ai-providers** adresindeki liste, asistanın hangi modelleri kullanabileceğine karar verir. Sağlayıcı bir profildir: bir ön ayar (Anthropic veya özel bir uç nokta gibi), bir temel URL, bir model, en büyük çıktı boyutu ve isteğe bağlı bir varsayılan çaba. Anahtarlar şifreli yapılandırmaya yazılır ve hesap sunucusu onları yalnızca şifreli biçimde saklar. Sohbet için barındırılan komut hizmeti, çalışma belleğinde yalnızca kullanılan sağlayıcının anahtarını açar ([neyi açtığı ve ne kadar süreyle](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Kendi barındırdığınız bir komut hizmetinde Rediacc bu anahtarları açamaz.

1. **Sağlayıcı ekle** öğesini seçin, profili doldurun ve kaydedin. Edit mevcut bir profili değiştirir; boş bırakılan anahtar, saklı olanı korur.
2. **Test et** öğesini seçin. Gerçek bir çağrı bir test aracı kullanmalı ve yanıt vermelidir. Sonuç; geçti veya kaldı bilgisini nedeniyle, HTTP durumunu, gecikmeyi ve gözlemlenen yetenekleri (akış, araçlar) gösterir.
3. Asistanın başlayacağı profili belirlemek için **Varsayılan yap** öğesini seçin. **Kaldır** onu yapılandırmadan siler.

Sağlayıcılar bir yapılandırmaya bağlıdır. Kuruluş sağlayıcıları, kendine ait olmayan her ekibe uygulanır; ekip sağlayıcıları ise o ekip için önceliklidir. Kuruluşun sağlayıcılarını sahipler ve yöneticiler, ekibinkileri ekip yöneticileri yönetir. Aynı sayfadaki model politikası bloğu, üyelerin hangi modelleri kullanabileceğini kısıtlar.

Her mesajda asistan, modele portalın dilini ve yazan kişinin rolünü gönderir. Bir sahip veya yönetici, kişinin adının, ekiplerinin adlarının ve kuruluşun adının da gönderilmesini açabilir. Bu, başlangıçta kapalıdır. E-posta adresleri eklenmez. Model bu bilgileri bir yanıtta tekrarlayabilir ve yanıtlar sohbetle birlikte kaydedilir.

## Rediacc AI

Rediacc AI, Enterprise planı için planlanıyor ve henüz kullanıma sunulmadı. Onunla bir kuruluşun kendi sağlayıcı anahtarına ihtiyacı yoktur. Modeli Rediacc seçer ve çağrıların ücreti kredilerle ödenir. Enterprise planıyla, model sağlayıcısının izin verdiği ülkelerde sunulacaktır.

1. Kullanıma sunulduğunda, bir sahip veya yönetici **/account/ai-credits** sayfasını açar ve Rediacc AI hakkındaki metni kuruluş adına kabul eder. Üyeler metni okuyabilir.
2. Onay aynı sayfadan veya [contact@rediacc.com](mailto:contact@rediacc.com) adresine e-posta gönderilerek geri çekilebilir. Bunun üzerine Rediacc AI kuruluş için kapatılır.

Sohbeti Anthropic Ireland, Limited yanıtlar ve Cloudflare, Inc. onu iletir. Bunlar Rediacc'ın alt işleyenleridir ve [Veri İşleme Sözleşmesi](/tr/data-processing-agreement) onların adlarını belirtir. Bilinen sırlar önce maskelenir; bilinmeyen sırlar ve kişisel veriler maskelenmez. Altı karakterden kısa sırlar her zaman maskelenmeyebilir. Rediacc AI hizmetini özel kategorilerdeki kişisel verilerle (örneğin sağlık verileri) veya meslek sırrı kapsamındaki bilgilerle kullanmayın. Metnin ve kayıtların ne kadar süre saklandığını [Gizlilik Politikası](/tr/privacy-policy) belirtir.

## Yapay Zekâ Kullanımı ve Krediler

Hesap ayarlarının AI sekmesi olarak gösterilen **/account/ai-credits** sayfası, model kullanımını ve Rediacc AI kredi bakiyesini bildirir.

1. Bir dönem seçin. Bu, her tablo için pencereyi belirler.
2. Kullanımı güne, modele ve üyeye göre okuyun: çağrılar, başarısız çağrılar ile girdi, çıktı ve önbelleğe alınmış token'lar. Sahipler ve yöneticiler her üyeyi görür, üyeler yalnızca kendilerini.
3. Dönemi indirmek için **CSV olarak dışa aktar** öğesini seçin.

Rediacc AI içeren planlarda kredi partileri nelerin verildiğini, her birinin ne zaman sona erdiğini ve durumunu (active, expired veya refunded) gösterir. Düşük bakiye işaretlenir ve krediler destek aracılığıyla eklenir. Rediacc AI kuruluş için kapalıysa veya herkes için duraklatılmışsa sayfa bunu belirtir. Kuruluşun kendi sağlayıcı anahtarlarındaki kullanım da burada görünür.

## İlgili sayfalar

- [Ajan Operasyonları](/tr/docs/agentic-operations)
- [Web konsolu](/tr/docs/web-console)
- [Yapılandırma Depolama](/tr/docs/config-storage)
