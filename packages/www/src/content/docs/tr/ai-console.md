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
sourceHash: "ec4ebd23e579d14a"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Web Portalında Yapay Zeka

Web portalında üç yapay zeka sayfası bulunur: asistan sohbeti, sohbetin yararlandığı sağlayıcı listesi ve model kullanımını ile Rediacc AI kredi bakiyesini gösteren bir sayfa. Aşağıdaki her bölüm sayfanın ne işe yaradığını ve başlıca eylemlerini anlatır.

## Asistan Sohbeti

**/account/console/ai** adresindeki asistan sohbeti, kuruluşun altyapısını [web konsolunun](/tr/docs/web-console) sunduğu komutların aynılarıyla okuyabilen ve yönetebilen bir modelle yapılan bir konuşmadır. Hangi depoların çalıştığı, her yedeğin en son ne zaman alındığı veya bir şeyin sağlıksız olup olmadığı gibi sorular için ve yanıta göre harekete geçmek için kullanılır.

Başlıca eylemler:

- **Soru sormak veya talimat vermek.** Mesaj kutusu iletiyi gönderir, Durdur ise hâlâ akmakta olan bir yanıtı keser. Boş sohbetteki başlangıç önerileri makineleri, depoları, yedekleri ve sağlık durumunu kapsar.
- **Bağlam eklemek.** Bir makine veya depo sayfasından açılan sohbet o kaynağı ekleyebilir, böylece soruda ad belirtmek gerekmez.
- **Model ve efor seçmek.** İki seçici de varsayılan olarak sağlayıcı profilinin kendi ayarını kullanır ve bir sonraki mesaja uygulanır.
- **Komutları onaylama.** Asistanın önerdiği, veriyi değiştiren veya silen her komut kendi onayını ister: sohbet komutun tamamını gösterir ve onay anahtarıyla tek dokunuş tam olarak o komutu bir kez çalıştırır. Bu, Dangerously allow dahil her modda geçerlidir; böylece asistan bir kişinin dokunuşu olmadan tehlikeli bir komut çalıştırmaz. Bkz. [Onaylar](/tr/docs/config-storage#approvals).
- **Düzenlemek ve dallandırmak.** Düzenlenen bir mesaj önceki sürümünü korur, sürüm okları dallar arasında gezinmeyi sağlar.
- **Geçmişi yönetmek.** Konuşmalar son kullanıma göre sıralanır, sabitlenebilir, yeniden açılabilir ve silinebilir. Kayıtlı bir konuşmayı açmak için yapılandırmanın kilidinin açık olması gerekir.

Sohbet yapay zeka profilini şifreli yapılandırmadan okur, bu yüzden yapılandırma kilitliyken gönderme devre dışıdır. Kilidi açmak için bkz. [Yapılandırma Depolama](/tr/docs/config-storage). Yanıtın yanındaki jeton sayaçları girdi ve çıktı jetonlarını gösterir; sağlayıcı Rediacc AI olduğunda bir kredi rozeti bakiyeyi gösterir.

## Yapay Zeka Sağlayıcıları

**/account/console/ai-providers** adresindeki sağlayıcı listesi, asistanın hangi modelleri kullanabileceğini belirler. Her sağlayıcı bir profildir: bir ön ayar (örneğin Anthropic veya özel bir uç nokta), bir temel URL, bir model, en büyük çıktı boyutu ve isteğe bağlı bir varsayılan efor. Anahtarlar şifreli yapılandırmaya yazılır ve Rediacc'e asla gönderilmez.

Başlıca eylemler:

- **Sağlayıcı ekle** profil formunu açar, Düzenle ise mevcut bir profili değiştirir. Boş bırakılan anahtar, kayıtlı olanı korur.
- **Sına** gerçek bir çağrı yapar; modelin bir sınama aracını çağırıp yanıt vermesi gerekir. Sonuç, başarıyı veya başarısızlığı nedeniyle, HTTP durumunu, gecikmeyi ve gözlenen yetenekleri (akış, araçlar) bildirir.
- **Varsayılan yap** asistanın başlangıçta kullandığı profili işaretler.
- **Kaldır** profili yapılandırmadan siler.

Sağlayıcılar bir yapılandırmaya bağlıdır. Kuruluş sağlayıcıları kendine ait sağlayıcısı olmayan her ekip için geçerlidir; ekip sağlayıcıları ise o ekip için önceliklidir. Kuruluşun sağlayıcılarını sahipler ve yöneticiler, ekibin sağlayıcılarını ekip yöneticileri yönetir. Kuruluş ayrıca aynı sayfadaki model ilkesi bloğundan üyelerinin hangi modelleri kullanabileceğini kısıtlayabilir.

## Yapay Zeka Kullanımı ve Krediler

Hesap ayarlarının Yapay Zeka sekmesi olarak görünen **/account/ai-credits** sayfası, modellerin ne için kullanıldığını ve Rediacc AI kredi bakiyesinin ne kadar olduğunu bildirir. Maliyeti kontrol etmek ve beklenmedik bir harcamayı fark etmek için kullanılır.

Başlıca eylemler:

- **Dönem seçmek.** Dönem seçici tüm tabloların zaman aralığını belirler.
- **Kullanımı okumak.** Kullanım gün, model ve üye bazında; çağrılar, başarısız çağrılar ile girdi, çıktı ve önbelleğe alınmış jetonlarla birlikte dökülür. Sahip veya yönetici tüm sağlayıcılardaki tüm üyeleri görür, üye ise yalnızca kendi kullanımını görür.
- **CSV dışa aktar** dönemin kullanımını indirir.
- **Kredi bakiyesini okumak.** Rediacc AI içeren planlarda bakiye ve kredi paketleri neyin verildiğini, her paketin ne zaman sona erdiğini ve durumunu (etkin, süresi dolmuş veya iade edilmiş) gösterir. Düşük bakiye işaretlenir, krediler destek aracılığıyla eklenir. Rediacc AI kuruluş için kapatıldığında veya herkes için duraklatıldığında sayfa bunu belirtir.

Kuruluşun kendi sağlayıcı anahtarlarıyla yapılan kullanım da, plan Rediacc AI kredisi içersin ya da içermesin, burada raporlanır.
