---
title: "Veri Egemenliği"
description: "Rediacc'ın kendi sunucunuzda barındırılan mimarisinin, küresel yargı bölgelerindeki veri ikameti ve egemenlik gereksinimlerini nasıl desteklediği."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: tr
sourceHash: "3326dac0ddf1fdf6"
sourceCommit: "21963d4f18e02ccb192010cbfe0da54c7bfd291c"
---

Birçok ülke kişisel verilerin ulusal sınırlar içinde saklanmasını ve işlenmesini ya da yurt dışına aktarımın kısıtlanmasını şart koşar. Rediacc'teki depo verileri müşterinin seçtiği makinelerde kalır; bu yüzden o makineleri gereken yargı bölgesine yerleştirmek veriyi orada tutar. Fork'lar aynı makinede yapılır ve yedekler Rediacc'in barındırılan deposuna veya müşterinin yapılandırdığı hedeflere gider.

Bu sayfa ilgili yasaları listeler. Belirli bir dağıtımın bir yasayı karşılayıp karşılamadığı, müşterinin belirlediği makinelerin ve yedek hedeflerinin nerede olduğuna bağlıdır.

## Kendi Sunucunuzda Barındırmanın Neyi Değiştirdiği

| Özellik | Barındırılan SaaS | Kendi sunucunuzda barındırılan Rediacc |
|----------|-------------|---------------------|
| Depo verisi konumu | Sağlayıcının veri merkezleri | Müşterinin makineleri |
| Depo verisi için sınır ötesi aktarım | Sağlayıcıya bağlıdır | Çalışan veri için, [barındırılan komut hizmetinin](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ve yapay zekâ sohbetinin okudukları dışında yok. Rediacc AI ile sohbetler Anthropic'e gider; Anthropic bunları Amerika Birleşik Devletleri, Avrupa, Asya ve Avustralya'da işleyebilir ve verileri Amerika Birleşik Devletleri'nde saklar. Yedekler hesap bölgesine veya müşterinin seçtiği hedefe gider |
| Şifreleme kimlik bilgileri | Çoğunlukla sağlayıcı tarafından yönetilir | Müşterinin yapılandırmasında tutulur |
| Hazırlık kopyaları | Müşterinin denetiminden çıkabilir | Aynı makinede fork |

## Yerel Olmayanlar

Rediacc hesap servisi (portal, lisanslama, denetim günlüğü, isteğe bağlı yapılandırma deposu), kayıt sırasında seçilen bölgede Rediacc tarafından barındırılır. Hesap verilerini, şifreli yapılandırma bloblarını ve Rediacc'ın barındırdığı yedek depolamayı kullanıyorsanız şifreli yedekleri tutar. İçlerindeki depo verilerini okuyamaz. [Barındırılan komut hizmeti](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ve yapay zekâ sohbeti farklıdır: çalışırken komutları, çıktılarını ve okuduklarını okunabilir biçimde işlerler. Her veri türünün nerede durduğu ve hangi yerleşimlerin garantili ya da elinden gelenin en iyisi olduğu için bkz. [Veri Bölgeleri](/tr/docs/data-regions).

Müşteri kendi sunucusunda çalıştırmadığı sürece servis, bir ABD şirketi olan Cloudflare'de çalışır. EU bölgesinde yapılandırmalar, barındırılan yedekler ve denetim dosyaları AB'de saklanır. Yapılandırmalar ve yedekler müşterinin tuttuğu anahtarlarla şifrelenir; hesap verileri Cloudflare'de okunabilir. Hesabı olan her plan, bunun yerine hesap servisini kendi sunucusunda çalıştırabilir: bkz. [Şirket İçi Kurulum](/tr/docs/on-premise). Böyle bir sunucu, Rediacc'in imzaladığı bir sertifikaya ihtiyaç duyar. Sertifikanın süresi dolduktan sonra makineler bu sunucudan yeni veya yenilenmiş lisans kabul etmez. Depoların kopyalanması ve taşınması da yenilenene kadar bekler. Çalışan uygulamalar çalışmaya devam eder.

## Yargı Bölgeleri

Her satır, yasayı ve kendi sunucunuzda barındırmanın ele aldığı kural türünü belirtir. Güvenmeden önce güncel metni kontrol edin.

| Yargı bölgesi | Yasa | İlgili kural |
|--------------|-----|---------------|
| Avrupa Birliği | [GDPR](https://gdpr-info.eu/) | AB/AEA dışına aktarımlar bir aktarım mekanizması gerektirir. Bkz. [GDPR Uyumluluğu](/tr/docs/legal-gdpr). |
| Çin | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Sınır ötesi aktarımlar bir güvenlik değerlendirmesi gerektirebilir. |
| Brezilya | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Güvenlik önlemleri ve kısıtlı uluslararası aktarımlar. |
| Hindistan | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Hükümet, adını belirttiği ülkelere aktarımı kısıtlayabilir. |
| Türkiye | [KVKK](https://kvkk.gov.tr/en/) | Uluslararası aktarımlar kısıtlıdır. |
| Güney Kore | [PIPA](https://www.pipc.go.kr/eng/index.do) | Kişisel verilerin depolamada ve iletimde şifrelenmesi. |
| Japonya | [APPI](https://www.ppc.go.jp/en/legal/) | Aktarımlar, alıcıda yeterli korumayı gerektirir. |
| Avustralya | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | Yurt dışına ifşa için APP 8 ve güvenlik için APP 11. |
| Birleşik Arap Emirlikleri | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Güvenlik önlemleri ve kısıtlı aktarımlar. |
| Suudi Arabistan | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Aktarım kısıtlamaları ve yerelleştirme beklentileri. |
| Singapur | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Makul güvenlik ve aktarım sınırları. |
| Rusya | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Rusya vatandaşlarının kişisel verileri Rusya'daki sunucularda saklanır. |

Şifreleme veya güvenlik önlemleri gerektiren yasalar için, Rediacc'ın sağladığı teknik önlemler depo başına durağan şifreleme ve depo başına yalıtımdır.

## Verileri Yargı Bölgesi İçinde Tutma

1. Makineleri gereken ülkede veya bölgede çalıştırın.
2. Yedek hedeflerini aynı yargı bölgesindeki depolamaya yönlendirin. Bkz. [Yedekleme Hedefleri](/tr/docs/backup-destinations).
3. Yasal gereksinimle eşleşen hesap bölgesini seçin. Seçim kalıcıdır.

## İlgili sayfalar

- [Uyumluluğa genel bakış](/tr/docs/legal-overview)
- [Veri Bölgeleri](/tr/docs/data-regions)
- [GDPR Uyumluluğu](/tr/docs/legal-gdpr)
