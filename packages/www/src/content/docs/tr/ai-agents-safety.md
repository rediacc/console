---
title: Yapay Zekâ Ajanı Güvenliği ve Koruma Önlemleri
description: >-
  Rediacc'ın yapay zekâ kodlama asistanlarının gizli değerleri sızdırmasını,
  kimlik bilgilerinin üzerine yazmasını veya yetki yükseltmesini nasıl
  önlediği: her yüzey için tek karar, izin ve politika tavanı, ayrıca karma
  zincirli bir denetim günlüğü.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: tr
sourceHash: "deb45322557afc46"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

Claude Code, Cursor, Gemini CLI, Copilot CLI veya benzer bir asistan `rdc`'yi kullandığında CLI bunu algılar ve klavye başındaki bir insana göre daha katı bir kural kümesi uygular. Ajan kendini kurtarmak için ikna etmeye çalışsa bile korumalar geçerli kalır.

## Ajanlar neler yapabilir, neler yapamaz

- **İzin verilen:** gizli değerleri maskelenmiş olarak yapılandırmayı okumak (`config show`, `config field get`) ve yalnızca herkese açık alanlar değiştiğinde ya da doğru `--current` ile birlikte verildiğinde `config field set`.
- **Reddedilen, insan için bir alternatifle:** her `--reveal` (bunun yerine `--digest` kullanın) ve depo vermeden `term connect <machine>` (bir deponun fork'unu alın ve fork'a bağlanın).
- **Reddedilen, geçersiz kılma yok:** her biçimiyle `config edit`, `config field rotate`, bir yapılandırmanın yedeğini geri yüklemek ve `vault disable`. Yapılandırmadaki politikayı, hesap sunucusunu, yapılandırma deposuna bağlantıyı, bir yapay zekâ sağlayıcısının adresini, bir bulut sağlayıcı modülünün kaynağını veya rdc'nin makinelere kurduğu programın yolunu değiştirmek de böyledir. Bunları insan bir terminalde yapar.
- **İzin olmadan reddedilen:** grand (üretim) bir depoyu değiştirmek, bir makinede kimin oturum açabileceğini değiştirmek (`config access`, `machine access`) ve küme veya veri deposu yaşam döngüsü işlemleri.

Her ret [denetim günlüğüne](/tr/docs/ai-agents-safety-audit) yazılır. Yapılandırmanın tamamını düzenlemenin ajan için bir yolu yoktur; çünkü yapılandırma her deponun disk anahtarını taşır.

## Ajanlar nasıl algılanır

CLI, `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` veya `COPILOT_CLI` değişkenlerinden biri `1` ise ya da `CURSOR_TRACE_ID` ayarlıysa bir süreci ajan sayar; bunlara kendi ortamında ve Linux'ta herhangi bir üst sürecin ortamında bakar. Böylece kendi değişkenlerini temizleyen bir ajan da algılanır. Algılama kapatılamaz ve uzak MCP çağrıları her zaman ajan çağrısı sayılır.

## Tek karar: izin ve politika tavanı

CLI, her iki MCP sunucusu, `rdc --proxy` ve web konsolu tek bir kararı paylaşır; bu yüzden aynı şeyleri reddeder ve aynı şeylere izin verir. Bir ajan yalnızca iki koşulun da sağlandığı yerde eylemde bulunur.

1. **Politika tavanı.** Ekip politikasıyla daraltılmış kuruluş politikası, bir çağıranın hangi komutları, makineleri ve depoları kullanabileceğine ve grand depo değişikliklerine ile küme işlemlerine hiç izin verilip verilmediğine karar verir. Politika kaydı yoksa sahipler ve yöneticiler eylemde bulunabilir, üyeler bulunamaz. Komut servisi üzerinden, özgün bir uygulamada yapılacak değişiklik bu durumda o tek adım için bir insanın passkey'ini gerektirir. Bağlı hiçbir yapay zekâ böyle bir değişiklik yapmaz, insan olmadan çalışan hiçbir görev de yapmaz. Saklanan bir yapılandırmanın kuruluş politikasını yalnızca sahipler ve yöneticiler yazar; bir ekip yöneticisi de o ekibin politikasını yazabilir ve yerel bir yapılandırma dosyası kendi politikasını taşıyabilir; `rdc` bu politikayı yalnızca bir insanın değiştirmesine izin verir ([Güvenlik modeli](/tr/docs/security-model#policy)).
2. **İnsanın izni.** Tavanın içinde bir insan, ajanın değiştirebileceği grand depoyu veya kümeyi adlandırır.
   - **Yerel ajanlar:** terminalde `REDIACC_ALLOW_GRAND_REPO` (depo adları veya `*`) ya da `REDIACC_ALLOW_CLUSTER_OPS` (küme adları veya `*`) değişkenini dışa aktarın, ardından ajanı başlatın. Ajanın oturum ortasında ayarladığı bir değişken sayılmaz.
   - **Uzak ajanlar:** izinler grant'in parçasıdır ([Uzak MCP sunucusu](/tr/docs/ai-agents-mcp-remote)).

Bir izin hiçbir zaman tavanı genişletmez. Fork'lar için izin gerekmez ve CLI'ın tanımlayamadığı bir depo grand sayılır.

Denetim Windows'ta Linux ve macOS'a göre daha zayıftır. CLI bir izni doğrulayamazsa reddeder ve doğrulamanın kullanılamadığını söyler; `rdc`'yi yeniden kurmak bunu giderir.

Grand bir depoda `repo delete` gibi yıkıcı bir değişiklik yine de önce sorar: bir MCP istemcisi bir istem gösterir, CLI'da ise insan komutu `--confirm-grand <repo>` ile yeniden çalıştırır.

Her ret, `POLICY_DENIED`, `GRAND_REPO_DENIED` veya `AGENT_OPT_IN_MISSING` gibi kararlı bir hata kodu taşır; böylece bir betik koda göre dallanır ([JSON çıktısı](/tr/docs/ai-agents-json-output)).

## Davranışsal modelin sınırları

Korumalar davranışsaldır, kriptografik değildir. Yapılandırma dosyasıyla aynı kullanıcı olarak çalışan bir ajan, dosyayı yerel politikasıyla birlikte doğrudan okuyabilir ve değiştirebilir. Kriptografik uygulama için, sunucunun `--current` ön koşulu eşleşmeyen bir yazmayı reddettiği [şifreli yapılandırma deposunu](/tr/docs/config-storage) kullanın.

## Rediacc'ın yalıtmadıkları

Korumalar Rediacc'ın kendi kaynaklarını korur; kimlik bilgileri bir deponun içinde duran üçüncü taraf servisleri korumaz. Fork, `.env` dosyaları dahil üst deponun diskini kopyalar. Bkz. [Gizli değerler, maskeleme ve fork'lar](/tr/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## İlgili sayfalar

- [Gizli değerler ve maskeleme](/tr/docs/ai-agents-safety-secrets)
- [Denetim günlüğü](/tr/docs/ai-agents-safety-audit)
- [MCP sunucusu kurulumu](/tr/docs/ai-agents-mcp)
- [Güvenlik modeli](/tr/docs/security-model)
