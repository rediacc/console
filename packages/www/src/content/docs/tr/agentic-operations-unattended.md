---
title: Gözetimsiz Pencere ve Makine Anahtarı
description: Rediacc ajanının kimse başında değilken sabit bir pencerede ya da kalıcı bir makine anahtarıyla çalışmaya devam etmesini sağlayın; her birinin riskleri.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: tr
sourceHash: "a72ea4f03ce4025c"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Varsayılan olarak kimse başında değilken bir ekibin makinelerinde hiçbir şey olmaz. Bir ekip yöneticisi ajanın sabit bir pencere boyunca gözetimsiz çalışmasına izin verebilir; bir organizasyon sahibi ise bunun yerine kalıcı bir makine anahtarını seçebilir. Her ikisi de yalnızca auto-safe düzeltmeler için geçerlidir ([Ajan Operasyonları](/en/docs/agentic-operations#findings)).

## Pencere açma

1. Kilidi açarken bir ekip yöneticisi **Let the agent work while no one is here** kutusunu işaretler.
2. Önce tehlike onay kutusunu işaretleyin. Kutu işaretsiz başlar ve onay; metin sürümü, zaman, kullanıcı ve organizasyonla birlikte kaydedilir. Yeni bir metin sürümü, bir sonraki kullanımdan önce yeniden onay ister.
3. 8, 12 veya 24 saat seçin.

Pencere boyunca:

- Yürütücü, pencere bitene kadar yapılandırma anahtarını yalnızca bellekte tutar, asla diske yazmaz.
- Kontrolleri ekibin aralığında çalıştırır ve yalnızca auto-safe düzeltmeleri uygular.
- Diğer tüm düzeltmeler, tüm danışma niteliğindeki stratejiler ve veri kaybına yol açabilecek her seçim, otomatik sohbette bir soru kartı olarak bekler; ekip yöneticilerine bir bildirim ve bir uyarı gider.
- Yürütücü her 2 dakikada bir rapor verir. 10 dakika sessiz kalan pencere durdu olarak işaretlenir, bir agent-stopped bulgusu açılır ve pencereyi açan yönetici ile ekip yöneticileri uyarılır.

## Pencerenin sonu

Yürütücü yeni iş başlatmaz ve pencereyi açan yöneticiden iki yanıttan birini seçmesini ister. Continue, çalışan görevin en fazla 2 saat içinde bitmesine izin verir, ardından konteyneri kaldırır. Remove now konteyneri hemen kaldırır. Hangisi seçilirse seçilsin anahtar silinir ve ajanın sohbet geçmişi korunur.

## Riskler

Kimse izlemezken ajan bir servisi durdurabilir, bir düzeltmenin dokunduğu verileri silebilir ya da yanlış bir değişiklik uygulayabilir. Rediacc yapay zeka kullanır ve yapay zeka hata yapabilir. Ajanın bir pencerede yaptığı her şey için Rediacc Şartları geçerlidir.

Veri kaybı adımları hiçbir zaman bir pencere, ödenek veya izin kapsamında değildir. Her biri çalıştığı anda kendi sorusunu sorar. Yürürlükteki onay metni Rediacc tarafından incelenmiş olarak işaretlenene kadar bu mod her kurulumda kapalı kalır ve seçenek o zamana dek bu gerekçeyle devre dışıdır.

## Kalıcı makine anahtarı

Bir organizasyon sahibi, pencere olmadan gözetimsiz kontroller için organizasyon anahtarının bir kopyasının kilidini açan, makinede tutulan bir anahtarı seçebilir. Aynı auto-safe sınırı ve aynı inceleme kapısı geçerlidir.

Tehlike metni daha katıdır: iptal edilene kadar makinedeki anahtar, organizasyonun tüm yapılandırmalarını okuyabilir. Onay ayrıca kaydedilir ve anahtar bir **Revoke** düğmesiyle listelenir. Çalınan bir anahtar bir ihlaldir ve sahibe ihlal bildirimi yoluyla haber verilir. Yalnızca fiziksel ve idari olarak güvenilen bir makinede etkinleştirin.

## İlgili sayfalar

- [Ajan Operasyonları](/en/docs/agentic-operations)
- [Güvenlik Duyuruları](/en/docs/security-advisories)
- [Güvenlik modeli](/en/docs/security-model)
