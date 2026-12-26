---
title: "DORA Sağlayıcı Bilgi Formu"
description: "Finansal kuruluşun DORA bilgi kayıtlarına aktarabileceği sağlayıcı bilgileri: tüzel kimlik, hizmetler, veri konumları, alt yükleniciler, bildirim süreleri ve uygulanacak hukuk."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: tr
sourceHash: "367e2d8e5ac3e08f"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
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
| LEI | Bulunmuyor |

## Hizmetler ve veri konumları

### Hizmetler ve kayıt türleri

| Hizmet | Ne olduğu | Kayıt hizmet türü |
|---|---|---|
| Barındırılan hesap servisi | `<region>.rediacc.cloud` adresindeki hesap portalı ve API: oturum açma, kuruluşlar, abonelikler, lisans düzenleme, şifreli yapılandırma depolama, barındırılan yedek depolama, olay kayıtları, barındırılan komut hizmeti ve Yapay Zekâ Asistanı. | S19, barındırılan hizmet |
| Şirket içi yazılım | Finansal kuruluşun kendi makinelerinde çalıştırdığı `rdc` CLI ve sunucudaki Rediacc ajanı. Depo verileri bu makinelerde kalır. | S13 (yazılım lisansı); destek satın alınıyorsa S03 (ICT proje yönetimi ve destek) ile birlikte |

Hangi satırların geçerli olduğu, finansal kuruluşun neyi kullandığına bağlıdır. Kayıt türleri önerilen bir eşlemedir. Nihai seçimi kuruluş, kendi kayıt kuralları çerçevesinde yapar.

### Şirket içi seçenek

Depolar, Docker daemon'ları ve verileri finansal kuruluşun işlettiği makinelerde çalışır, `rdc` bunlara SSH üzerinden erişir. Rediacc, çalışan depo verilerini yalnızca kuruluş [barındırılan komut hizmetini](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) veya Yapay Zekâ Asistanını kullandığında işler. Barındırılan yedekler kullanıldığında, müşterinin tuttuğu anahtarlarla şifrelenmiş olarak Rediacc tarafından saklanır. Barındırılan hesap servisinin kullanımı, lisans, yapılandırma ve yedek özellikleri için isteğe bağlı kalır. Bkz. [Mimari](/tr/docs/architecture) ve [Veri Egemenliği](/tr/docs/legal-data-sovereignty).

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
| Cloudflare, Inc. | Amerika Birleşik Devletleri; küresel ağ | 1 | Hesap portalının ve API'nin barındırılması (Workers), hesap veritabanı (D1), Rediacc'ın barındırdığı yedek depolama ve nesne depolama (R2), içerik dağıtımı, DNS, formlarda bot koruması (Turnstile), barındırılan komut hizmetinin ve Yapay Zekâ Asistanının konteynerleri ve etkinlik raporlarının saklanması (Analytics Engine). Yalnızca müşteri Rediacc AI hakkındaki metni kabul ettiyse: sohbetin Anthropic'e iletilmesi (AI Gateway) ve bu çağrıların soru ve yanıtlar olmadan tutulan günlüğü |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | Hesap bölgesine hizmet veren AWS bölgesi | 1 | Oturum açma bağlantıları, bildirimler ve faturalar gibi işlem e-postalarının iletimi |
| Hostinger | Avrupa Birliği (sanal sunucular) | 1 | Telemetri verilerini ve servis günlüklerini alan telemetri ve gözlemlenebilirlik uç noktası |
| Anthropic Ireland, Limited | İrlanda; işleme Amerika Birleşik Devletleri, Avrupa, Asya ve Avustralya'da, saklama Amerika Birleşik Devletleri'nde; güvenlik kontrolleri, destek ve güvenlik olayları için Anthropic'in veya grubunun faaliyet gösterdiği diğer ülkelerde de | 1 | Yalnızca müşteri Rediacc AI hakkındaki metni kabul ettiyse: sohbetin bir yapay zekâ modeliyle yanıtlanması |

