---
title: Gözetimsiz Pencere ve Makine Anahtarı
description: "Kimse başında değilken ajan gece boyunca çalışmaya devam etsin: 8, 12 veya 24 saatlik bir pencere ya da bir makine anahtarı ve her birinin riskleri."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: tr
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Varsayılan olarak kimse başında değilken bir ekibin makinelerinde hiçbir şey olmaz. Bir ekip yöneticisi ajanın sabit bir pencere boyunca gözetimsiz çalışmasına izin verebilir; bir kuruluş sahibi ise bunun yerine en fazla 30 gün çalışan bir makine anahtarını seçebilir. Her ikisi de yalnızca auto-safe düzeltmeler için geçerlidir ([Ajan Operasyonları](/tr/docs/agentic-operations#findings)).

## Pencere açma

1. Kilidi açarken bir ekip yöneticisi **Kimse yokken ajan çalışsın** kutusunu işaretler.
2. 8, 12 veya 24 saat seçin.
3. Aşağıdaki uyarıyı okuyun ve onay kutusunu işaretleyin. Kutu işaretsiz başlar ve pencere ancak işaretlendikten sonra açılır. Onay; metin sürümü, zaman, kullanıcı ve kuruluşla birlikte kaydedilir. Yeni bir metin sürümü, bir sonraki kullanımdan önce yeniden onay ister.

Pencere boyunca:

- Yürütücü, onaylanan makineleri ve depoları, yapılandırmanın SSH anahtarını ve ayarlarını çalışma belleğinde açar ([ayrıntılar](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Onay, süresi dolana kadar hesap sunucusunda mühürlü olarak durur.
- Kontrolleri ekibin aralığında çalıştırır ve yalnızca auto-safe düzeltmeleri uygular.
- Diğer tüm düzeltmeler ve veri kaybına yol açabilecek her seçim, otomatik sohbette bir soru kartı olarak bekler; ekip yöneticilerine bir bildirim ve bir uyarı gider.
- Yürütücü her 2 dakikada bir rapor verir. 10 dakika sessiz kalan pencere durdu olarak işaretlenir, bir agent-stopped bulgusu açılır ve pencereyi açan yönetici ile ekip yöneticileri uyarılır.

## Pencerenin sonu

Yürütücü yeni iş başlatmaz ve pencereyi açan yöneticiden iki yanıttan birini seçmesini ister. **Geçerli görev bitene kadar devam et (en fazla 2 saat)**, çalışan görevin tamamlanana kadar, en geç onayın süresi dolana kadar sürmesine izin verir, ardından konteyneri kaldırır. **Konteyneri şimdi kaldır** konteyneri hemen kaldırır. İş sona erdiğinde yürütücü, yapılandırmanın açılan bölümlerini artık tutmaz. Ajanın sohbet geçmişi korunur.

## Riskler

Kimse izlemezken ajan bir servisi durdurabilir, bir düzeltmenin dokunduğu verileri silebilir ya da yanlış bir değişiklik uygulayabilir. Rediacc yapay zekâ kullanır ve yapay zekâ hata yapabilir. Ajanın bir pencerede yaptığı her şey için Rediacc Şartları geçerlidir.

Veri kaybı adımları hiçbir zaman bir pencere, ödenek veya izin kapsamında değildir. Her biri çalıştığı anda kendi sorusunu sorar. Yürürlükteki onay metni Rediacc tarafından incelenmiş olarak işaretlenene kadar bu mod her kurulumda kapalı kalır ve seçenek o zamana dek bu gerekçeyle devre dışıdır.

## Makine anahtarı

Bir kuruluş sahibi, pencere olmadan gözetimsiz kontroller için bir makinenin tuttuğu bir anahtarı seçebilir. Bu anahtar, onaylanan makineleri ve depoları, yapılandırmanın SSH anahtarını ve ayarlarını açar ve kuruluş anahtarını tutmaz. Aynı auto-safe sınırı ve aynı inceleme kapısı geçerlidir.

Tehlike metni daha katıdır: iptal edilene veya süresi dolana (en fazla 30 gün sonra) kadar makinedeki anahtar, onaylanan makineleri ve depoları gizli değerleriyle birlikte açabilir. Kabul ayrıca kaydedilir ve anahtar bir **İptal et** düğmesiyle listelenir. Çalınan bir anahtar bir ihlaldir ve sahibe ihlal bildirimi yoluyla haber verilir. Yalnızca fiziksel ve idari olarak güvenilen bir makinede etkinleştirin.

## İlgili sayfalar

- [Ajan Operasyonları](/tr/docs/agentic-operations)
- [Güvenlik Duyuruları](/tr/docs/security-advisories)
- [Güvenlik modeli](/tr/docs/security-model)
