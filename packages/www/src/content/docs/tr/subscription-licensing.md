---
title: "Abonelik ve Lisanslama"
description: "Planların, makinelerin ve depo lisanslarının nasıl bir araya geldiği ve lisanslamanın CLI'dan nasıl denetlenip yenileneceği."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: tr
sourceHash: "f6db5aca9d764765"
sourceCommit: "fbfd598a3b52a1d50ac4f84ee4ff5f6b23a50839"
---

# Abonelik ve Lisanslama

Lisanslama, bir aboneliğin kaç makineyi kapsadığına ve bir deponun oluşturulup oluşturulamayacağına, yeniden boyutlandırılıp boyutlandırılamayacağına veya yedeklenip yedeklenemeyeceğine karar verir. Üç parça iş birliği yapar. Hesap sunucusu lisansları imzalar ve kullanımı izler. İş istasyonundaki `rdc` lisansları ister ve SSH üzerinden makinelere kurar. Her makinedeki Rediacc ajanı, kurulu lisansı hesap sunucusunu çağırmadan yerelde doğrular.

## İki tür limit

- **Lisanslar** makineleri kapsar: her biri aynı anda en fazla 5 makine. Eklediğiniz bir makine ilk 7 gün ücretsizdir. Bkz. [Makineler ve kümeler](/en/docs/subscription-licensing-slots).
- **Depo lisansları**, bir makinedeki bir depoya yetki veren imzalı dosyalardır. Plan limitlerini ve bir son kullanma tarihini taşırlar. Bkz. [Her işlemin ihtiyaç duyduğu](/en/docs/subscription-licensing-operations).

Plan limitleri paylaşılan paketteki tek bir tablodan gelir ve [fiyatlandırma sayfasındaki](/en/pricing) değişken lisans ve ekip hücrelerinin aynı tabloyla uyumlu olduğunu bir test doğrular.

| Plan | Kayan lisanslar | Makineler | Depo boyutu (GB) | Aylık kurulum | Kullanıcılar | Depolar | Makine başına CPU |
|---|---|---|---|---|---|---|---|
| Ücretsiz lisans | 1 | Sınırsız sayıda | 3 | 0 | 1 | 1 | 16 |
| Ücretsiz | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 ile {{limit:PROFESSIONAL.floatingMax}} arası | Lisans başına 5 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 ile {{limit:BUSINESS.floatingMax}} arası | Lisans başına 5 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Sınır yok | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ve üzeri | Lisans başına 5 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Sınır yok | Sınır yok | Sınır yok |

Enterprise'ta depo boyutu ve aylık kurulum, bir Enterprise teklifinin yükseltebileceği varsayılan değerlerdir.

## Bir depo komutu nasıl lisanslanır

1. `rdc auth login` ile oturum açın.
2. `rdc repo create` veya `rdc repo up` gibi bir depo komutu çalıştırın.
3. Gereken lisans eksik veya süresi dolmuşsa `rdc` hesap sunucusundan yenisini ister.
4. `rdc`, imzalı lisansı makineye yazar; makine işlem sürmeden önce onu yerelde doğrular.

Lisans bulamayan ilk lisanslı işlem, etkileşimli bir terminalde bir yetkilendirme devri başlatır: CLI bir URL yazdırır, tarayıcıyı açmayı dener ve onaydan sonra bir kez yeniden dener. Etkileşimsiz ortamlar asla bir tarayıcıyı beklemez. Bunun yerine kapsamlı bir token gerekir:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Ortamda `REDIACC_TOKEN` ve `REDIACC_ACCOUNT_SERVER` ayarlamak da çalışır. Token'ı otomasyonun ihtiyaç duyduğu işlemlerle kapsamlandırın. İş istasyonu ve sunucu ayrımı için bkz. [CLI ve sunucu ajanı](/en/docs/rdc-vs-renet).

<a id="license-check"></a>

## Lisans denetimi ne gönderir

`rdc`, bir uygulama oluşturulduğunda, kopyalandığında, taşındığında veya geri yüklendiğinde hesap sunucusundan lisans ister. Makine lisansı kendisi yeniler: yaklaşık 30 günde bir, bir kopya için yaklaşık 4 günde bir. Çalışan uygulamalar bu iletişime hiçbir zaman gerek duymaz.

