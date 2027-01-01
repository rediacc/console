---
title: "Güvenlik Modeli: Ajanlar ve Politika"
description: "Bir ajan grant'inin ve bir uzak MCP URL'sinin nelere ulaşabileceği, ne kadar sürdüğü ve kuruluş ile ekip politikasının onları nasıl sınırladığı."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: tr
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Güvenlik modeli: ajanlar ve politika

Bir yapay zekâ ajanı Rediacc'a bir uzak MCP URL'si üzerinden bağlanır. Bu sayfa o URL'nin nelere ulaşabileceğini ve hangi politikanın onu sınırladığını belirtir. Daha geniş model [Güvenlik modeli](/tr/docs/security-model) sayfasındadır.

## Ajanlar ve uzak MCP

![Uzak MCP akışı](/img/security-remote-mcp-flow.svg)

Bir ajan grant'i, uzak bir MCP URL'sinin arkasındaki anahtar sahibidir. Bir yapılandırmayı veya yalnızca grant'in belirttiği makineleri ve depoları açar. Makine belirtip hiç depo belirtmeyen bir grant, o makinelerde bulunan depolara erişir. Kuruluş anahtarını asla taşımaz. Bir ajan en fazla kişisinin okuduğunu okur. Barındırılan komut hizmeti, açılan bölümleri grant sona erene kadar çağrılar arasında çalışma belleğinde tutabilir ([ayrıntılar](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Ömür.** Bir URL varsayılan olarak 7 gün, en fazla 30 gün yaşar, ardından sona erer veya iptal edilir. Süresi dolmuş bir grant'i tutan istemci yeniden yetkilendirmeye yönlendirilir.
- **Kapsam.** Bir grant, bir bölgedeki (eu, us veya asia) tek bir yapılandırmaya ulaşır. Başka bir bölgeye sunulan URL, doğru bölge adlandırılarak reddedilir ve asla iletilmez. Şirket içi kurulumlar tek bir bölgedir.
- **Onay.** Bir ajan yalnızca bir insan izni ve politika tavanının ikisinin de izin verdiği yerde eylemde bulunur. Bazı adımlar bir kişinin onayını bekler, diğer adımlar ise soru sorulmadan çalışabilir.
- **Limitler.** Bir ajan politikayı düzenleyemez, gizli değerleri okuyamaz veya kendi grant'ini genişletemez.
- **Etki alanı.** URL tek başına hiçbir şey açmaz. Sızdırılan bir kimlik bilgisi, grant sona erene veya iptal edilene kadar tek yapılandırmasında o kullanıcı olarak eylemde bulunur. Grant'i hesap portalından iptal edin.

Araç çıktısı, kullanıcının bağladığı ve Rediacc'ın seçmediği model sağlayıcısına ulaşır. Bkz. [Yapay zekâ ajanı güvenliği](/tr/docs/ai-agents-safety).

### Şirket içi

Şirket içi kurulumlarda yolda barındırılan bir bileşen yoktur. Ana makine erişimi barındırılan hizmet sınırının yerini alır ve araç çağrıları müşterinin kendi komut servisinde çalışır.

## Politika

![İlke üst sınırı](/img/security-policy-ceiling.svg)

Bir ajan yalnızca insan izninin ve kesişen kuruluş ile ekip politikasının ikisinin de izin verdiği yerde eylemde bulunur.

Politika ayrı, mühürlü bir kayıttır. Sunucu onu okuyamaz ve yeniden oynatılan veya değiştirilen bir kayıt bütünlük denetiminde başarısız olur.

- **Kim yazar.** Kuruluş politikasını yalnızca bir kuruluş sahibi veya yöneticisi yazar. Bir ekibin politikasını bir ekip yöneticisi, sahip veya yönetici yazar.
- **Nasıl.** Bir yazma 2FA, yükseltilmiş bir oturum ve bir onay gerektirir.
- **Kim okur.** Her üye ve onlara hizmet veren her komut servisi.
- **Kilitler.** Kuruluşun kilitlediği bir ayar, bir ekip politikasında yok sayılır.
- **Politika yok.** Politika kaydı olmayan bir yapılandırma role göre bir varsayılan kullanır: sahipler ve yöneticiler eylemde bulunabilir, üyeler bulunamaz. Komut servisi üzerinden, bir sahip veya yönetici bile özgün bir uygulamayı yalnızca o tek adım için verilen bir passkey ile değiştirir. Passkey web konsolunda, asistanın kartında da istenir ve `rdc --proxy` onay sayfasının bağlantısını yazdırır. Bağlı bir yapay zekâ hiçbir özgün uygulamayı değiştirmez.

## İlgili sayfalar

- [Güvenlik modeli](/tr/docs/security-model)
- [Yapay zekâ ajanı güvenliği](/tr/docs/ai-agents-safety)
- [Güvenlik modeli: konsol ve tarayıcı](/tr/docs/security-model-console)
