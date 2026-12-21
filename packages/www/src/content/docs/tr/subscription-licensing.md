---
title: "Abonelik ve Lisanslama"
description: "Planların, makine yuvalarının ve depo lisanslarının nasıl bir araya geldiği ve lisanslamanın CLI'dan nasıl denetlenip yenileneceği."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: tr
sourceHash: "723426e0d1bf8f34"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# Abonelik ve Lisanslama

Lisanslama, bir aboneliğin kaç makineyi kapsadığına ve bir deponun oluşturulup oluşturulamayacağına, yeniden boyutlandırılıp boyutlandırılamayacağına veya yedeklenip yedeklenemeyeceğine karar verir. Üç parça iş birliği yapar. Hesap sunucusu lisansları imzalar ve kullanımı izler. İş istasyonundaki `rdc` lisansları ister ve SSH üzerinden makinelere kurar. Her makinedeki Rediacc ajanı, kurulu lisansı hesap sunucusunu çağırmadan yerelde doğrular.

## İki tür limit

- **Kayan lisanslar** aynı anda etkin olan makineleri sayar. Bir makine; bir sunucu oluştururken, kopyalarken, taşırken veya geri yüklerken ya da bir lisansı yenilerken ve sonrasındaki 5 saat boyunca bir yuva tutar; hiçbir şeyi değiştirmeyen bir lisans yenilemesi yuva tutmaz. 17 Ocak 2027'den itibaren her lisans bir takvim ayında (UTC) en fazla 5 farklı makineyi kapsar; ücretsiz sağlanan bir planda bu sayı makine yuvası başına 3'tür. Bkz. [Makine yuvaları ve kümeler](/en/docs/subscription-licensing-slots).
- **Depo lisansları**, bir makinedeki bir depoya yetki veren imzalı dosyalardır. Plan limitlerini ve bir son kullanma tarihini taşırlar. Bkz. [Her işlemin ihtiyaç duyduğu](/en/docs/subscription-licensing-operations).

Plan limitleri paylaşılan paketteki tek bir tablodan gelir ve [fiyatlandırma sayfasındaki](/en/pricing) değişken lisans ve ekip hücrelerinin aynı tabloyla uyumlu olduğunu bir test doğrular. Her değişken lisans aynı anda bir makineyi etkinleştirir.

| Plan | Kayan lisanslar | Lisans başına makine | Depo boyutu (GB) | Aylık kurulum | Kullanıcılar | Depolar | Makine başına CPU | Lisans başına aylık fiyat (USD) |
|---|---|---|---|---|---|---|---|---|
| Ücretsiz lisans | 1 | 1 | 3 | 0 | 1 | 1 | 16 | Ücretsiz |
| Ücretsiz | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | Ücretsiz |
| Professional | 1 ile {{limit:PROFESSIONAL.floatingMax}} arası | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | 1 ile {{limit:BUSINESS.floatingMax}} arası | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Sınır yok | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ve üzeri | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Sınır yok | Sınır yok | Sınır yok | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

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

- [Makine yuvaları ve kümeler](/en/docs/subscription-licensing-slots)
- [Her işlemin ihtiyaç duyduğu](/en/docs/subscription-licensing-operations)
- [Makinelerde lisans yenileme](/en/docs/subscription-licensing-renewal)
- [Lisans Zinciri ve Yetki Devri](/en/docs/license-chain)
- [Şirket İçi Kurulum](/en/docs/on-premise)