Müşterinin Yapay Zekâ Asistanına veya kendi yapay zekâ ajanına bağladığı model sağlayıcısı alt yüklenici değildir, çünkü onu müşteri seçer ve sözleşmeyi onunla müşteri yapar. Rediacc AI sağlayıcıları alt yüklenicidir, çünkü onları Rediacc seçer ve onlarla sözleşmeyi Rediacc yapar.

### Bildirim süreleri

| Olay | Süre |
|---|---|
| Alt yüklenici ekleme veya değiştirme | Değişiklikten en az 30 gün önce, Veri İşleme Sözleşmesi güncellenerek ve hesap e-postasına bildirim yapılarak. Bu süre içinde makul bir itiraz, etkilenen hizmetlerin sonlandırılmasına ve ön ödemeli ücretlerin iadesine yol açabilir. Rediacc AI için bir sahip veya yönetici, metinde adı geçen iki şirketi metni kabul ederek yetkilendirir ve bu şirketler o andan itibaren çalışabilir. |
| Hizmet Koşulları'nda esaslı değişiklik | Yürürlüğe girmeden en az 30 gün önce |
| Fiyat değişikliği | Uygulandığı faturalama döneminden en az 30 gün (aylık) veya 60 gün (yıllık) önce |
| Fesihten önce esaslı ihlalin giderilmesi | Metin biçimindeki bir bildirimden sonra 30 gün |
| Fesihten sonra hesap verilerinin dışa aktarılması | 30 gün içinde, ardından etkin sistemlerden silinir |
| Rediacc'ta güvenlik olayı | Rediacc'ın olaydan haberdar olmasından sonraki 24 saat içinde erken uyarı ve 72 saat içinde bildirim. Bildirimden sonra bir ay içinde nihai rapor veya aktif olarak istismar edilen bir güvenlik açığı için düzeltici ya da azaltıcı bir önlem kullanıma sunulduktan sonra 14 gün içinde. Bkz. [Güvenlik Olayı Müdahalesi](/tr/docs/security-incident-response). |

Rediacc, imzalı bir DORA ek sözleşmesi olan kuruluşlara, olayı öğrenmesinden sonraki 4 saat içinde bir ilk duyuru göndermek için elinden gelen çabayı gösterir. Adı belli bir yedek kişi ve ikinci bir çağrı yolu oluşana kadar bu, garanti değil, elden gelen çaba olarak kalır. 24 saatlik erken uyarı tüm kuruluşlar için geçerlidir.

## Uygulanacak hukuk

Hizmet Koşulları, Estonya Cumhuriyeti hukukuna tabidir. Şartlar'daki uyuşmazlık hükümleri saklı kalmak üzere, Tallinn'deki Harju Bölge Mahkemesi (Harju Maakohus) münhasır yetkilidir. Tahkim bölümü yalnızca ana iş yeri Amerika Birleşik Devletleri'nde olan müşteriler için geçerlidir.

## Olay bildirimleri ve iletişim

### Olay iletişimi

| Amaç | İletişim |
|---|---|
| Güvenlik olayları ve güvenlik açığı bildirimleri | [security@rediacc.com](mailto:security@rediacc.com) |
| Sözleşme, veri koruma ve alt yüklenici soruları | [contact@rediacc.com](mailto:contact@rediacc.com) |

Rediacc'ın olay duyuruları, etkilenen kuruluşun sahiplerine ve yöneticilerine portalda ve e-posta ile, güvenlik iletişim kişisine ise e-posta ile ulaşır. İmzalı bir DORA ek sözleşmesi varsa ve kuruluşun DORA iletişim adresi tanımlıysa, e-posta o adrese de gider. Her duyuru, finansal kuruluşun kendi raporu için Rediacc'ı yasal unvanı ve sicil koduyla belirtir.

### Finansal kuruluşta kalanlar

- Bilgi kaydı ve kritiklik değerlendirmesi.
- Olayların sınıflandırılması ve yetkili makama neyin bildirileceği kararı.
- Bu formun ötesindeki sözleşme koşulları, test programı ve yönetim organı bilgilendirmesi.
