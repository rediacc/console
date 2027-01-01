---
title: "SOC 2 Uyumluluğu"
description: "Rediacc'ın denetim günlüğünün, değişiklik iş akışının ve erişim denetimlerinin SOC 2 Güven Hizmeti Ölçütleri kanıtını nasıl desteklediği."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: tr
sourceHash: "b4bfa4f041eeec7f"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

SOC 2, AICPA'nın bir güvence çerçevesidir. Bir denetçi, bir kuruluşun kontrollerinin beş Güven Hizmeti Ölçütüne göre çalışıp çalışmadığını sınar: güvenlik, erişilebilirlik, işleme bütünlüğü, gizlilik ve mahremiyet. Referans: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc, kendi sunucunuzda barındırılan araçlar için bir SOC 2 raporuna sahip değildir ve bir kuruluşu uyumlu hâle getiremez. Bir denetçinin örnekleyebileceği teknik kontroller ve kanıt sağlar.

## Ölçüt Eşlemesi

| Ölçüt | Rediacc yeteneği |
|----------|--------------------|
| Güvenlik (CC6) | Depo başına durağan şifreleme, makinelere SSH anahtarıyla erişim, depo başına bir Docker daemon'u ve ağ. Kimlik bilgileri müşterinin yapılandırmasında tutulur. |
| Erişilebilirlik (A1) | `rdc repo push` ve `rdc repo pull` ile şifreli yedekler, geri alma için fork'lar. Bkz. [Yedekleme Hedefleri](/tr/docs/backup-destinations). |
| İşleme bütünlüğü (PI1) | Rediaccfile `up` ve `down` kancaları dağıtımları tekrarlanabilir kılar. `rdc repo admin validate` depo bütünlüğünü denetler. |
| Gizlilik (C1) | Depo başına şifreleme ve yalıtım. Yapılandırma deposu istemcide şifrelenir ve sunucu yalnızca şifreli veri tutar. |
| Mahremiyet (P1-P8) | Depo verileri, şifreli olan barındırılan yedekler ile [barındırılan komut hizmetinin](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ve yapay zekâ sohbetinin okudukları dışında müşterinin makinelerinde kalır. Şifreleme kimlik bilgileri müşterinin yapılandırmasında tutulur. |

## Denetim İzi

Denetim günlüğü şunları kaydeder:

- **Kimlik doğrulama.** Oturum açma, oturum kapatma, parola değişiklikleri, iki aşamalı doğrulama değişiklikleri ve oturum iptali.
- **Yetkilendirme.** API token oluşturma ve iptali, rol değişiklikleri ve ekip üyeliği.
- **Yapılandırma.** Yapılandırma deposu push ve pull, üye yönetimi ve erişim hataları.
- **Lisanslama.** Lisans düzenleme ve abonelik değişiklikleri.
- **Makine işlemleri.** Depo oluşturma, başlatma, durdurma ve silme, fork, yedek push ve pull, dosya eşitleme ve terminal oturumları.

Kuruluş yöneticileri portal etkinlik sayfasında türe ve tarihe göre filtreler ve kendi araçları için JSON dışa aktarır. Bkz. [Hesap Güvenliği](/tr/docs/account-security).

## Değişiklik Yönetimi

Fork, üretim durumundan başlayan, incelenebilir bir değişiklik yolu sağlar.

1. Üretim deposunu `rdc repo fork` ile fork'layın.
2. Değişikliği fork üzerinde uygulayın ve test edin.
3. Fork'u `rdc repo promote` ile yükseltin.

Makine işlemleri denetim günlüğüne zaman damgası ve işlemi yapan kimlikle kaydedilir. Onay ve inceleme adımları kuruluşun kendi sürecidir; çünkü günlük neyin yapıldığını gösterir, onaylanıp onaylanmadığını göstermez.

## Erişim Denetimi

- **Makineler.** SSH anahtarıyla kimlik doğrulama.
- **API token'ları.** Kapsamlı izinler ve isteğe bağlı IP bağlama. Bir üye ekipten ayrıldığında token'lar iptal edilir.
- **Depolar.** Bir depoya erişim, aynı makinedeki başka bir depoya erişim vermez.
- **Yapılandırma deposu.** Dönen token'lar ve anında üye iptali. Bkz. [Yapılandırma Depolama](/tr/docs/config-storage).

## Kuruluş Güvenlik Ayarları

Sahipler ve yöneticiler bu kontrolleri portaldaki Kuruluş güvenliği sayfasından tüm kuruluş için belirler. Aynı sayfadaki uyumluluk dışa aktarımı her ayarı geçerli değeri, her güvenlik seviyesindeki değeri ve aşağıdaki ölçütlerle birlikte listeler; böylece bir denetçi dışa aktarımdan aldığı örneği bu tabloyla karşılaştırabilir. Bkz. [Kuruluş Güvenliği](/tr/docs/organization-security).

| Ayar | Dışa aktarım anahtarı | SOC 2 ölçütleri |
|---|---|---|
| İki faktörlü doğrulamayı zorunlu kıl | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| İki faktörlü doğrulama süre tanıma (gün) | `identity.twoFactorGraceDays` | CC6.1 |
| Oturum boşta kalma zaman aşımı (dakika) | `session.idleMinutes` | CC6.1 |
| Oturum süresi (saat) | `session.absoluteHours` | CC6.1 |
| API belirteci azami süresi (gün) | `token.apiMaxDays` | CC6.1, CC6.2 |
| API belirteçlerinin süresi dolmalı | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Aracı yetkisi azami süresi (gün) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Bağlı yapay zekâlar orijinallerin silinmesini isteyemez | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Gözetimsiz pencere azami süresi (saat) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Zorunlu güvenlik e-postaları | `notice.mandatorySecurityMails` | CC7.2 |
| Davet alan adları | `membership.inviteDomains` | CC6.2 |
| Depo boşta kilitleme azami süresi (dakika) | `config.maxIdleLockMinutes` | CC6.1 |
| Onay penceresi azami süresi (dakika) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Riskli izin | `config.dangerousAllow` | CC6.3, CC8.1 |
| Anahtar değişiminden sonra yeniden davet et | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Ek doğrulama alt sınırı | `config.stepupMinimum` | CC6.1 |
| Yapay zekâ modları kapalı | `console.aiModesDisabled` | CC6.3, CC8.1 |
| SSH geçişi ufku (gün) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Deponun başka bir kuruluş tarafından devralınması | `repository.takeover` | CC6.2, CC6.3 |
| Bir uygulama kopyasının en açık başlangıç durumu | `exposure.copiesStart` | CC6.1, CC6.6 |
| Kritik bir açıkta her uygulamayı kendiliğinden kapat | `exposure.autoClose` | CC6.6, CC7.3 |
| Bir uygulamanın en açık durumu (henüz sunulmuyor) | `exposure.appState` | CC6.6 |
| Kilidi açmak için passkey iste | `config.requirePasskey` | CC6.1 |
| Ayrı onay anahtarı | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Ekip yalıtımı | `config.teamIsolation` | CC6.1, CC6.3 |
| Güvenlik iletişim kişisi | `notice.securityContact` | CC7.3 |

## İlgili sayfalar

- [Uyumluluğa genel bakış](/tr/docs/legal-overview)
- [Güvenlik Modeli](/tr/docs/security-model)
- [Depolar](/tr/docs/repositories)