| Gönderilen | Amaç | Saklama süresi |
|---|---|---|
| Bir makine kodu: donanım kimliğinin, sistem kimliğinin ve ağ kartı adreslerinin özeti | Lisansı makineye bağlamak ve makineleri saymak | Son kullanımdan sonra 13 ay |
| CPU sayısı | Planın makine boyutunu denetlemek | 400 gün |
| Uygulamanın ve aslının kimlikleri, asıl mı kopya mı olduğu ve istenen boyut | Doğru lisansı düzenlemek | Lisans geçmişinde uygulamanın son lisansından sonra 13 ay veya uygulama için bir kuruluş kaydedilmemişse geçmiş durduğu sürece. Gerisi 400 gün |
| Ait olduğu kuruluşla birlikte saklanan uygulama kimliği | Müşterinin kendi verilerini her zaman geri yüklemek ve kötüye kullanıma karşı korumak | Hesap var olduğu sürece, ardından 24 ay boyunca kimliğin hesap olmadan sağlama toplamı. Free License ile kimliğin bitiş tarihi yoktur: uygulama başına böyle bir lisans |
| Depolamanın kimliği | Lisansı ona bağlamak | 400 gün |
| Kubernetes gibi tek bir şifreli diskten oluşmayan uygulamalarda depolamanın türü, boyutu, değişiklik zamanı ve erişim hakları. Diğerlerinde şifreli diskin kimliği | Başka yerde kullanılan bir lisansı fark etmek | Saklanmaz |
| Oturum açılmış hesap | Kimin istediğini bilmek | 400 gün |
| İşin yeni mi yoksa geri yükleme mi olduğu ve hangi uygulamaya ait olduğu | Geri yükleme hiçbir zaman beklemez | Saklanmaz |
| `rdc`'nin bir yapay zeka aracısı için çalışıp çalışmadığı | Makine, aracının makinesi olarak kaydedilir | Makine kadar |
| Yenilemede geçerli lisans veya tarihleri | Yenilemeyi kanıtlamak ve zamanı gelmeyeni atlamak | Saklanmaz |
| `rdc` sürümü | Çok eski sürümleri reddetmek | Saklanmaz. Free License için onayla birlikte 3 yıl |
| Yalnızca Free License için Koşulların kabulü | Kanıt | 3 yıl |

IP adresi bir lisansla birlikte saklanmaz. Free License için bu adresin anahtarla üretilmiş özeti 72 saat saklanır.

Lisans isteği makine ve uygulama adlarını veya dosya içeriklerini taşımaz. Bundan ayrı olarak `rdc`, kuruluşunuzun [etkinlik günlüğünü](/tr/docs/account-security-activity) yazar: makinenin ve uygulamanın adı, komut, sonucu ve bir hata metni. Bu kayıtlar üç ay saklanır. [Kendi hesap sunucunuzla](/en/docs/on-premise) makineler yalnızca o sunucuyla konuşur.

## Deneme ve Ücretsiz plan geri dönüşü

Yeni kayıtlar Professional veya Business üzerinde 14 günlük ücretsiz deneme ile başlar. Kayıtta bir kredi kartı alınır ve ilk ücret yalnızca deneme bittiğinde düşer; bu yüzden öncesinde iptal etmek hiçbir şeye mal olmaz. Müşteri başına bir deneme mümkündür.

Ücretsiz plan (ücret alınmayan kayıtlı bir hesap) kalıcı tabandır ve kayıt seçeneği olarak sunulmaz. Bir hesap, bir abonelik bittiğinde buraya düşer: iptal edilmiş bir deneme, iptal edilmiş bir ücretli plan veya başarısız bir ödeme. Deneme modelinden önce oluşturulan hesaplar Ücretsiz plan erişimini korur. Çalışan depolar bir abonelik bittikten sonra çalışmaya devam eder. Neyin ne zaman durduğu için bkz. [Her işlemin ihtiyaç duyduğu](/en/docs/subscription-licensing-operations).

Edge kanalındaki hesaplar iki katı limitle Ücretsiz plan üzerinde çalışır ve ücretli plan satın alamaz. Bkz. [Sürüm Kanalları](/en/docs/release-channels).

## Lisansları denetleme ve yenileme

Abonelik durumunu ya da tek bir makinenin durumunu gösterin:

```bash
rdc plan status
rdc plan status -m <machine>
```

Bir makinedeki bir deponun lisansını yenileyin:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

`--repo` referansı yerel `rdc` yapılandırmasında çözülmelidir. Makinede bulunan ama yapılandırmada olmayan bir depo başarısızlık olarak bildirilir. Yenileme durumu dahil kurulu lisans ayrıntıları için `rdc machine status <machine> --licenses` çalıştırın.

## Değerlendirme lisansları

Hesap ayarlarının Trials sekmesi (**/account/eval-licenses**), organizasyona, genellikle bir kavram kanıtı yürüten bir Rediacc partneri tarafından verilen değerlendirme lisanslarını listeler. Her satır sürümü, veriliş tarihini, kalan günlerle son kullanma tarihini ve durumu gösterir. **Download**, etkin bir değerlendirmenin lisans dosyasını kaydeder ve süre dolduktan sonra devre dışıdır. Sona erme kesin bir duruştur. E-posta uyarıları, [Portal Bildirimleri ve E-posta Bildirimleri](/en/docs/portal-notifications) sayfasındaki değerlendirme sona erme tercihini izler.

## İlgili sayfalar

- [Makineler ve kümeler](/en/docs/subscription-licensing-slots)
- [Her işlemin ihtiyaç duyduğu](/en/docs/subscription-licensing-operations)
- [Makinelerde lisans yenileme](/en/docs/subscription-licensing-renewal)
- [Lisans Zinciri ve Yetki Devri](/en/docs/license-chain)
- [Şirket İçi Kurulum](/en/docs/on-premise)
