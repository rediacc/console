---
title: "İlk NIS2 Denetim Döngüsünde Alıcıların Bize Söyledikleri"
description: "Orta ölçekli NIS2 kuruluşları çoğu zaman birbiriyle örtüşen beş araca para öder ve yine de güncel canlı ortamda yama ya da kurtarma testi gösteremez. Tek bir self-hosted kontrol düzleminin hangi kalemlerin yerini alabileceğini ve hangilerinin bütçede kaldığını gösteren bir harita."
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - buyer-guide
  - compliance
  - cost
  - mid-market
featured: false
language: tr
audience: "Orta ölçekli NIS2 kuruluşlarında yedekleme, felaket kurtarma, test verisi ya da uyum sözleşmelerini yenileyen CFO'lar, CISO'lar ve satın almacılar."
readerProblem: "Uyum bütçesi birbiriyle örtüşen beş araca, üç sözleşmeye ve iki denetim günlüğüne para ödüyor; denetçinin sorduğu açıklar ise hâlâ kapanmadı."
benefit: "Yedekleme, felaket kurtarma, test için canlı ortam kopyaları ve geri yükleme tek bir self-hosted üründe; daha az kayıt girdisi ve bütçede nelerin kaldığına dair açık bir liste."
proofSource:
  - packages/www/src/content/docs/en/backup-restore.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/cross-backup.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
sourceHash: "c4870fd87350c849"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
translatedFrom: en
---

> **Özet.** Orta ölçekli NIS2 kuruluşları çoğu zaman birbiriyle örtüşen beş güvenlik ve veri aracına para öder ve yine de bir denetçiye güncel canlı ortamda yapılmış bir yama ya da kurtarma testi gösteremez. Bu yığının veri katmanı kısmını tek bir self-hosted ürünle değiştirmek, dört kalemi ve bunların kayıt girdilerini ortadan kaldırabilir; GRC, sertifikasyon, eğitim, sızma testi ve SOC maliyetleri ise yerinde kalır.
>
> - **Kimin için:** yedekleme, felaket kurtarma, test verisi ya da uyum sözleşmelerini yeniden müzakere eden CFO'lar, CISO'lar ve satın almacılar.
> - **Sorun:** yedekleme, felaket kurtarma, test verisi, sızma testi ve GRC ayrı ayrı satın alınır, birbiriyle örtüşür ve aynı açıkları açık bırakır.
> - **Sonuç:** yedekleme, felaket kurtarma, canlı ortam kopyaları ve geri yükleme için tek bir ürün, bunun için tek bir kayıt girdisi ve bütçede nelerin kaldığına dair açık bir liste.
> - **Tek bir sayı:** [PocketOS testimizde](/tr/blog/i-tested-rediacc-against-the-pocketos-incident) 128 GB'lık bir canlı depo uçtan uca 7,2 saniyede kopyalandı; gerçek veri üzerinde haftalık testleri karşılanabilir kılan da budur.

## Sorun

Aralık 2025'te Almanya'da BSI, NIS2 kapsamında olduğunu düşündüğü ancak kayıt yaptırmamış kuruluşlara 47 resmi bildirim gönderdi; Fransa'da ANSSI ve İtalya'da ACN de benzer çalışmalara başladı. Orta ölçekli kuruluşların ilk dalgası, ilk NIS2 denetim döngüsüne NIS2 henüz kimsenin sunumlarında yokken satın alınmış bir güvenlik yığınıyla girdi.

### Büyük resimdeki sayı

Frontier Economics'in Avrupa Komisyonu için hazırladığı 2024 çalışması, AB genelinde NIS2 uyumunun doğrudan yıllık maliyetini yaklaşık 160.000 kuruluşa yayılmış EUR 31,2 milyar olarak hesapladı. Kuruluş başına bu, EUR 150.000 ile 250.000 aralığına düşer; farkı sektör ve büyüklük belirler. Yaklaşık yüzde 35 ila 45'i araçlara gider; personel, eğitim, sertifikasyon ve denetim geri kalanın çoğunu alır. Hiçbir araç tedarikçisi personel ve sertifikasyon payını azaltmaz; bu yüzden NIS2 maliyetlerini yarıya indirmeyi vaat eden bir sunum, genellikle hesabı yalnızca araç kalemi üzerinden yapıyordur.

### Beş araçlık yığın

Tipik bir orta ölçekli yığında beş kategori bulunur. Orta ölçekli kuruluşlar için tipik yıllık aralıklar:

1. **Yedekleme.** EUR 15.000 ila 60.000. Genellikle en eski kalem.
2. **Felaket kurtarma sahası ya da hizmet olarak felaket kurtarma.** EUR 8.000 ila 35.000. Nadiren test edilir; runbook bir alışkanlıktan çok bir umuttur.
3. **Test verisi ya da maskeleme.** Lisanslı araçlar için EUR 25.000 ila 90.000. Birçok ekip bunu atlar ve onun yerine staging'e güvenir.
4. **Sızma testi.** Otonom ya da insan yönetimli, EUR 15.000 ila 80.000. Çoğu ekip yılda bir ya da iki kez test eder.
5. **GRC platformu.** Tedarikçi kaydı, kontrol beyanı ve kanıt toplama için EUR 12.000 ila 60.000.

Bu beş sözleşme nadiren birbiriyle konuşur. Denetim günlükleri ayrıdır, çıkış planları ayrı yazılır ve tedarikçi incelemelerini farklı kişiler yapar.

### Nerede örtüşüyor, nerede açık bırakıyor

Yedekleme, felaket kurtarmayla (çoğu yedekleme tedarikçisi felaket kurtarma satar) ve test verisiyle (anında bağlama özellikleri test verisi ihtiyacının bir kısmını karşılar) örtüşür. Sızma testi ve otonom test hem alternatif hem de tamamlayıcı olarak satılır. GRC her şeyle farklı derinliklerde entegre olur; bu da hangi kanıtın esas alınacağı sorusunu doğurur.

Açıklar daha önemlidir, çünkü NIS2'nin gün yüzüne çıkardığı şey açıklardır:

- **Gerçek canlı ortam verisinde yama doğrulama.** Yedekleme araçları kurtarılmış bir yedek üzerinde test eder; maskeleme araçları yapılandırmayı kaybeder; sızma testleri genellikle staging'i hedef alır.
- **Sürekli etkinlik kanıtı.** Madde 21(2)(f) yıllık bir testten fazlasını bekler ve beş kategorinin hiçbiri varsayılan olarak haftalık kanıt üretmez (bkz. [sürekli etkinlik](/tr/blog/nis2-effectiveness-without-theatre)).
- **Kayıt şişmesi.** Her tedarikçi kendi DPA'sını, alt işleyenlerini ve çıkış planını getirir (bkz. [tedarik zinciri yazısı](/tr/blog/nis2-supply-chain-self-hosted)).
- **Madde 23 raporlaması.** 24 saatlik, 72 saatlik ve bir aylık raporlar bir SIEM, bir SOC ve bildirimin nasıl yapılacağını bilen bir kişi gerektirir.

## Ne değişir

Rediacc veri katmanı kategorilerini, müşterinin kendi sunucularında çalışan tek bir ürünle karşılar:

- **Yedekleme.** İkinci bir makineye ya da yalnızca şifreli veri alan, Rediacc tarafından barındırılan depolamaya sıcak ya da soğuk zamanlanmış anlık görüntüler. İlk çalıştırmadan sonra yalnızca değişen veri yüklenir ve saklama süresi depo bazında ayarlanır ([Yedekleme ve Geri Yükleme](/tr/docs/backup-restore)).
- **Felaket kurtarma.** Aynı yedekler SSH'nin ulaştığı, desteklenen bir Linux çalıştıran her makinede geri yüklenir ve `rdc repo migrate orders --to spare` bir depoyu makineler arasında taşır. Felaket kurtarma sahası kiralık başka bir sunucu ya da şirket içi bir kabin olabilir; veri yolunda bir felaket kurtarma tedarikçisinin bulutu yoktur ([Çapraz Yedekleme Stratejisi](/tr/docs/cross-backup)).
- **Test için canlı ortam kopyaları.** Fork, bir deponun saniyeler içinde oluşturulan ve asıl depodan yalıtılmış tam bir kopyasıdır (veri, yapılandırmalar, konteynerler) ([Risksiz Yükseltmeler](/tr/docs/risk-free-upgrades)).
- **Kanıtlanmış geri yükleme.** `rdc backup verify orders --restore-test` bir anlık görüntüyü geçici bir adla geri yükler ve karşılaştırır; böylece kanıt, yüklenmiş bir dosya değil, işe yaramış bir geri yüklemedir ([Yedekleri Doğrulama ve Onarma](/tr/docs/backup-restore-verify)).

Bu, tek bir lisans, tek bir yükseltme kararları dizisi ve tek bir kayıt girdisi içinde dört kategori demektir (yedekleme, felaket kurtarma, test verisi, anında geri yükleme).

## Nasıl görünür

Örnek bir senaryo. Şirket ve tüm rakamlar ölçülmüş sonuçlar değil, değişikliğin biçimini göstermek için uydurulmuştur: önemli kuruluş olarak sınıflandırılmış, 250 çalışanlı bir üretici; canlı ortam 4 ila 6 sunucuda, üç kişilik bir güvenlik ekibi.

