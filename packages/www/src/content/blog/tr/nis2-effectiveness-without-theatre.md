---
title: "Yıllık Sızma Testi Bir Uyum Tiyatrosudur. NIS2 Madde 21(2)(f) Bunu Bir Soruna Dönüştürdü."
description: "NIS2, güvenlik ve kurtarma önlemlerinin güncel canlı ortamda işe yaradığına dair kanıt istiyor. Canlı ortamın taze bir kopyasında yapılan haftalık bir tatbikat, tek bir yıllık testi bir yıllık tarihli kayda dönüştürür."
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - sre
  - dr-testing
  - effectiveness
  - incident-reporting
featured: false
language: tr
audience: "NIS2 kapsamındaki temel ya da önemli kuruluşlarda kurtarma ve yama tatbikatları yürüten SRE liderleri, operasyon yöneticileri ve güvenlik mühendisleri."
readerProblem: "Denetçiler kontrollerin güncel canlı ortamda işe yaradığına dair kanıt istiyor, ekibin elinde ise yalnızca eskimiş bir staging ortamına karşı yapılmış yıllık bir test var."
benefit: "Canlı ortamın taze bir kopyasında, tek bir mühendisin yürüttüğü ve denetçinin yeniden kontrol edebileceği tarihli kayıtlar üreten haftalık bir tatbikat."
proofSource:
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/portal-runs.md
  - packages/www/src/content/docs/en/incident-reports.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
sourceHash: "7a9927b472b8694a"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
translatedFrom: en
---

> **Özet.** Çoğu güvenlik ekibi kurtarmayı yılda bir kez, aylar önce canlı ortama benzemeyi bırakmış bir staging kopyasına karşı test eder; NIS2 Madde 21(2)(f) ise artık önlemlerin etkili olduğuna dair kanıt istiyor. Her hafta canlı ortamın taze bir kopyasında yapılan bir tatbikat, o tek ve eskimiş testin yerine bir yıllık tarihli sonuç koyar.
>
> - **Kimin için:** temel ya da önemli bir kuruluşta SRE liderleri, operasyon yöneticileri ve tatbikatları yürüten mühendisler.
> - **Sorun:** "staging'e karşı yıllık sızma testi", bir kontrolün gerçekten çalışan sistemde işe yaradığını göstermez.
> - **Sonuç:** tek bir mühendisin yürütebileceği haftalık bir rutin: canlı ortamı kopyala, değişikliği test et, geri yüklemeyi kanıtla, sonucu kaydet, kopyayı sil.
> - **Tek bir sayı:** [PocketOS testimizde](/tr/blog/i-tested-rediacc-against-the-pocketos-incident) 128 GB'lık bir canlı depo uçtan uca 7,2 saniyede kopyalandı.

## Sorun

Orta ölçekli bir SRE ekibine, bütün bir sistemi (uygulamalar, veritabanları ve yapılandırmalar) en son ne zaman kurtarıp çalıştığını kontrol ettiğini sorun. Yaygın cevap "geçen yılki masa başı tatbikatında" olur.

NIS2 Madde 21(2)(f) "siber güvenlik risk yönetimi önlemlerinin etkinliğini değerlendirmeye yönelik politikalar ve prosedürler" ister. "Yıllık" demez. Madde 21(2)(e) buna "zafiyetlerin ele alınması ve açıklanması dahil, ağ ve bilgi sistemlerinin edinimi, geliştirilmesi ve bakımında güvenlik" maddesini ekler. Birlikte okunduğunda bu iki önlem, güvenlikle ilgili değişikliklerin güncel canlı ortama benzeyen bir ortamda test edilmesini ve testin bir sonuç ürettiğine dair kanıt bulunmasını bekler.

Madde 21(2)(c) yedekleme yönetimini ve felaket kurtarmayı ekler. Hiç geri yüklenmemiş bir yedek, var olan bir kontroldür; işe yaradığı gösterilmiş bir kontrol değil. "Bir yedeğimiz var" ile "geçen salı geri yükledik ve geri yüklenen sistem bir duman testini geçti" arasındaki fark, denetçinin artık sorduğu farktır.

### Staging neden testi geçemez

Bir ekip staging'e karşı test yaptığında, staging'i canlı ortamdan üç şey ayırır.

**Verinin biçimi.** Canlı ortamda uzun kuyruk vardır: 8.000 karakterlik not alanı, NULL içeren eski bir satır, bütün bir CRM geçmişini içe aktarmış kiracı. %1'lik bir örneklem bunları taşımaz.

**Ölçek.** 10.000 satırda 50 ms'de cevap veren bir sorgu, 12 milyon satırda 8 saniye sürebilir. Kaynak tükenmesi hataları veri hacmine bağlıdır.

**Yapılandırma sapması.** Canlı ortam zamanla ortam değişkenleri, döndürülmüş gizli anahtarlar, yenilenmiş sertifikalar ve kapalı olması gereken özellik bayrakları biriktirir. Staging ise geçen yazın yapılandırmasını taşır. Güvenlik hataları tam olarak bu farklarda yaşar.

