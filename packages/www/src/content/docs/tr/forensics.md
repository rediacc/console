---
title: "Adli Bilişim: Ele Geçirilmiş Bir Depodan Kanıt"
description: "Depo başına ağ akışlarını ve hassas dosya açılışlarını seçilen bir yakalama seviyesinde kaydedin; ele geçirilmeden sağ çıkan, imzalı ve zincirli kanıt olarak saklayın."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: tr
sourceHash: "a4fb641949a85020"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Adli Bilişim

Adli bilişim, bir depodaki yazılım ele geçirildikten sonra iki soruyu yanıtlar: veri ne zaman alındı ve hangi veri. Rediacc üçüncü taraf yazılımdaki bir açığı kapatamaz; bu yüzden ele geçirilmeden sağ çıkan kanıt kaydeder. Makinedeki bir toplayıcı kayıtları deponun dışına yazar ve kayıtlar, müşterinin yöneticilerinin değiştiremeyeceği depolamaya gönderilir. Rediacc'ın barındırdığı hesaplarda bu depolama planlanıyor ve henüz kullanıma sunulmadı, bu yüzden orada hiçbir kayıt tutulmaz.

Kayıtlar içeriği değil; hacmi, hedefi ve zamanlamayı kanıtlar. [Olay iş akışı](/tr/docs/incident-response) bunları okur ve [olay raporları](/tr/docs/incident-reports) bunları bir düzenleyici kurum için imzalı belgelere dönüştürür.

## Neler kaydedilir

Yakalama depo başınadır.

| Kayıt | İçerik |
|---|---|
| Ağ akışı | Zaman, süreç, hedef adres ve bağlantı noktası, protokol, giden ve gelen baytlar, DNS adı, biliniyorsa ASN ve ülke |
| Dosya açılışı | Hassas listedeki bir yol için zaman, süreç ve yol |
| Kalp atışı | Her toplu kayıttaki imzalı bir işaret; böylece duran bir toplayıcı sessizlik olarak değil, boşluk olarak görünür |

Varsayılan hassas liste `.env` dosyalarını, anahtarları, sertifikaları, parola veritabanlarını ve veritabanı dökümlerini kapsar. Bir depo listeyi genişletebilir veya değiştirebilir. Yükler ve dosya içerikleri asla kaydedilmez.

## Yakalama seviyesini ayarlama

Her deponun tek bir seviyesi vardır. Daha yüksek bir seviye, daha düşük olanın kaydettiği her şeyi kaydeder.

| Seviye | Kaydedilen |
|---|---|
| `basic` | Hedef, bağlantı noktası ve protokol başına 5 dakikada bir özet |
| `standard` | Süreç ve DNS adıyla dakikada bir akış kaydı |
| `full` | Standard artı hassas yollardaki dosya açılışları |

```bash
rdc forensics level mail standard
```

Seviye, planın içerdiğiyle sınırlıdır ve adli bilişim kotası olmayan bir plan hiçbir şey kaydetmez. Adli bilişim yalnızca ücretli planlara özeldir ve bir yükseltme geçmişsiz başlar. Bir planın adli bilişim kotası, yedek depolama kotasının dörtte biridir ([Fiyatlandırma](/tr/pricing)).

Giden trafiği kendi normunun çok üzerine çıkan bir depo, otomatik olarak 24 saatliğine `full` seviyesine geçer ([Adli bilişim: algılama](/tr/docs/forensics-detection)).

## Kota ve saklama

Kota dolduğunda en eski kayıtlar önce kaldırılır. En yeni 7 gün kilitlidir ve asla kaldırılmaz. Yalnızca kilitli kayıtlar kotayı aşarsa yeni toplu kayıtlar reddedilir ve öngörülen alım sığmayacaksa seviye `basic`'e düşer. Sahipler ve yöneticiler kotanın yüzde 80'inde, `basic`'e düşüşte ve bir reddetmede bilgilendirilir.

Bildirilmiş bir olayın içindeki kayıtlar, olay kapandıktan 30 gün sonrasına kadar tutulur ([Olay müdahalesi](/tr/docs/incident-response)).

## Bütünlük

Kayıtlar her 30 saniyede bir toplu olarak gönderilir. Her toplu kayıt makine tarafından imzalanır ve öncekine zincirlenir; böylece kaldırılan veya düzenlenen bir toplu kayıt zinciri bozar. Makine kayıt ekleyebilir ama üzerine yazamaz veya silemez. Toplu kayıtlar bağlantı kaybı sırasında yerelde bekler. Günlük denetim dosyaları aynı şekilde zincirlenir.

`rdc forensics verify` ve soruşturma sayfasındaki **Kanıtları doğrula** düğmesi zincirleri yeniden hesaplar ve her boşluğu veya düzenlemeyi listeler.

## Rediacc neleri okuyabilir

Hesap sunucusu hedefleri, bağlantı noktalarını, süreç adlarını, DNS adlarını, bayt sayılarını ve hassas dosya yollarını okur; çünkü zaman çizelgesi ve algılama bunlara ihtiyaç duyar. Gelen istemci adresleri kısaltılmış olarak saklanır ve 30 gün sonra tam hâlleriyle silinir; zincir yine de doğrulanır. Giden hedefler eksiksiz kalır, çünkü kanıt onlardır.

Müşteriler kayıtları, ücretli bir plan, sahip veya yönetici rolü ve yakın tarihli bir yeniden kimlik doğrulama gerektiren bir soruşturma üzerinden okur. Her görüntüleme denetlenir. Rediacc destek ekibi adli bilişim verisini yalnızca müşterinin verdiği süreli bir grant altında görür. İşleme koşulları [veri işleme sözleşmesindedir](/tr/data-processing-agreement).

## İlgili sayfalar

- [Adli bilişim: algılama](/tr/docs/forensics-detection)
- [Olay müdahalesi](/tr/docs/incident-response)
- [Olay raporları](/tr/docs/incident-reports)
