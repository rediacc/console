---
title: "Madde 21(2)(d) Bir Tedarikçi Sorusudur. Self-Hosting Cevabı Kısaltır."
description: "NIS2 Madde 21(2)(d), veri yolundaki her tedarikçiyi tedarikçi kaydına sokar. Yedekler ve kopyalar müşterinin kendi sunucularında çalıştığında ve anahtar müşteride kaldığında, kayıt kısalır ve zor sorular kolaylaşır."
author: Rediacc
publishedDate: 2026-05-09
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - supply-chain
  - self-hosted
  - sovereignty
  - compliance
featured: false
language: tr
audience: "NIS2 kapsamındaki temel ya da önemli kuruluşlarda yedekleme, felaket kurtarma ya da veri işleme sözleşmelerini yenileyen CISO'lar ve satın alma yöneticileri."
readerProblem: "Veri yolundaki her SaaS tedarikçisi, alıcının değerlendirmesi, izlemesi ve gerektiğinde değiştirebilmesi gereken dört tedarikçi kaydı girdisi ekler."
benefit: "Şifreleme anahtarı müşteride kalarak müşterinin kendi sunucularında çalışan yedekleme, geri yükleme ve canlı ortam kopyaları; böylece yazılım tedarikçisi bir veri işleyen değil, bir lisans girdisi olur."
proofSource:
  - packages/www/src/content/docs/en/architecture.md
  - packages/www/src/content/docs/en/architecture-config.md
  - packages/www/src/content/docs/en/config-storage.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/docs/en/legal-data-sovereignty.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
sourceHash: "73c45bc6de08dde5"
sourceCommit: "ba89aed61ae17a5a809f928bf9a9d4416d45f863"
translatedFrom: en
---

> **Özet.** NIS2 Madde 21(2)(d), veri yolundaki tedarikçileri yönetim kurulu düzeyinde bir soruya dönüştürür ve çoğu yedekleme düzeni tedarikçi kaydına aynı anda dördünü birden sokar. Veri katmanı müşterinin kendi sunucularında çalıştığında ve anahtar müşteride olduğunda, yazılım tedarikçisi veri yolundan çıkar ve kayıt küçülür.
>
> - **Kimin için:** yedekleme, felaket kurtarma ya da veri işleme sözleşmelerini yeniden müzakere eden CISO'lar ve satın alma yöneticileri.
> - **Sorun:** bir SaaS yedekleme tedarikçisi kendi uygulamasını, bulutunu, anahtar saklamasını ve alt işleyenlerini kayda sokar; alıcı ise yalnızca tek bir sözleşmeyi müzakere edebilir.
> - **Sonuç:** tedarikçi ilişkisi bir yazılım lisansına dönüşür. Sunucu sağlayıcısı, zaten olduğu gibi kayıtta kalır.
> - **Tek bir sayı:** aşağıdaki örnek kayıtta yedekleme bölümü, dört alt işleyenli tek bir kritik tedarikçiden, bir kritik IaaS girdisine ve bir kritik olmayan lisansa iner.

## Sorun

2020'de kâr amacı gütmeyen kuruluşlara ve okullara hizmet veren bir SaaS sağlayıcısı olan Blackbaud'un yedekleme ortamına sızıldı. 13.000'den fazla müşteri kuruluşa olaydan sonra bildirim yapıldı. Ardından gelen uzlaşmalar arasında eyalet başsavcılarına ödenen 49,5 milyon dolar ve yanıltıcı açıklamalar nedeniyle SEC'in kestiği 3 milyon dolarlık ceza vardı. Bu müşterilerin her birinin bir Veri İşleme Sözleşmesi vardı, birçoğu SOC 2 raporunu okumuştu ve birçoğunun risk kaydında tedarikçi bir seviye ve bir sorumluyla yer alıyordu. Bunların hiçbiri zincirleme etkiyi durduramadı, çünkü veri sınırın tedarikçi tarafında duruyordu.

