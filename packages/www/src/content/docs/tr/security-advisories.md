---
title: Güvenlik Bültenleri
description: Rediacc güvenlik bültenlerinin bir ekibe nasıl ulaştığı, etkilenmenin nasıl denetlendiği, düzeltmelerin nasıl seçilip onaylandığı ve alınanların nasıl kontrol edileceği.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: tr
sourceHash: "8117b50e44767293"
sourceCommit: "aa931698b82ad88411d3961713e3e40129811a40"
---

# Güvenlik Bültenleri

Rediacc, herkese açık güvenlik açığı kaynaklarını izler, önemli kayıtları derler ve her ekibe bir vaka olarak iletir. Bir vaka, ekibin konteynerlerinin etkilenip etkilenmediğini, kimin ilgilendiğini ve hangi düzeltmenin seçilip onaylandığını kaydeder.

## Kaynaklar ve Derlenmiş Akış

Portalı iki katman besler:

- **Kaynak kayıtları.** OSV veritabanı ve CISA'nın bilinen istismar edilen açıklar listesi; her kurulum bunları çeker. Ulaşılamayan bir kaynak, belirli bir saatten beri alınamadı olarak gösterilir, asla temiz olarak değil.
- **Derlenmiş bültenler.** Rediacc'in yayımladığı kayıtlar: etkilenen bileşenler ve sürüm aralıkları, bir maruziyet sondası, ana düzeltme istemi, bir önem derecesi, bilinen istismar işareti ve bir yayın işareti. İmzalı bir akış olarak çekilirler ve her kaydın imzası kullanılmadan önce doğrulanır. Akışa ulaşamayan bir kurulum, kaynak kayıtlarını temel düzeltme istemiyle göstermeye devam eder.

İnternetten yalıtılmış bir kurulum, bir akış dosyasını CLI'dan `rdc advisory import <file>` ile içe aktarır.

## Tercihler

Ayarlardaki **Güvenlik bültenleri** kartı, bir kullanıcının ne alacağını belirler:

- En düşük önem derecesi.
- Atlanacak bileşenler.
- Yayınların alınıp alınmayacağı.

Yayın, etkilenme kontrol edilene kadar bilinmediği için Rediacc'in her ekibe gönderdiği bültendir. Varsayılan alıcılar sahip ve ekip yöneticileridir; her kullanıcı vazgeçebilir. Yığın etiketi olan ekipler, etiketlerine uyan bültenleri de alır. Bkz. [Ajan Tabanlı Operasyonlar](/tr/docs/agentic-operations#stack-labels).

Bildirimi tarayıcı uyarıları iletir. Tarayıcı, sekme kapalıyken bile bir sistem bildirimi gösterir; örneğin "Onay gerekli". Uyarıda deponun verilerinden hiçbir şey yoktur. Bkz. [Mobil Uygulama](/tr/docs/mobile-app).

## Vaka Panosu

**/account/advisories**, bir ekibin vakalarını önem derecesi, bilinen istismar işareti, durum, etkilenen depolar ve kararları, üstlenmeyi kimin tuttuğu, ortak sohbet ile bekleyen sorular ve onaylarla birlikte listeler.

Bir vakanın durumu yeni, denetleniyor, etkilenmiyor, etkileniyor, sürüyor, onay bekliyor, düzeltildi, atlandı, ertelendi veya başarısız olur.

Eylemler:

- **Şimdi denetle** maruziyet denetimini çalıştırır.
- **Yapay zekâyla düzelt**, modeli üyenin sağlayıcısında başlatan onay tıklamasıdır.
- **Üstlen**, üzerinde çalışan üyeyi işaretler. Üstlenme 2 saat sürer ve her turda yenilenir. İkinci bir üye kimin tuttuğunu görür ve ortak sohbete katılır.
- **Gerekçeyle atla** ve 1, 7 veya 30 gün için **Ertele**.

## Maruziyet Denetimi

`rdc advisory check <advisory-id> [<repo-ref>...]`, bültenin sondasını konteynerler üzerinde model çağrısı yapmadan çalıştırır. Bir sonda bir ikili dosyanın sürümünü, bir paket sürümünü, bir imaj ortam değerini, bir yapılandırma eşleşmesini ya da bir konteynerin etiketleri ve yayımlanan portları üzerinden maruziyetini okur. Sonda serbest komut taşımaz, yalnızca izin verilen ikili dosyalar ve argümanlar içerir; imzası çalıştırılmadan önce denetlenir.

Her konteyner bir karar alır:

- **Açıkta**: etkileniyor ve erişilebilir.
- **Savunmasız, erişilemez**: etkileniyor ama erişilemiyor.
- **Etkilenmiyor.**
- **Bilinmiyor**: bilinmiyor olarak gösterilir, asla güvenli olarak değil.

## Düzeltme Stratejileri

Ajan uygun stratejileri, önerileni başa koyarak, kendi yanıtı için bir alanı olan tek bir soru kartı olarak sunar. Veri kaybı her birinde belirtilir.

