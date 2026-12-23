---
title: "DORA Sağlayıcı Bilgi Formu"
description: "Finansal kuruluşun DORA bilgi kayıtlarına aktarabileceği sağlayıcı bilgileri: tüzel kimlik, hizmetler, veri konumları, alt yükleniciler, bildirim süreleri ve uygulanacak hukuk."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: tr
sourceHash: "b9b586bdb0b8506b"
sourceCommit: "54a95e4e9723196587d88381ced36b0292ce7682"
---

Bu form, [Regulation (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) kapsamındaki bir finansal kuruluşun, bir ICT üçüncü taraf hizmet sağlayıcısına ilişkin bilgi kaydına genellikle aktardığı bilgileri listeler (Implementing Regulation (EU) 2024/2956, B_02.02, B_05.01 ve B_05.02 şablonları). Rediacc'ın bugün sunduklarını belirtir. Planlanan ancak henüz yayına alınmayan öğeler planlandı olarak işaretlenmiştir. Hizmetin sınıflandırılması, kritiklik değerlendirmesi ve kaydın kendisi finansal kuruluşta kalır. Düzenleme eşlemesi için bkz. [NIS2 ve DORA](/tr/docs/legal-nis2-dora).

## Sağlayıcı kimliği

| Alan | Değer |
|---|---|
| Tüzel kişi adı | {{legalName}} |
| Kuruluş ülkesi | Estonya |
| Sicil | {{registerName}} |
| Sicil kodu | {{registryCode}} |
| EUID | Estonya ticaret sicili özetiyle teyit edilecek; talep üzerine sağlanır |
| KDV numarası | {{vatNumber}} |
| Kayıtlı adres | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estonya |
| LEI | Bulunmuyor; talep üzerine sağlanabilir |

## Hizmetler ve veri konumları

### Hizmetler ve kayıt türleri

| Hizmet | Ne olduğu | Kayıt hizmet türü |
|---|---|---|
| Barındırılan hesap servisi | `<region>.rediacc.cloud` adresindeki hesap portalı ve API: oturum açma, organizasyonlar, abonelikler, lisans düzenleme, şifreli yapılandırma depolama, barındırılan yedek depolama ve olay kayıtları. | S19, barındırılan hizmet |
| Şirket içi yazılım | Finansal kuruluşun kendi makinelerinde çalıştırdığı `rdc` CLI ve sunucudaki Rediacc ajanı. Depo verileri bu makinelerde kalır. | S13 (yazılım lisansı); destek satın alınıyorsa S03 (ICT proje yönetimi ve destek) ile birlikte |

Hangi satırların geçerli olduğu, finansal kuruluşun neyi kullandığına bağlıdır. Kayıt türleri önerilen bir eşlemedir. Nihai seçimi kuruluş, kendi kayıt kuralları çerçevesinde yapar.

### Şirket içi seçenek

Depolar, Docker daemon'ları ve verileri finansal kuruluşun işlettiği makinelerde çalışır, `rdc` bunlara SSH üzerinden erişir. Çalışan depo verilerini Rediacc işlemez. Barındırılan yedekler kullanıldığında, müşterinin tuttuğu anahtarlarla şifrelenmiş olarak Rediacc tarafından saklanır. Barındırılan hesap servisinin kullanımı, lisans, yapılandırma ve yedek özellikleri için isteğe bağlı kalır. Bkz. [Mimari](/tr/docs/architecture) ve [Veri Egemenliği](/tr/docs/legal-data-sovereignty).

### Veri konumları

Bir hesap tek bir bölgede bulunur ve orada kalır. Bölge kayıt sırasında seçilir ve sonradan değiştirilemez.

| Bölge | Alan adı | Konum | Yerleşim güvencesi |
|---|---|---|---|
| Avrupa | `eu.rediacc.cloud` | Avrupa Birliği | Yapılandırma, barındırılan yedek ve denetim dosyası depolaması AB yargı yetkisi altındadır ve Cloudflare tarafından zorunlu kılınır. Veritabanı yerleşimi bir konum ipucudur. |
| Amerika Birleşik Devletleri | `us.rediacc.cloud` | Kuzey Amerika'nın doğusu | Konum ipuçları, elinden gelen çaba esasıyla |
| Asya Pasifik | `asia.rediacc.cloud` | Asya Pasifik | Konum ipuçları, elinden gelen çaba esasıyla |

Konumlar adı belirtilmiş veri merkezleri değil, Cloudflare bölgeleridir. Asya Pasifik bölgesinin işlem e-postaları AB uç noktasından gönderilir. Ayrıntılar [Veri Bölgeleri](/tr/docs/data-regions) sayfasındadır.

## Alt yükleniciler ve bildirim süreleri

### Alt yükleniciler

Liste, [Veri İşleme Sözleşmesi](/tr/data-processing-agreement)'nin 7. bölümüyle aynıdır. Tüm kayıtlar Rediacc'ın doğrudan alt yüklenicileridir (zincirde 1. kademe). Veri İşleme Sözleşmesi daha alt bir kademe belirtmez.

| Alt yüklenici | Ülke | Kademe | İşlev |
|---|---|---|---|
| Cloudflare, Inc. | Amerika Birleşik Devletleri; küresel ağ | 1 | Hesap portalı ve API barındırma (Workers), hesap veritabanı (D1), barındırılan yedek ve nesne depolama (R2), içerik dağıtımı, DNS ve formlarda bot koruması (Turnstile) |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | Hesap bölgesine hizmet veren AWS bölgesi | 1 | Oturum açma bağlantıları, bildirimler ve faturalar gibi işlem e-postalarının iletimi |
| Hostinger | Avrupa Birliği (sanal sunucular) | 1 | Telemetri verilerini ve servis günlüklerini alan telemetri ve gözlemlenebilirlik uç noktası |

Müşterinin bir yapay zekâ ajanına bağladığı model sağlayıcısı alt yüklenici değildir, çünkü Rediacc onu ne seçer ne de ona talimat verir.

### Bildirim süreleri

| Olay | Süre |
|---|---|
| Alt yüklenici ekleme veya değiştirme | Değişiklikten en az 30 gün önce, Veri İşleme Sözleşmesi güncellenerek ve hesap e-postasına bildirim yapılarak. Bu süre içinde makul bir itiraz, etkilenen hizmetlerin sonlandırılmasına ve ön ödemeli ücretlerin iadesine yol açabilir. |
| Hizmet Şartları'nda esaslı değişiklik | Yürürlüğe girmeden en az 30 gün önce |
| Fiyat değişikliği | 30 gün, bir sonraki faturalama döneminin başında geçerli olur |
| Fesihten önce esaslı ihlalin giderilmesi | Yazılı bildirimden sonra 30 gün |
| Fesihten sonra hesap verilerinin dışa aktarılması | 30 gün içinde, ardından etkin sistemlerden silinir |
| Rediacc'ta güvenlik olayı | Rediacc'ın olaydan haberdar olduğu andan itibaren: 24 saat içinde erken uyarı, 72 saat içinde bildirim ve bildirimden sonra bir ay içinde nihai rapor. Bkz. [Güvenlik Olayı Müdahalesi](/tr/docs/security-incident-response). |

DORA profilindeki organizasyonlar için Rediacc'in farkına varmasından sonraki 4 saat içinde, elinden gelen çabayla gönderilecek ilk bildirim planlanmıştır ve henüz yayına alınmamıştır. Adı belli bir yedek kişi ve ikinci bir çağrı yolu oluşana kadar bu bir garanti değil, azami gayret taahhüdüdür. Yayına alınana kadar 24 saatlik erken uyarı tüm organizasyonlar için geçerlidir.

## Uygulanacak hukuk

Hizmet Şartları, Estonya Cumhuriyeti hukukuna tabidir. Şartlar'daki uyuşmazlık hükümleri saklı kalmak üzere, Tallinn'deki Harju Bölge Mahkemesi (Harju Maakohus) münhasır yetkilidir. Tahkim bölümü yalnızca ana iş yeri Amerika Birleşik Devletleri'nde olan müşteriler için geçerlidir.

## Olay bildirimleri ve iletişim

### Olay iletişimi

| Amaç | İletişim |
|---|---|
| Güvenlik olayları ve güvenlik açığı bildirimleri | [security@rediacc.com](mailto:security@rediacc.com) |
| Sözleşme, veri koruma ve alt yüklenici soruları | [contact@rediacc.com](mailto:contact@rediacc.com) |

Rediacc'ın olay bildirimleri, etkilenen organizasyonun sahiplerine, yöneticilerine ve güvenlik kişisine portalda ve e-posta ile ulaşır. Organizasyon başına ayrı bir DORA iletişim adresi planlanmıştır ve henüz yayına alınmamıştır.

### Planlanan, henüz yayına alınmayan

- DORA profilindeki organizasyonlar için farkına varıldıktan sonraki 4 saat içinde, elinden gelen çabayla gönderilecek ilk bildirim.
- Olay bildirimi alıcısı olarak organizasyon başına bir DORA iletişim adresi.
- Finansal kuruluşun kendi raporlaması için Komisyon şablonlarında DORA olay raporu taslakları.
- Rediacc'ın kimlik bilgisi bloğunun (tüzel kişi adı, sicil kodu, EUID ve varsa LEI) her olay bildiriminde yer alması.

### Finansal kuruluşta kalanlar

- Bilgi kaydı ve kritiklik değerlendirmesi.
- Olayların sınıflandırılması ve yetkili makama neyin bildirileceği kararı.
- Bu formun ötesindeki sözleşme koşulları, test programı ve yönetim organı bilgilendirmesi.