### 21(2)(d) ne istiyor

Direktif, kuruluşlardan "(d) her bir kuruluş ile doğrudan tedarikçileri veya hizmet sağlayıcıları arasındaki ilişkilere dair güvenlikle ilgili hususlar dahil, tedarik zinciri güvenliği" içeren önlemler almasını ister.

Bir alıcı için iki nokta önemlidir. Birincisi, yükümlülük tedarikçide değil kuruluştadır: bir tedarikçinin ISO 27001 ya da SOC 2 belgesi risk değerlendirmesinin bir girdisidir, onun yerini tutmaz. İkincisi, beklenen uygulama sözleşmeden daha geniştir. Komisyon Uygulama Tüzüğü (AB) 2024/2690, kritikliğe göre sınıflandırılmış, operasyonlara ve veriye yönelik risk açısından değerlendirilmiş ve belirli aralıklarla yeniden değerlendirilen, tedarikçilerin kendi tedarikçilerini de kapsayan bir BİT tedarikçileri kaydını tarif eder. Pratikte canlı ortam verisine mantıksal erişimi olan her tedarikçi listelenmeli, puanlanmalı, izlenmeli ve değiştirilebilir olmalıdır. Çoğu düzenin çöktüğü yer "değiştirilebilir" kısmıdır.

### Tek bir SaaS sözleşmesinin arkasındaki dört katman

Bir SaaS yedekleme ürünü tek bir kaydı yazdığında ona dört katman dokunur:

1. **Tedarikçi uygulaması.** Veriyi alan ve yönlendiren, tedarikçinin çalıştırıp yamaladığı kod.
2. **Tedarikçi bulutu.** Uygulamanın çalıştığı hiper ölçekli bulut bölgesi ya da veri merkezi; çoğu zaman bir alt işleyen sözleşmesi altında.
3. **Tedarikçinin anahtar saklaması.** Durağan veriyi koruyan anahtarlar. Genellikle tedarikçide durur; "müşteri tarafından yönetilen anahtarlar" bile çoğu zaman tedarikçinin IAM'inin çağırabildiği bir bulut KMS'inde yaşar.
4. **Tedarikçinin alt işleyenleri.** Veriyi ya da veriyle ilgili üst veriyi taşıyabilen CDN, gözlemlenebilirlik, faturalama ve destek araçları.

Her katman, kendi olay geçmişine sahip bir kayıt girdisidir. SaaS sözleşmesini yenilemek dördünü birden yeniler ve yalnızca ilki müzakere edilebilir. Modern SaaS yedekleme ürünleri anahtar ayrımını iyileştirdi ve üst seviyelerde müşterinin sağladığı anahtarları (BYOK) sunuyor, ancak dört katmanlı yapı aynı kalıyor: herhangi bir katmandaki ihlal tüm müşterilere aynı anda ulaşır, çünkü her müşterinin verisi sınırın aynı tarafındadır.

## Ne değişir

Rediacc ile veri katmanı, müşterinin kontrol ettiği sunucularda çalışır. Komut satırı aracı operatörün iş istasyonunda çalışır ve müşterinin kendi makinelerine SSH üzerinden ulaşır; işi oradaki müşteri sunucusundaki bileşen yapar. Operatör bir depoyu yedeklemek, geri yüklemek ya da kopyalamak için hiçbir zaman Rediacc altyapısında oturum açmaz. Mimari [Mimari](/tr/docs/architecture) sayfasında anlatılıyor.

Kayıt açısından bundan üç şey çıkar:

