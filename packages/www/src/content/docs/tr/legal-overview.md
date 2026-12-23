---
title: "Uyumluluğun Gerçekte Gerektirdikleri"
description: "Rediacc'ın kendi sunucunuzda barındırılan mimarisinin başlıca uyumluluk çerçeveleriyle nasıl eşleştiği ve sorumluluğun müşteride nerede kaldığı."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: tr
sourceHash: "20643cfc17a35b36"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

Rediacc müşterinin kendi makinelerinde çalışır. Depo verileri fork'lar, yedekler ve dağıtımlar sırasında bu makinelerde kalır ve müşteri hem veri sorumlusu hem veri işleyendir. Bu bölümdeki sayfalar Rediacc'ın teknik yeteneklerini, resmi metne bağlantılarla birlikte belirli düzenlemelerle eşleştirir.

Bu sayfalar mimarinin bir gereksinimi nasıl desteklediğini anlatır. Hiçbiri hukuki tavsiye veya sertifika değildir. Politikalar, prosedürler, eğitim ve üçüncü taraf denetimler müşterinin işi olarak kalır.

## Çerçeveler

| Çerçeve | Kapsam | Sayfa |
|-----------|-------|------|
| GDPR | AB veri koruması | [GDPR](/tr/docs/legal-gdpr) |
| SOC 2 | Güven hizmeti ölçütleri | [SOC 2](/tr/docs/legal-soc2) |
| HIPAA | ABD sağlık bilgileri | [HIPAA](/tr/docs/legal-hipaa) |
| CCPA | Kaliforniya gizlilik hakları | [CCPA](/tr/docs/legal-ccpa) |
| ISO 27001 | Bilgi güvenliği kontrolleri | [ISO 27001](/tr/docs/legal-iso27001) |
| PCI DSS | Ödeme kartı verileri | [PCI DSS](/tr/docs/legal-pci-dss) |
| NIS2 ve DORA | AB siber güvenliği ve finansal dayanıklılık | [NIS2 ve DORA](/tr/docs/legal-nis2-dora) |
| Veri ikameti yasaları | PIPL, LGPD, KVKK, PIPA ve diğerleri | [Veri Egemenliği](/tr/docs/legal-data-sovereignty) |

## Ortak Temeller

Her çerçeve sayfası aynı yeteneklere geri eşlenir.

- **Durağan şifreleme.** Her depo, kendi anahtarıyla bekleme sırasında şifrelenir. Depo kimlik bilgileri operatörün yerel yapılandırmasında tutulur.
- **Yalıtım.** Her depo kendi ağına sahip kendi Docker daemon'unda çalışır; bu yüzden farklı depoların konteynerleri iletişim kurmaz.
- **Yerel fork'lar.** `rdc repo fork`, ağ aktarımı olmadan aynı makinede saniyeler içinde bir kopya yapar.
- **Şifreli yedek.** `rdc repo push` ve `rdc repo pull`, şifreli birimleri SSH üzerinden taşır. Bkz. [Yedekleme Hedefleri](/tr/docs/backup-destinations).
- **Denetim günlüğü.** Kimlik doğrulama, API token'ları, yapılandırma deposu işlemleri, lisanslama ve CLI makine işlemleri kaydedilir. Organizasyon yöneticileri bunları portal etkinlik sayfasından okur; dışa aktarma, istek üzerine destek aracılığıyla sağlanır.
- **İsteğe bağlı yapılandırma deposu.** Yapılandırmalar yüklenmeden önce istemcide şifrelenir ve sunucu yalnızca şifreli veri tutar. Bkz. [Yapılandırma Depolama](/tr/docs/config-storage).
- **Olay kanıtı.** Ücretli planlar depo başına ağ akışı kayıtları, bir soruşturma zaman çizelgesi ve olay sayaçları ekler. Bkz. [Olay Müdahalesi](/tr/docs/incident-response).

## Kapsanmayanlar

Hesap servisi (portal, lisanslama, denetim günlüğü, yapılandırma deposu), bir ABD şirketi olan Cloudflare'de Rediacc tarafından işletilir ve üye e-postaları ile denetim olayları gibi hesap verilerini işler. Seçilen bölge, bu verinin nerede durduğunu belirler: bkz. [Veri Bölgeleri](/tr/docs/data-regions).

## Şartların Kabulü

**/account/terms** adresindeki Şartlar sayfası, bir üyenin güncel Hizmet Şartlarını kabul ettiğini kaydeder. Yeni bir sürüm yürürlüğe girdiğinde görünür. Zaten kabul etmiş bir hesap, kabul edilen sürümü bir **Continue** kontrolüyle görür.

- **Accept and continue**, güncel sürümün kabulünü kaydeder ve istenen sayfaya döner.
- **Review**, yayımlanmış Hizmet Şartlarını ve Gizlilik Politikasını, güncelleme bildiriminden ve hesap ayarlarındaki Legal kartından açar. Kart ayrıca yayımlanmış her sürümü ve üyenin kabul tarihini listeler.

## İlgili sayfalar

- [Mimari](/tr/docs/architecture)
- [Depolar](/tr/docs/repositories)
- [Hesap Güvenliği](/tr/docs/account-security)