**Önce:**

- Yedekleme lisansı, yılda EUR 24.000
- Aynı tedarikçiden hizmet olarak felaket kurtarma, yılda EUR 12.000
- Test verisi için şirket içinde yazılmış bir döküm ve kopyalama betiği; lisansı ücretsiz ama iki haftada bir bir mühendisin yarım gününü alıyor
- Yıllık sızma testi, EUR 22.000
- GRC platformu, yılda EUR 18.000

**Sonra:**

- Self-hosted iş yükleri için tek bir Rediacc aboneliği (planlar [fiyatlandırma sayfasında](/tr/pricing))
- Birincil ve ikincil için zaten bütçede olan mevcut IaaS sunucuları
- Sızma testi ve GRC platformu olduğu gibi kalır
- Test verisi betiği emekliye ayrılır ve mühendisin iki haftada bir harcadığı yarım gün, canlı ortamın taze bir kopyasında yapılan haftalık bir tatbikata gider

Bu senaryoda tedarikçi kaydının veri katmanı bölümü beş girdiden ikiye (yazılım lisansı ve IaaS sağlayıcısı) iner ve kurtarma hikâyesi tek bir yıllık testten `proven` olarak işaretlenen haftalık geri yüklemelere geçer. Her sözleşme seti farklıdır; herhangi bir karardan önce bu alıştırmayı gerçek sözleşmeler üzerinde yapmaya değer.

## Kanıt

- **Kopyalama hızı:** 128 GB'lık bir canlı depo için uçtan uca 7,2 saniye ([PocketOS testi](/tr/blog/i-tested-rediacc-against-the-pocketos-incident)). Donanım ve depo yapısı bu rakamı değiştirir.
- **Geri yükleme kanıtı:** `proven` durumu yalnızca gerçek içeriği parolayla açan bir kontrol tarafından ayarlanır ([Yedekleri Doğrulama ve Onarma](/tr/docs/backup-restore-verify)).
- **Madde bazında kapsam:** Rediacc'ın her NIS2 ve DORA maddesi için ne yaptığının herkese açık eşlemesi [NIS2 ve DORA](/tr/docs/legal-nis2-dora) sayfasında.

## Sınırlar

Sağ sütun soldakinden daha uzun. NIS2'nin maliyetinin dürüst görünümü budur.

| Rediacc'ın ortadan kaldırdığı | Hâlâ bütçede olanlar, kalem kalem |
|---|---|
| Yedekleme tedarikçisi lisansı | Tedarikçi kaydı, kontrol beyanı, kanıt toplama ve SOC 2 ya da ISO 27001 denetim desteği için GRC platformu |
| Felaket kurtarma sahası sözleşmesi ya da hizmet olarak felaket kurtarma | Sertifikasyon denetimleri (ISO 27001, SOC 2, BSI C5); Rediacc'ın kendisi henüz sertifikalı değil |
| Test verisi ya da maskeleme lisansı | Personel eğitimi ve farkındalık (Madde 21(2)(g)) |
| Yedekleme tedarikçisindeki anında kurtarma lisansı | Şirket genelinde MFA; Rediacc kendi portalı için kimlik doğrulama uygulamasıyla 2FA sunar, kurumsal bir MFA platformu değil |
| | Sızma testi; Rediacc testi değil, hedef ortamı verir |
| | Madde 23 için SIEM ve SOC; ücretli planlarda Rediacc bir olay zaman çizelgesi ekler (akış kayıtları ve imzalı aşamalı rapor taslakları planlanıyor), operasyonel raporlama katmanını değil |
| | IaaS sağlayıcısı; Rediacc altyapının yerine değil, üzerinde çalışır |
| | Programı yürüten insanlar |

Bir ekibin canlı ortamın güven sınırının dışındaki geliştiriciler için anonimleştirilmiş veriye ihtiyaç duyduğu durumlarda maskeleme de yerini kaybetmez: fork, canlı ortamın verisiyle birlikte canlı ortamın bir kopyasıdır. Rediacc'ın GRC platformunun yerini aldığı sonucuna varan bir alıcı denetçiyi hayal kırıklığına uğratır; ikisi farklı işler yapar.

## Sonraki adım

Geçen yılın en büyük üç güvenlik ve altyapı kalemini listeleyin, bunları yukarıdaki beş kategoriye eşleyin ve veri katmanına ait olanlardan hangilerini [Yedekleme ve Geri Yükleme](/tr/docs/backup-restore) ile [Çapraz Yedekleme Stratejisi](/tr/docs/cross-backup) karşılayacağını kontrol edin. Ticari koşullar [Abonelik ve Lisanslama](/tr/docs/subscription-licensing) sayfasında.
