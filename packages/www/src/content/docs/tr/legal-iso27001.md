---
title: "ISO 27001 Uyumluluğu"
description: "Rediacc'ın varlık yönetimi, kriptografi, yedekleme, günlükleme ve ağ güvenliği için ISO 27001 Ek A kontrolleriyle nasıl eşleştiği."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: tr
sourceHash: "086627cc925428f5"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

ISO/IEC 27001:2022, bilgi güvenliği yönetim sistemleri (ISMS) için uluslararası standarttır. Referans: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc, bir ISMS'deki teknik kontrollerin yalnızca bir bileşenidir. Her kontrolü kapsamaz ve bir kuruluşu sertifikalandırmaz. Tablo, desteklediği kontrolleri eşleştirir.

## Ek A Eşlemesi

2022 sürümü Ek A'yı organizasyonel, insan, fiziksel ve teknolojik kontroller olarak gruplar. Aşağıdaki etiketler kontrol konusunu adlandırır.

| Kontrol konusu | Rediacc yeteneği |
|---------------|--------------------|
| Varlık envanteri | Her deponun benzersiz bir GUID'i vardır. `rdc machine status <machine> --repositories` bir makinedeki depoları listeler. |
| Kriptografi | Her depo durağan halde kendi anahtarıyla şifrelenir. Uzak işlemler SSH üzerinden çalışır. Yapılandırma deposu istemcide şifrelenir. |
| Erişim denetimi | SSH anahtarları, IP bağlamalı ve ekip kapsamlı API token'ları, isteğe bağlı iki aşamalı doğrulama. |
| Yedekleme | Şifreli hedeflere `rdc repo push` ve `rdc repo pull`. `rdc repo admin validate` bütünlüğü denetler. Bkz. [Yedekleme Hedefleri](/tr/docs/backup-destinations). |
| Günlükleme ve izleme | Denetim günlüğü kimlik doğrulamayı, API token'larını, yapılandırma deposunu, lisanslamayı ve makine işlemlerini kaydeder. `rdc machine status` makine sağlığını gösterir. |
| Ağ güvenliği | Depo başına bir Docker daemon'u ve ağ; böylece depolar birbiriyle iletişim kurmaz. |
| Güvenli geliştirme | Fork'lar üretimle denk test ortamları sağlar. Bir fork, temizlenmedikçe üretim verisini yine de tutar. |

## Varlık Yönetimi

Her depo ayrı bir varlıktır:

- Oluşturulurken atanan bir GUID'i vardır.
- `rdc machine status <machine> --repositories` makine başına depoları gösterir.
- Fork ilişkileri, klonlanmış bir ortamın nereden geldiğini kaydeder.

## Değişiklik Yönetimi

Fork iş akışı bir değişiklik sürecine uyar:

1. **Fork.** `rdc repo fork` üretim deposunu kopyalar.
2. **Test.** Değişikliği fork üzerinde uygulayın ve doğrulayın.
3. **Yükseltme.** `rdc repo promote` fork'u üretimin yerine geçirir.
4. **Denetim.** Denetim günlüğü her işlemi zaman damgası ve işlemi yapan kimlikle kaydeder.

Denetim günlüğü neyin yapıldığını gösterir, değişikliğin onaylanıp onaylanmadığını göstermez. Onay, kuruluşun kendi sürecinde kalır.

## İzleme

- Denetim günlüğü dışa aktarımı, dönemsel güvenlik incelemelerini destekler.
- `rdc machine status <machine> --system` makine sağlığını gösterir.
- `rdc repo admin validate`, beklenmedik bir kapanıştan veya bir yedekten sonra depo bütünlüğünü doğrular.

## Kuruluş Güvenlik Ayarları

Sahipler ve yöneticiler bu kontrolleri portaldaki Kuruluş güvenliği sayfasından tüm kuruluş için belirler. Aynı sayfadaki uyumluluk dışa aktarımı her ayarı geçerli değeri, her güvenlik seviyesindeki değeri ve aşağıdaki Ek A kontrolleriyle birlikte listeler; böylece bir denetçi dışa aktarımdan aldığı örneği bu tabloyla karşılaştırabilir. Bkz. [Kuruluş Güvenliği](/tr/docs/organization-security).

| Ayar | Dışa aktarım anahtarı | Ek A kontrolleri |
|---|---|---|
| İki faktörlü doğrulamayı zorunlu kıl | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| İki faktörlü doğrulama süre tanıma (gün) | `identity.twoFactorGraceDays` | A.8.5 |
| Oturum boşta kalma zaman aşımı (dakika) | `session.idleMinutes` | A.8.5 |
| Oturum süresi (saat) | `session.absoluteHours` | A.8.5 |
| API belirteci azami süresi (gün) | `token.apiMaxDays` | A.5.17, A.8.5 |
| API belirteçlerinin süresi dolmalı | `token.apiExpiryRequired` | A.5.18 |
| Aracı yetkisi azami süresi (gün) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Bağlı yapay zekâlar orijinallerin silinmesini isteyemez | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Gözetimsiz pencere azami süresi (saat) | `console.unattendedMaxHours` | A.8.2 |
| Zorunlu güvenlik e-postaları | `notice.mandatorySecurityMails` | A.8.15 |
| Davet alan adları | `membership.inviteDomains` | A.5.16 |
| Depo boşta kilitleme azami süresi (dakika) | `config.maxIdleLockMinutes` | A.8.5 |
| Onay penceresi azami süresi (dakika) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Riskli izin | `config.dangerousAllow` | A.8.2 |
| Anahtar değişiminden sonra yeniden davet et | `config.reinviteAfterKeyChange` | A.5.18 |
| Ek doğrulama alt sınırı | `config.stepupMinimum` | A.5.17, A.8.5 |
| Yapay zekâ modları kapalı | `console.aiModesDisabled` | A.8.2 |
| SSH geçişi ufku (gün) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Deponun başka bir kuruluş tarafından devralınması | `repository.takeover` | A.5.15, A.5.18 |
| Bir uygulama kopyasının en açık başlangıç durumu | `exposure.copiesStart` | A.5.15 |
| Kritik bir açıkta her uygulamayı kendiliğinden kapat | `exposure.autoClose` | A.8.16 |
| Bir uygulamanın en açık durumu (henüz sunulmuyor) | `exposure.appState` | A.5.15 |
| Kilidi açmak için passkey iste | `config.requirePasskey` | A.8.5 |
| Ayrı onay anahtarı | `config.requireSeparateApprovalKey` | A.8.2 |
| Ekip yalıtımı | `config.teamIsolation` | A.5.15 |
| Güvenlik iletişim kişisi | `notice.securityContact` | A.5.24 |

## İlgili sayfalar

- [Uyumluluğa genel bakış](/tr/docs/legal-overview)
- [Mimari](/tr/docs/architecture)
- [Depolar](/tr/docs/repositories)
