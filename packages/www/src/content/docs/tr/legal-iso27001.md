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
sourceHash: "b908cd695dff320c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

ISO/IEC 27001:2022, bilgi güvenliği yönetim sistemleri (ISMS) için uluslararası standarttır. Referans: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc, bir ISMS'deki teknik kontrollerin yalnızca bir bileşenidir. Her kontrolü kapsamaz ve bir organizasyonu sertifikalandırmaz. Tablo, desteklediği kontrolleri eşleştirir.

## Ek A Eşlemesi

2022 sürümü Ek A'yı organizasyonel, insan, fiziksel ve teknolojik kontroller olarak gruplar. Aşağıdaki etiketler kontrol konusunu adlandırır.

| Kontrol konusu | Rediacc yeteneği |
|---------------|--------------------|
| Varlık envanteri | Her deponun benzersiz bir GUID'i vardır. `rdc machine status <machine> --repositories` bir makinedeki depoları listeler. |
| Kriptografi | Her depo durağan halde kendi anahtarıyla şifrelenir. Uzak işlemler SSH üzerinden çalışır. Yapılandırma deposu istemcide şifrelenir. |
| Erişim denetimi | SSH anahtarları, IP bağlamalı ve ekip kapsamlı API token'ları, isteğe bağlı iki aşamalı doğrulama. |
| Yedekleme | Şifreli hedeflere `rdc repo push` ve `rdc repo pull`. `rdc repo admin validate` bütünlüğü denetler. Bkz. [Yedekleme Hedefleri](/en/docs/backup-destinations). |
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

Denetim günlüğü neyin yapıldığını gösterir, değişikliğin onaylanıp onaylanmadığını göstermez. Onay, organizasyonun kendi sürecinde kalır.

## İzleme

- Denetim günlüğü dışa aktarımı, dönemsel güvenlik incelemelerini destekler.
- `rdc machine status <machine> --system` makine sağlığını gösterir.
- `rdc repo admin validate`, beklenmedik bir kapanıştan veya bir yedekten sonra depo bütünlüğünü doğrular.

## İlgili sayfalar

- [Uyumluluğa genel bakış](/en/docs/legal-overview)
- [Mimari](/en/docs/architecture)
- [Depolar](/en/docs/repositories)