- **Veri yolunda Rediacc bulutu yok.** Yedekler müşterinin kontrol ettiği ikinci bir makineye ya da yalnızca şifreli veri alan, Rediacc tarafından barındırılan yedekleme depolamasına gider.
- **Anahtar müşteride kalır.** Her deponun şifreleme kimlik bilgisi operatörün yapılandırmasında tutulur ve komut satırı aracı burada anlatıldığı gibi kullanıldığında Rediacc'a hiçbir zaman okunabilir biçimde gönderilmez ([Yapılandırma dosyası](/tr/docs/architecture-config)). Anahtar emaneti yoktur; bu da Rediacc'ın kaybolan bir kimlik bilgisini kurtaramayacağı anlamına gelir.
- **Yapılandırma deposu yapılandırmayı okuyamaz.** Yapılandırma hesap sunucusu üzerinden eşitlendiğinde istemcide şifrelenir ve sunucu açamadığı bir veriyi saklar ([Yapılandırma depolaması](/tr/docs/config-storage)).

Self-hosted operatörler için Rediacc ile ilişki bir veri işleme sözleşmesi değil, bir yazılım lisansıdır. Bir SaaS tedarikçisi müşteri tarafından yönetilen anahtarlar sunabilir; "veri yolunda değiliz" diyemez.

## Nasıl görünür

Değişikliğin biçimini göstermek için yazılmış örnek bir kayıt satırı. Şirket, tedarikçi ve rakamlar uydurmadır: önemli kuruluş olarak sınıflandırılmış, 280 çalışanlı bir üretici.

| Alan | Önce: SaaS yedekleme |
|---|---|
| Tedarikçi | Acme Backup SaaS |
| Seviye | Kritik |
| İşlenen veri | Canlı ortam veritabanı, müşteri kişisel verileri, finansal kayıtlar |
| Alt işleyenler | AWS (eu-central-1), Datadog, Stripe, Zendesk |
| Anahtar saklama | Tedarikçi tarafından yönetilen (müşterinin sağladığı anahtarlar mevcut seviyede yok) |
| Çıkış planı | "Fesihten sonraki 30 gün içinde CSV olarak veri dışa aktarımı" |

| Alan | Sonra: bir IaaS sağlayıcısında self-hosted |
|---|---|
| Tedarikçiler | (1) [Rediacc](/tr/legal-information), yazılım lisansı; (2) IaaS sağlayıcısı |
| Seviye | (1) Kritik değil, veri katmanı yok; (2) Kritik, veri katmanı müşterinin kontrolünde |
| İşlenen veri | (1) Yok; (2) Şifreli birimler, anahtarlar müşteride |
| Alt işleyenler | (1) Self-hosted kullanımda yok; (2) IaaS sağlayıcısının DPA'sında listelendiği gibi |
| Anahtar saklama | Müşteri |
| Çıkış planı | İkinci makineden `rdc repo pull orders --from-machine backup-1` ya da saklanan bir anlık görüntüden `rdc backup restore orders@server-1 -m server-1 --as orders-restored` |

Kritik girdi, çoğu ekibin zaten değerlendirdiği ve zaten bir DPA'sı olduğu bir ilişki olan IaaS sağlayıcısına geçer. Yazılım tedarikçisi bir lisans girdisi haline gelir.

## Kanıt

- **Veri yolu:** self-hosted bir kurulumda depo verisinin dolaştığı yerler yalnızca iş istasyonu, müşterinin sunucusu ve müşterinin yedekleme hedefidir ([Mimari](/tr/docs/architecture)).
- **Anahtar saklama:** depo kimlik bilgileri operatörün yapılandırmasında yaşar; eşitlenen yapılandırma deposu yalnızca istemcide şifrelenmiş veri tutar ([Yapılandırma depolaması](/tr/docs/config-storage)).
- **Madde madde eşleme:** Rediacc'ın her NIS2 ve DORA maddesi için neyi kapsayıp neyi kapsamadığı [NIS2 ve DORA](/tr/docs/legal-nis2-dora) sayfasında herkese açıktır.

## Sınırlar

Self-hosting tedarikçi listesini değiştirir; ortadan kaldırmaz.

