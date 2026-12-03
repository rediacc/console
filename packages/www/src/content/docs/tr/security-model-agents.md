---
title: "Güvenlik Modeli: Ajanlar ve Politika"
description: "Bir ajan grant'inin ve bir uzak MCP URL'sinin nelere ulaşabileceği, ne kadar sürdüğü ve organizasyon ile ekip politikasının onları nasıl sınırladığı."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: tr
sourceHash: "e75f616249e22a30"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Güvenlik modeli: ajanlar ve politika

Bir yapay zeka ajanı Rediacc'a bir uzak MCP URL'si üzerinden bağlanır. Bu sayfa o URL'nin nelere ulaşabileceğini ve hangi politikanın onu sınırladığını belirtir. Daha geniş model [Güvenlik modeli](/en/docs/security-model) sayfasındadır.

## Ajanlar ve uzak MCP

![Remote MCP flow](/img/security-remote-mcp-flow.svg)

Bir ajan grant'i, uzak bir MCP URL'sinin arkasındaki anahtar sahibidir. Bir yapılandırmanın anahtarını ve politika anahtarlarını taşır, organizasyon anahtarını asla; böylece bir ajan, kişisinin okuduğunu tam olarak okur.

- **Ömür.** Bir URL varsayılan olarak 7 gün, en fazla 30 gün yaşar, ardından sona erer veya iptal edilir. Süresi dolmuş bir grant'i tutan istemci yeniden yetkilendirmeye yönlendirilir.
- **Kapsam.** Bir grant, bir bölgedeki (eu, us veya asia) tek bir yapılandırmaya ulaşır. Başka bir bölgeye sunulan URL, doğru bölge adlandırılarak reddedilir ve asla iletilmez. Şirket içi kurulumlar tek bir bölgedir.
- **Onay.** Bir ajan yalnızca bir insan izni ve politika tavanının ikisinin de izin verdiği yerde eylemde bulunur. Önerdiği her tehlikeli komut bir kişinin onayını bekler.
- **Limitler.** Bir ajan politikayı düzenleyemez, gizli değerleri okuyamaz veya kendi grant'ini genişletemez.
- **Etki alanı.** Sızdırılan bir URL, sona erene veya iptal edilene kadar tek yapılandırmasında o kullanıcı olarak eylemde bulunur. Onu hesap portalından iptal edin.

Araç çıktısı, kullanıcının bağladığı ve Rediacc'ın seçmediği model sağlayıcısına ulaşır. Bkz. [Yapay zeka ajanı güvenliği](/en/docs/ai-agents-safety).

### Şirket içi

Şirket içi kurulumlarda yolda barındırılan bir bileşen yoktur. Ana makine erişimi barındırılan hizmet sınırının yerini alır ve araç çağrıları müşterinin kendi komut servisinde çalışır.

## Politika

![Policy ceiling](/img/security-policy-ceiling.svg)

Bir ajan yalnızca insan izninin ve kesişen organizasyon ile ekip politikasının ikisinin de izin verdiği yerde eylemde bulunur.

Politika ayrı, mühürlü bir kayıttır. Sunucu onu okuyamaz ve yeniden oynatılan veya değiştirilen bir kayıt bütünlük denetiminde başarısız olur.

- **Kim yazar.** Organizasyon politikasını yalnızca bir organizasyon sahibi veya yöneticisi yazar. Bir ekibin politikasını bir ekip yöneticisi, sahip veya yönetici yazar.
- **Nasıl.** Bir yazma 2FA, yükseltilmiş bir oturum ve bir onay gerektirir.
- **Kim okur.** Her üye ve onlara hizmet veren her komut servisi.
- **Kilitler.** Organizasyonun kilitlediği bir ayar, bir ekip politikasında yok sayılır.
- **Politika yok.** Politika kaydı olmayan bir yapılandırma role göre bir varsayılan kullanır: sahipler ve yöneticiler eylemde bulunabilir, üyeler bulunamaz.

## İlgili sayfalar

- [Güvenlik modeli](/en/docs/security-model)
- [Yapay zeka ajanı güvenliği](/en/docs/ai-agents-safety)
- [Güvenlik modeli: konsol ve tarayıcı](/en/docs/security-model-console)
