---
title: Ajan Tabanlı Operasyonlar
description: Rediacc web portalında bulgular, ekip gözcüsü, otomatik sohbetler, gözetimsiz pencere ve makine anahtarı ile riskleri, yığın etiketleri ve Geri bildirim paylaş.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: tr
sourceHash: "17d41d0fb69cd96a"
sourceCommit: "22965a8093b04bca39db5ec0fa47924c44ed51c9"
---

# Ajan Tabanlı Operasyonlar

Ajan tabanlı operasyonlar, bir ekibin makinelerindeki sorunları ekibin görüp işleyebileceği işe dönüştürür: durmuş bir servis, sürekli çöken bir konteyner, başarısız bir yedek, açıkta kalmış bir bileşen ya da bozuk bir ajan, her biri için ortak bir sohbet açar. Bunları bulan kontroller deterministiktir ve hiçbir model çağırmaz. Model yalnızca bir kişinin tıklamasından sonra çalışır.

## Bulgular

Her sorun; kaynağı, kodu, önem derecesi ve öznesi olan bir bulgudur. Kaynaklar advisory, health, backup, forensics ve feedback'tir. Önem derecesi info, warning, error veya critical olur.

Her kod, ajanın ne kadar özerkliğe sahip olacağını belirleyen bir düzeltme sınıfına eşlenir:

- **Auto-safe.** Bir konteyneri yeniden başlatmak ya da kullanılmayan imajları temizlemek gibi düşük riskli onarımlar. Bir ekip üyesi başındayken ve gözetimsiz pencere içinde çalışabilir.
- **Auto-with-backup.** Yalnızca başarılı bir anlık görüntüden sonra ve yalnızca bir kişi soru kartını yanıtladıktan sonra çalışır.
- **Operator-only.** Sohbet tam komutu yazdırır ve hiçbir zaman çalıştırmaz.

Her advisory düzeltme stratejisi otomatik sınıfların dışındadır ve her zaman sorulur. Bkz. [Güvenlik Bültenleri](/tr/docs/security-advisories).

Sunucu kodları, önem derecelerini, durumları ve karmalanmış özneleri tutar; böylece sayaçlar ve sohbet listeleri sayfa yenilemesinden, başka bir üyenin cihazından ve süresi dolmuş bir kilit açmadan etkilenmez. Depo adları, konteyner adları, günlük satırları ve diğer tüm ayrıntılar şifreli sohbet gövdesinde kalır ve yalnızca yapılandırmanın kilidi açıldıktan sonra okunabilir.

Bir bulgu open, fixing, fixed, snoozed veya dismissed durumundadır. Ortadan kalkan bir bulgu sohbetini çözüldü olarak günceller ve saklar.

Yedek hataları, sabit bir listeden bir neden kodu olarak gelir; örneğin depolamaya ulaşılamıyor, kimlik doğrulama başarısız, kota aşıldı, anlık görüntü başarısız ya da zaman aşımı. Serbest metin ayrıntısı makinede yapılandırmanın genel anahtarıyla şifrelenir ve makineyi hiçbir zaman açık halde terk etmez.

## Ekip Gözcüsü

Bir ekip yöneticisi, kontrol aralığını ekip ayarlarında belirler: kapalı, 15 dakikada bir, 30 dakikada bir, 1 saatte bir ya da 4 saatte bir. Varsayılan kapalıdır.

Kontroller, konsolu açık ve kilidi açılmış bir ekip üyesinin tarayıcısında çalışır. Böyle bir üye yoksa hiçbir şey çalışmaz. 1 saatlik aralıkla, 09:10'da duran bir konteyner 10:10'a kadar bir sohbet açar.

Her ekibin tek bir kontrol kiralaması vardır. Kilidi açılmış bir oturum onu üstlenir, her dakika yeniler ve kilitlenince ya da kapanınca bırakır. İkinci bir üyenin oturumu kiralamayı görür ve boşta kalır; böylece bir kontrol hiçbir zaman iki kez çalışmaz. Sahibi sekmeyi kapatırsa kiralama sona erer ve kilidi açılmış başka bir oturum devralır.

Bir çalıştırma makine sağlığını, depo sağlığını, başarısız konteynerlerin adli verilerini ve ekibin yedek durumunu okur, her sonucu bir bulguya eşler ve sunucuya yalnızca kodları, önem derecelerini ve karmalanmış özneleri gönderir.

## Otomatik Sohbetler

Yeni ya da değişmiş her açık bulgu tam olarak bir otomatik sohbet açar veya günceller. Sohbet, bulgudan oluşturulan deterministik bir metinle başlar; örneğin konteyner, deposu, çıkış kodu ve son günlük satırları.

Otomatik sohbetler tüm ekiple paylaşılır ve sohbet geçmişinin **Otomatik** bölümünde, Sabitlenenlerin üstünde, her birinin önem derecesi ve durumuyla listelenir. Her üye birini açıp ona istem yazabilir.