- **Diğer tedarikçiler kalır.** Donanım ya da IaaS sağlayıcısı, hipervizör, işletim sistemi, konteyner kayıt deposu ve her temel imaj hâlâ kayıt girdisidir.
- **Henüz sertifika yok.** Rediacc bugün ISO 27001, SOC 2 ya da BSI C5 belgesine sahip değil. Veri yolu argümanı bu sertifikaların kapsayacağı alanı daraltır, ancak sertifikayı şart koşan bir alıcı için onların yerini tutmaz.
- **GRC ekipte kalır.** Rediacc, `rdc` üzerinden yapılan yapılandırma değişikliklerinin, retlerin ve gösterimlerin özet zinciriyle bağlanmış yerel bir günlüğünü tutar ve `rdc config audit verify` bunu kontrol eder ([Denetim günlüğü](/tr/docs/ai-agents-safety-audit)). Bir tedarikçi kaydı, bir kontrol çerçevesi ya da kanıt toplama sunmaz; bunlar hâlâ bir GRC platformundan gelir.
- **Barındırılan seçenekler bir tercihtir.** Rediacc tarafından barındırılan yedekleme depolamasını ya da barındırılan konsolu seçen ekipler, o kısım için Rediacc'ı bir hizmet sağlayıcısı olarak ekler. Barındırılan yedekler şifreli kalır. Barındırılan konsol [yapılandırmanın bölümlerini açar](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ve çalışırken komutları ve sonuçlarını okunabilir biçimde işler.
- **Kaybolan kimlik bilgisi kaybolmuştur.** Emanet olmadığı için kimlik bilgisinin yedeği müşterinin sorumluluğundadır.

### "NIS2'ye hazır" her tedarikçiye altı soru

1. **Durağan verimizin anahtarı nerede?** "Bizim HSM'imizde" ya da "çağırabildiğimiz bir KMS'te" cevabı, tedarikçiyi anahtar zincirine sokar.
2. **Sözleşmeyi bir kenara bırakırsak, tedarikçide kim teknik olarak verimizi okuyabilir?** Kimin izinli olduğu değil; denetim günlüğü kapalıyken kimin okuyabileceği.
3. **Geri yükleme gerçek bir canlı ortam kopyasında mı, yoksa sentetik veride mi test ediliyor?** İkincisi kurtarmayı değil, dosya bütünlüğünü test eder (bkz. [sürekli etkinlik](/tr/blog/nis2-effectiveness-without-theatre)).
4. **Denetim izi, işlemi bir insanın mı yoksa bir yapay zekâ ajanının mı yaptığını söylüyor mu?** Ajan etkinliği hızla artıyor ve ikisini ayırt edemeyen bir günlük bir açık olarak okunur.
5. **Hangi alt işleyenlerin, üst veri dahil, mantıksal erişimi var?** Faturalama, gözlemlenebilirlik ve destek araçları genellikle üst veriyi görür; bu da asıl içerik şifreli olsa bile yapıyı sızdırabilir.
6. **Tedarikçi AB dışından bir alıcı tarafından satın alınırsa veri yoluna ne olur?** Bugünkü bir veri yerleşimi iddiası, üç yıl sonrası için bir söz değildir.

Altı sorunun dördünü cevaplayan ve diğer ikisini açıkça söyleyen bir tedarikçi, altısını da kendinden emin bir şekilde cevaplayandan daha inandırıcıdır.

## Sonraki adım

Mevcut yedekleme tedarikçisinin dört katmanını çizin ve altı soruyu ona sorun, ardından [NIS2 ve DORA](/tr/docs/legal-nis2-dora) sayfasındaki madde madde eşlemeyle karşılaştırın. Veri yerleşimi [Veri Egemenliği](/tr/docs/legal-data-sovereignty) sayfasında, maliyet tarafı ise [gerçek fatura](/tr/blog/nis2-the-real-bill) yazısında ele alınıyor.
