---
title: Yapılandırma Depolama Güvenliği
description: Yapılandırma depolamanın neyi koruduğu, neyi koruyamadığı ve yaygın hataların nasıl giderileceği
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: tr
sourceHash: "1f72a8885fc43081"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
---

# Yapılandırma depolama güvenliği

Yapılandırma depolama, sunucuda saklanan verilerin ele geçirilmesinin bir yapılandırmayı açığa çıkarmayacağı şekilde tasarlanmıştır. Değiştirilmiş bir web uygulaması sunan bir sunucu ise farklı bir durumdur. Bu sayfa nelerin korunduğunu, hiçbir tasarımın neleri durduramadığını ve yaygın hataların nasıl çözüleceğini belirtir.

## Nelerin korunduğu

Saklanan yapılandırmalar, sunucunun ele geçirilmesine karşı gizli kalır: sunucuda kuruluş anahtarı, kilit açma gizli değeri veya özel anahtar yoktur. Her yapılandırma deposuna, ekibine ve sürümüne bağlıdır; bu yüzden sunucu bir yapılandırmayı fark edilmeden değiştiremez veya başkasıyla yer değiştiremez.

Varsayılan olarak ekipler **kriptografik yalıtımla değil, sunucu tarafı erişim denetimiyle** ayrılır: tek bir kuruluş anahtarı her ekibin yapılandırmalarını şifreler ve bir üyenin hangi ekipleri okuyabileceğini sunucu uygular. [Ekip yalıtımı](/tr/docs/config-storage#team-isolation) ile her ekibin kendi anahtarı olur; bir kuruluşu buna taşımak bu sürümde kullanılamıyor.

## Hiçbir tasarımın durduramadıkları

Kişinin kendi kilidi açık tarayıcısındaki geliştirici araçları, kilit açıkken sayfada çalışan bir betik, güvenilmeyen bir sunucunun sunduğu kötü amaçlı bir web uygulaması ve sayfaya erişimi olan tarayıcı uzantıları.

## Sunucunun yapabildikleri ve yapamadıkları

| Sunucu yapabilir | Sunucu yapamaz |
|---|---|
| Yapılandırma kimliklerini, ekipleri, sürüm numaralarını, zaman damgalarını, blob boyutlarını, alan sayılarını ve türlerini ve istemci IP adreslerini görmek | Makine, depo veya depolama adlarını (kör edilmişlerdir) ya da herhangi bir yapılandırma değerini görmek |
| Bir yapılandırmanın mühürlü bölümlerinin sayısını görmek (her makine, depo ve yapay zekâ sağlayıcısı kendi başına bir bölümdür; ayarlar ve anahtarlar da öyle) ve böylece bir bölümün eklendiğini veya kaldırıldığını görmek | Bir bölümün adını görmek |
| Yapılandırmaları ve geçmişlerini reddetmek, geciktirmek veya silmek | Bir yapılandırmanın içeriğini cihazın fark etmeden başkasınınki olarak sunmak veya düzenlemek |
| Daha yeni bir sürümü hiç görmemiş bir cihaza eski bir sürüm sunmak | CLI'a, zaten gördüğü sürümden daha eski bir sürüm sunmak |
| Bir sürümü sizden gizlemek veya sildiğiniz bir sürümün kopyasını tutmak | Bir sürümü başka bir sürüm gibi göstermek |

## Tarayıcıda

- Kuruluş anahtarı tarayıcının tek bir arka plan çalışanı içinde kalır ve dışa aktarılamaz. Tek bir kilit açma, açık her sekmeye hizmet eder.
- Gizli değerler maskeli görünür ve bir seferde bir değer 2 dakika boyunca gösterilir.
- Yapılandırma, istek üzerine, oturum kapatıldığında veya üyenin seçtiği boşta kalma süresinden sonra (5 dakika ile 4 saat arası, varsayılan 30 dakika) kilitlenir; bu süre kuruluş tarafından sınırlanır. Kilit ayrıca komut oturumlarını ve Riskli izni sonlandırır.

## Diğer güvenceler

- **Silme bilgi gerektirir.** İşlenmiş bir değeri kaldırmak, değerin bilindiğinin kanıtlanmasını gerektirir; bu yüzden kısmi erişimi olan bir ajan alanları sessizce düşüremez.
- **Dönen token'lar.** Yapılandırma token'ları her istekte döner, ilk kullanımın IP adresine bağlıdır ve 7 gün kullanılmazsa sona erer.
- **Durağan halde mühürlü.** yerel önbellek ve token dosyaları sırları yalnızca işletim sistemi anahtarlığındaki bir anahtarla şifreli metin olarak tutar, böylece kopyalanmış bir yapılandırma dosyası veya yedek onları açığa çıkarmaz mühürleme açık olduğu sürece (`rdc config seal off` ve `REDIACC_SECRET_STORE=file` onu kapatır; bkz. [Yapılandırma deposu eşitlemesi](/tr/docs/config-storage-sync)).
- **İptal.** Bir üyeyi kaldırmak anahtarlarını ve token'larını hemen siler. Zaten çektikleri şey cihazlarında kalır ve bir sonraki anahtar değişikliği, eski anahtarlarının sonraki sürümleri açmasını engeller.

## Sorun giderme

| Hata | Neden | Çözüm |
|---|---|---|
| PRF desteklenmiyor | Passkey bir PRF gizli değeri üretemiyor | Onay anahtarı olarak kullanın ve bir PRF sağlayıcıyla ya da QR üzerinden bir telefonla kilidi açın |
| X25519 desteklenmiyor | Tarayıcı çok eski | Chrome 133+, Edge 133+, Firefox 130+ veya Safari 17+ sürümüne güncelleyin |
| Zaten yapılandırılmış | Kuruluş için bir depo var | `/account/config-storage` adresinden yönetin |
| Token süresi doldu | 7 gün etkinlik yok veya ağ değişikliği | `rdc auth login` veya `rdc vault enable` çalıştırın |
| Yapılandırma eski bir sürümle geldi | Sunucu, cihazın zaten gördüğünden daha eski bir kopya döndürdü | Yeniden deneyin ve sürerse bildirin |
| Son üye kaldırılamıyor | Depoyu kalıcı olarak kilitler | Önce başka bir üye ekleyin |
| Onay reddedildi | Komut onaydan sonra değişti veya onay kullanıldı | Komutu yeniden çalıştırın ve onaylayın |

## İlgili sayfalar

- [Yapılandırma Depolama](/en/docs/config-storage)
- [Güvenlik Modeli](/en/docs/security-model)
- [Vekil ve Yürütücü](/en/docs/proxy-and-executor)