Yani staging'de geçen bir yama, staging'e karşı alınmış temiz bir sızma testi raporu ve staging'in başarılı bir geri yüklemesi, göründüklerinden daha azını söyler.

### Ekipler neden staging ile yetinir

Gerçek veriye karşı test yapan araçlar test başına fiyatlandırılır. Yedekleme üreticilerinin anında kurtarma özellikleri bir test için yedeği bağlar, ancak her test yine bir mühendis tarafından planlanıp yürütülür; bu yüzden çoğu ekip bunu çeyrekte bir yapar. Veritabanı sanallaştırma gerçekçi veritabanı kopyaları verir ama uygulama servislerini, yapılandırmaları ve konteyner durumunu dışarıda bırakır. Maskeleme araçları test verisinin gizlilik tarafını çözer, yapılandırma tarafını değil. Elle kurulan bir "paralel ortama geri yükleme" tatbikat başına günler sürer. Ortam büyüdükçe her tatbikat daha pahalıya mal olunca tatbikatlar seyrekleşir ve seyrek olan sürekli değildir.

## Ne değişir

Canlı ortamın bir kopyası saniyeler sürdüğünde ve farklılaşana kadar az disk tükettiğinde, tatbikat bir proje olmaktan çıkar. Kopya (Rediacc buna fork der) deponun verisini, konteynerlerini, yapılandırmasını ve yaşam döngüsü kancalarını taşır, asıl sistemden yalıtılmış çalışır ve tatbikat bitince silinir. Fork'ların nasıl çalıştığı [Eğitim: Fork'lama](/tr/docs/tutorial-forking) sayfasında anlatılıyor.

Bir NIS2 programı için bundan üç şey çıkar:

- **Test altındaki sistem güncel canlı ortamdır**; geçen yazdan kalma bir staging kopyası değil, testten dakikalar önce alınmış bir kopya.
- **Tatbikatlar haftalık yapılabilir** ve bir değişiklik penceresi gerektirmez, çünkü kopya varken asıl sistem hizmet vermeyi sürdürür.
- **Dış servislerin kimlik bilgileri kopyanın dışında kalır**, eğer depo gizli anahtarları olarak tutuluyorlarsa; böylece bir tatbikat bir ödeme sağlayıcısını ya da e-posta aktarıcısını canlı anahtarlarla çağırmaz ([Depo gizli anahtarları](/tr/docs/repositories-secrets)).

## Nasıl görünür

Tek bir canlı depo için, tek bir mühendisin yürüttüğü haftalık bir rutin. Buradaki deponun adı `orders`.

**1. Canlı ortamı kopyalayın.** Etiket ISO haftasını taşır, böylece kayıt kendini açıklar.

```bash
rdc repo fork orders --tag drill-2026w19
rdc repo up orders:drill-2026w19
```

**2. Test edilecek değişikliği kopyaya uygulayın.**

```bash
rdc term connect orders:drill-2026w19 -c "apt-get install -y openssl=3.5.5-1"
```

Oturum yalnızca kopyanın içinde çalışır. Depolar arasındaki yalıtım [Mimari](/tr/docs/architecture) sayfasında anlatılıyor.

**3. Ekibin duman testini kopyanın kendi URL'sine karşı çalıştırın.** Bu adım ekibe aittir: sağlık uç noktası, giriş, gerçek bir işlem.

**4. Geri yüklemeyi kanıtlayın.** Bir anlık görüntüyü geçici bir adla geri yükleyip karşılaştırmak, yedeğin açıldığını ve eşleştiğini gösterir:

```bash
rdc backup verify orders --restore-test
rdc backup check orders
```

`--restore-test` anlık görüntüyü geçici bir adla geri yükler, karşılaştırır ve kopyayı siler. `rdc backup check orders` yakın tarihli bir anlık görüntüyü parolayla açar ve bir dosyayı geri yükler. Kontrolü geçen bir anlık görüntü `proven` olarak işaretlenir ([Yedekleri Doğrulama ve Onarma](/tr/docs/backup-restore-verify)).

**5. Kaydedin ve temizleyin.**

```bash
rdc repo delete orders:drill-2026w19 -y
```

Tatbikat web konsolu üzerinden ya da `rdc --proxy` ile yürütüldüğünde her adım sonucuyla birlikte kuruluşun [Çalıştırma geçmişinde](/tr/docs/portal-runs) görünür; böylece fork, test oturumu, doğrulama ve silme tek bir tarihli iz oluşturur. Bunun yanında `rdc` üzerinden yapılan yapılandırma değişiklikleri, retler ve gösterimler, satır satır zincirlenmiş yerel bir günlük dosyasına yazılır ve `rdc config audit verify` bunu kontrol eder ([Denetim günlüğü](/tr/docs/ai-agents-safety-audit)).

