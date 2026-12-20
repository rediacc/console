---
title: "SOC 2 Uyumluluğu"
description: "Rediacc'ın denetim günlüğünün, değişiklik iş akışının ve erişim denetimlerinin SOC 2 Güven Hizmeti Ölçütleri kanıtını nasıl desteklediği."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: tr
sourceHash: "4bcfe05f407bf004"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

SOC 2, AICPA'nın bir güvence çerçevesidir. Bir denetçi, bir organizasyonun kontrollerinin beş Güven Hizmeti Ölçütüne göre çalışıp çalışmadığını sınar: güvenlik, erişilebilirlik, işleme bütünlüğü, gizlilik ve mahremiyet. Referans: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc, kendi sunucunuzda barındırılan araçlar için bir SOC 2 raporuna sahip değildir ve bir organizasyonu uyumlu hâle getiremez. Bir denetçinin örnekleyebileceği teknik kontroller ve kanıt sağlar.

## Ölçüt Eşlemesi

| Ölçüt | Rediacc yeteneği |
|----------|--------------------|
| Güvenlik (CC6) | Depo başına durağan şifreleme, makinelere SSH anahtarıyla erişim, depo başına bir Docker daemon'u ve ağ. Kimlik bilgileri operatörün yerel yapılandırmasında kalır. |
| Erişilebilirlik (A1) | `rdc repo push` ve `rdc repo pull` ile şifreli yedekler, geri alma için fork'lar. Bkz. [Yedekleme Hedefleri](/tr/docs/backup-destinations). |
| İşleme bütünlüğü (PI1) | Rediaccfile `up` ve `down` kancaları dağıtımları tekrarlanabilir kılar. `rdc repo admin validate` depo bütünlüğünü denetler. |
| Gizlilik (C1) | Depo başına şifreleme ve yalıtım. Yapılandırma deposu istemcide şifrelenir ve sunucu yalnızca şifreli veri tutar. |
| Mahremiyet (P1-P8) | Depo verileri müşterinin makinelerinde kalır. Şifreleme kimlik bilgileri müşteride kalır. |

## Denetim İzi

Denetim günlüğü şunları kaydeder:

- **Kimlik doğrulama.** Oturum açma, oturum kapatma, parola değişiklikleri, iki aşamalı doğrulama değişiklikleri ve oturum iptali.
- **Yetkilendirme.** API token oluşturma ve iptali, rol değişiklikleri ve ekip üyeliği.
- **Yapılandırma.** Yapılandırma deposu push ve pull, üye yönetimi ve erişim hataları.
- **Lisanslama.** Lisans düzenleme ve abonelik değişiklikleri.
- **Makine işlemleri.** Depo oluşturma, başlatma, durdurma ve silme, fork, yedek push ve pull, dosya eşitleme ve terminal oturumları.

Organizasyon yöneticileri portal etkinlik sayfasında türe ve tarihe göre filtreler ve kendi araçları için JSON dışa aktarır. Bkz. [Hesap Güvenliği](/tr/docs/account-security).

## Değişiklik Yönetimi

Fork, üretim durumundan başlayan, incelenebilir bir değişiklik yolu sağlar.

1. Üretim deposunu `rdc repo fork` ile fork'layın.
2. Değişikliği fork üzerinde uygulayın ve test edin.
3. Fork'u `rdc repo promote` ile yükseltin.

Makine işlemleri denetim günlüğüne zaman damgası ve işlemi yapan kimlikle kaydedilir. Onay ve inceleme adımları organizasyonun kendi sürecidir; çünkü günlük neyin yapıldığını gösterir, onaylanıp onaylanmadığını göstermez.

## Erişim Denetimi

- **Makineler.** SSH anahtarıyla kimlik doğrulama.
- **API token'ları.** Kapsamlı izinler ve isteğe bağlı IP bağlama. Bir üye ekipten ayrıldığında token'lar iptal edilir.
- **Depolar.** Bir depoya erişim, aynı makinedeki başka bir depoya erişim vermez.
- **Yapılandırma deposu.** Dönen token'lar ve anında üye iptali. Bkz. [Yapılandırma Depolama](/tr/docs/config-storage).

## İlgili sayfalar

- [Uyumluluğa genel bakış](/tr/docs/legal-overview)
- [Güvenlik Modeli](/tr/docs/security-model)
- [Depolar](/tr/docs/repositories)