Bir yanıt, modeli o üyenin kendi yapay zekâ sağlayıcısında başlatan onay tıklamasıdır. Auto-safe bir düzeltme tek tıklık bir eylem olarak görünür. Diğer her düzeltme soru kartından geçer ve onaylayıcı için işaretlenmiş bir kartı bir ekip yöneticisi yanıtlar. Bkz. [Onaylar](/tr/docs/security-advisories#approvals).

Üstlenme, bir bulgu üzerinde çalışan üyeyi işaretler; böylece ikinci bir üye kimin ilgilendiğini görür ve başka bir sohbet başlatmak yerine aynı sohbete katılır.

## Gözetimsiz Pencere

Varsayılan olarak, kimse yokken hiçbir şey olmaz. Bir ekip yöneticisi ajanın sabit bir pencere boyunca çalışmayı sürdürmesine izin verebilir.

Kilit açılırken yönetici **Kimse yokken ajan çalışsın** kutusunu işaretler ve 8, 12 ya da 24 saat seçer. Önce tehlike onay kutusu işaretlenmelidir. Onay kutusu başta işaretsizdir ve kabul; metin sürümü, zaman, kullanıcı ve kuruluşla birlikte kaydedilir. Yeni bir metin sürümü bir sonraki kullanımdan önce yeniden sorar.

Pencere süresince:

- Yürütücü, pencere bitene kadar yapılandırma anahtarını yalnızca bellekte tutar, diskte asla.
- Kontrolleri ekip aralığında çalıştırır ve yalnızca auto-safe düzeltmeleri uygular.
- Diğer her düzeltme, her advisory stratejisi ve veri kaybettirebilecek her seçim, otomatik sohbette bir soru kartı olarak bekler; ekip yöneticileri bir bildirim ve bir uyarı alır.
- Yürütücü her 2 dakikada bir kalp atışı gönderir. 10 dakika boyunca kalp atışı olmayan bir pencere durdu olarak işaretlenir, bir agent-stopped bulgusu açılır ve pencereyi açan yönetici ile ekip yöneticileri uyarılır.

Pencerenin sonunda yürütücü yeni iş başlatmaz ve pencereyi açan yöneticiye sorar: geçerli görev tamamlanana kadar devam et ya da konteyneri şimdi kaldır. Devam etmek, çalışan görevin en fazla 2 saat içinde bitmesine izin verir ve ardından konteyneri kaldırır. Her iki durumda da anahtar bırakılır ve ajanın sohbet geçmişi saklanır.

### Riskler

Kimse izlemezken ajan bir servisi durdurabilir, bir düzeltmenin dokunduğu verileri silebilir ya da yanlış bir değişiklik uygulayabilir. Rediacc yapay zekâ kullanır ve yapay zekâ hata yapabilir. Rediacc Koşulları, ajanın bir pencerede yaptığı her şey için geçerlidir.

Yürürlükteki onay metni Rediacc tarafından gözden geçirilmiş olarak işaretlenene kadar mod her kurulumda kapalı kalır. O zamana kadar seçenek bu gerekçeyle devre dışıdır.

Veri kaybı adımlarını hiçbir pencere, izin ya da yetki kapsamaz. Her biri çalıştığı anda kendi sorusunu sorar.

## Kalıcı Makine Anahtarı

Bir kuruluş sahibi bunun yerine, pencere olmadan gözetimsiz kontroller için kuruluş anahtarının bir kopyasının kilidini açan, makinede tutulan bir anahtarı seçebilir. Aynı auto-safe sınırı ve aynı inceleme kapısı geçerlidir.

Tehlike metni daha katıdır: makinedeki anahtar, iptal edilene kadar kuruluşun tüm yapılandırmalarını okuyabilir. Kabul ayrıca kaydedilir, anahtar bir İptal Et düğmesiyle listelenir ve çalınan bir anahtar, sahibine mevcut ihlal bildirimiyle haber verilen bir ihlaldir. Yalnızca fiziksel ve idari olarak güvenilen bir makinede etkinleştirilmelidir.

## Yığın Etiketleri

Yığın etiketleri, bir deponun çalıştırdığı bileşenleri adlandırır; örneğin nginx, postgres ya da php. Rediacc'e hangi güvenlik uyarılarının depoyu ilgilendirdiğini söyler; böylece acil bir düzeltme önce doğru ekibe ulaşır ve ajan doğru bileşenden başlar. Şifrelenmeden saklanırlar.

Etiketler, bültenlerin kullandığı sabit bir bileşen listesinden gelir. Ayarlamanın iki yolu vardır:

- **Etiket öner.** Bir depoya tıklamak, compose dosyalarını, imajları, çalışan süreçleri ve paket yöneticilerini okuyan kısa bir ajan konuşması başlatır. Bir teknolojiden yalnızca söz eden belge kanıt değildir: bir etiket için çalışan bir süreç, bir imaj katmanı ya da kurulu bir paket gerekir. Önerilen her etiket bir satırlık kanıt taşır.
- **Elle seç.** Listedeki her bileşen ajan olmadan eklenebilir ya da kaldırılabilir.

Öneri, herhangi bir şey kaydedilmeden önce gösterilir. Her etiket onaylanır, düzenlenir ya da reddedilir.

## Geri Bildirim Paylaş

**Geri bildirim paylaş**, yazma alanının artı menüsünde kendi simgesiyle durur. Bir yürütücü çöktüğünde, bir tur başarısız olduğunda ya da bir sayfa hatası oluştuğunda sohbet, geri bildirim paylaşılıp paylaşılmayacağını soran küçük bir kart gösterir. Karta tıklanana kadar hiçbir model çağrısı yapılmaz.

Ajan kullanıcıyla soru kartları üzerinden görüşür: ne bekleniyordu, ne ters gitti ve nasıl daha iyi olabilir. Ardından hassas ayrıntıları temizlenmiş bir rapor taslağı hazırlar. Taslak düzenlenebilir ve onaylanana kadar Rediacc'e hiçbir şey gönderilmez. Gerçek bir hata yaşanmış konuşma, hatayı adlandıran bir taslak üretir.

## Yapay Zekâ Notu

Sohbet çubuğunun altındaki bir satırda "Rediacc yapay zekâ kullanır ve hata yapabilir." yazar ve bu sayfaya bağlanır.