| Strateji | Ne olur | Veri kaybı |
|---|---|---|
| Fork üzerinde dene, sonra yerinde uygula | Düzeltme önce bir fork üzerinde, ardından bir anlık görüntüden sonra depoda çalışır. Önerilir. | Başarıda yok. Anlık görüntüye geri dönmek sonraki yazmaları kaybeder. |
| Anlık görüntüyle yerinde | Anlık görüntü, uygula, doğrula. Yama düzeyindeki yükseltmeler için. | Geri dönüş sonraki yazmaları kaybeder. |
| Fork üzerinde düzelt, sonra yükselt | Fork yükseltilir ve eski veriler yedek fork olarak saklanır. | Fork ile yükseltme arasındaki yazmalar kaybolur. Kart aradaki farkı dakika olarak belirtir. |
| Yazma dondurmayla yükselt | Yazmalar dondurulur, son bir fork düzeltilip yükseltilir, ardından yazmalar çözülür. | Yok. Kesinti, dondurma süresine eşittir. |
| Yetişmeyle yükselt | Fork'tan sonraki değişiklikler yükseltmeden önce birleştirilir. | Birleştirme dosyalar üzerinde çalıştığı için mümkündür. Veritabanı birimi olan depolarda kapalıdır. |
| Rota değiştirerek blue-green | Trafik düzeltilmiş fork'a geçer ve anında geri dönebilir. | Fork'un görmediği yazmalar. |
| Canary | Trafiğin ağırlıklı bir kısmı önce düzeltilmiş imaja gider. Yalnızca küme depoları. | Yok. |
| Önce yedek | Yedek al, yerinde uygula, başarısızlıkta geri yükle. | Geri yükleme sonraki yazmaları kaybeder. |
| Yükseltmeden hafiflet | Bir yapılandırma değişikliği tetikleyiciyi ortadan kaldırır. | Veri değil, erişilebilirlik. |
| Atla, ertele veya riski kabul et | Vaka durumu bir gerekçeyle değişir. | Yok. |

Bir prova fork'u başlamadan önce ajan ağ çıkışını sorar: yalnızca kayıt defteri, kayıt defteri artı listelenen sunucular, açık internet ya da hiçbiri. Ayrıca fork'un verilerinin salt okunur bağlanıp bağlanmayacağını sorar. En dar seçenek önerilir.

Ajan ana istemi sohbette salt okunur olarak "Rediacc'ten istem, revizyon N" biçiminde gösterir.

## Onaylar

Strateji, onay kapsamı, her veri kaybı seçimi ve atlama, bir ekip yöneticisi tarafından yanıtlanır. Diğer üyeler "Bir ekip yöneticisi bekleniyor" görür ve her ekip yöneticisi bir bildirim ile bir uyarı alır. İlk yanıt geçerlidir ve yanıtlayanın adıyla kaydedilir. Üçüncü bir kişi "Yanıtlayan" görür ve yeniden yanıtlayamaz.

Bir onayın neyi kapsadığı ikinci bir sorudur: bu adım, bu depoda seçilen stratejinin veri kaybedemeyecek her adımı, ekibin etkilenen her deposunda aynı strateji ya da adı geçen depolarda bültenin güvenli adımları için kalıcı bir izin. Onay planın bir karmasına bağlıdır; bu yüzden farklı bir plan kendi onayını gerektirir ve onay 24 saat sonra sona erer.

Veri kaybedebilecek bir adım önceden hiçbir zaman kapsanmaz. Her biri çalıştığında kendi sorusunu sorar, aradaki farkı belirtir ve hiçbir izin, yetki ya da gözetimsiz pencere bunu ortadan kaldırmaz.

### Bir uyarıdan onaylama

Bir uyarı, isteği gösteren **/account/approve/** sayfasını açar. Sayfa, herhangi bir şey sorulmadan önce planı gösterir. Bir ekip yöneticisi, meydan okuması bu isteğe ve plana bağlı bir passkey ile onaylar. Passkey yoksa sayfa, oturum açmış oturuma ve bir ek doğrulama denetimine geri döner.

Aynı sayfa, CLI, bir yapay zekâ sohbeti veya bir MCP izni tarafından oluşturulan komutu da onaylar. Grand depoyu, makineyi, depoyu, isteyeni, cihazı, isteğin ne kadar önce oluşturulduğunu ve bir eşleşme kodunu gösterir. Yalnızca kod, komutun çalıştığı yerde gösterilenle eşleşiyorsa onaylayın. Bir istek Beklemede, Onaylandı, Reddedildi, Süresi doldu veya Onaylandı ve zaten kullanıldı durumunda olur; süresi dolmuş istek artık onaylanamaz.

## Derleme (Kök)

**/account/admin/advisories**, yazım kurulumunun kök sayfasıdır. Kaynak kayıtlarını listeler, derlenmiş bültenleri oluşturur ve düzenler, bunları sonda test verilerine karşı önizler, yayımlar veya geri çeker. Her yayım revizyonu artırır ve bir konuşma, başladığı revizyonu kaydeder.

**Yapay zekâyla taslak oluştur**, Rediacc sağlayıcısını ve Rediacc kredilerini kullanır. Bir bültenin yayın işaretini ayarlamak her ekip için bir vaka açar.