Bunu her hafta yürüten tek bir mühendis, yılı bir yerine 52 tarihli tatbikat kaydıyla kapatır.

### Bir olay yaşandığında

NIS2 Madde 23 üç süre belirler: 24 saat içinde erken uyarı, 72 saat içinde bildirim ve bu bildirimden sonraki bir ay içinde nihai rapor. Saat, ekip hizmeti hâlâ geri getirmeye çalışırken işler.

Olağan ikilem şudur: müşterilere hizmet vermek için geri yükle ya da kanıtı korumak için dondur. Bir kopya bu ikilemi ortadan kaldırır: ele geçirilmiş depoyu durumunu analiz için korumak üzere fork'layın ve hizmeti onun yanında son temiz yedekten ayağa kaldırın.

```bash
rdc repo fork orders --tag forensic-2026-05-09
rdc repo pull orders:serving-2026-05-09 --from offsite
rdc repo up orders:serving-2026-05-09
```

Ücretli planlarda, ilan edilen bir olay 24 saatlik ve 72 saatlik sayaçları başlatır; nihai rapor için bir aylık süre ise bildirimden itibaren işler. İmzalı JSON, STIX 2.1 ya da PDF biçimindeki aşamalı üç rapor planlanıyor ve Rediacc'ın barındırdığı hesaplarda henüz kullanıma sunulmadı ([Olay raporları](/tr/docs/incident-reports)). Ağ akış kayıtları planlanıyor ve Rediacc'ın barındırdığı hesaplarda henüz kullanıma sunulmadı. Bu kayıtlar içeriği değil, hacmi ve hedefi gösterir ([Adli inceleme](/tr/docs/forensics)).

## Kanıt

- **Kopyalama hızı:** 128 GB'lık bir canlı depo, diski neredeyse dolu bir canlı makinede uçtan uca 7,2 saniyede fork'landı ([PocketOS testi](/tr/blog/i-tested-rediacc-against-the-pocketos-incident)). Başka donanımlar ve depo yapıları başka sayılar verir; tatbikat rutininin süresi ekibin kendi en büyük deposunda ölçülmelidir.
- **Geri yükleme kanıtı:** bir anlık görüntü, ancak `rdc backup check orders` ya da `--restore-test` gerçek içeriği parolayla açtıktan sonra `proven` olur ([Yedekleri Doğrulama ve Onarma](/tr/docs/backup-restore-verify)).
- **Kurcalama kanıtı:** yerel denetim günlüğü her satırı bir öncekine zincirler; böylece düzenlenmiş ya da silinmiş bir satır zinciri o noktadan itibaren bozar ([Denetim günlüğü](/tr/docs/ai-agents-safety-audit)).

## Sınırlar

| Rediacc'ın verdiği | Ekipte kalan |
|---|---|
| Her tatbikat için canlı ortamın taze, yalıtılmış bir kopyası | Sızma testinin kendisi: testi yine bir kırmızı takım ya da bir test firması yapar |
| Bir anlık görüntüyü `proven` olarak işaretleyen geri yükleme testleri | Duman testleri ve her uygulama için "çalışıyor"un ne anlama geldiği |
| Web konsolu ya da `--proxy` üzerinden çalıştırılan her komutun tarihli geçmişi | Runbook'lar: ne zaman fork'lanacağı, yük devredileceği, müşterilere haber verileceği, kolluğa başvurulacağı |
| Olay sayaçları ve imzalı aşamalı rapor taslakları (ücretli planlar) | Bir olayın bildirilmesi gerekip gerekmediğine karar vermek ve onu yetkili makama iletmek |
| Ücretli planlar için planlanıyor: yakalama etkin depolarda akış kayıtları ve anomali bildirimleri | Bir SIEM ve 7/24 bir SOC: bugün Splunk, Datadog ya da Sentinel bağlayıcısı sunulmuyor |

İki sınır daha var. Fork sunucunun çekirdeğini paylaşır, bu yüzden çekirdek ve işletim sistemi yükseltmeleri bu şekilde test edilmez. Ayrıca uygulama çalışırken alınan bir kopya çökme tutarlıdır, yani elektrik kesintisinden sonraki durumun aynısıdır; bu yüzden başlangıçtaki veritabanı kurtarması da tatbikatın test ettiği şeylerin bir parçasıdır.

"SIEM'i, SOC'u ve Madde 23 bildirimini kim yürütüyor" sorusunun cevabı "henüz kimse" ise, o konuşma her türlü tatbikat aracından önce gelir.

## Sonraki adım

[NIS2 ve DORA](/tr/docs/legal-nis2-dora) sayfasındaki madde madde eşlemeyi okuyun, ardından [Eğitim: Fork'lama](/tr/docs/tutorial-forking) ile rutinin 1. adımını tek bir depoda çalıştırın. Satın alma açısı [tedarik zinciri yazısında](/tr/blog/nis2-supply-chain-self-hosted), bütçe açısı ise [gerçek fatura](/tr/blog/nis2-the-real-bill) yazısında.
