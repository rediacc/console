---
title: MCP Sunucusu Kurulumu
description: Model Context Protocol (MCP) sunucusunu kullanarak yapay zeka ajanlarını Rediacc altyapısına bağlayın.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: tr
sourceHash: "9d36d2259deb5662"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

Model Context Protocol (MCP), bir yapay zeka ajanının kabuk komutları yazmak yerine `rdc` işlemlerini araç olarak çağırmasını sağlar. Rediacc, tek bir araç kayıt defterinden beslenen iki MCP sunucusu sunar: kullanıcının makinesinde çalışan bir yerel sunucu ve ajan başına bir grant'e hizmet eden bir uzak sunucu.

| Sunucu | Aktarım | Başlatma | Araçlar |
|---|---|---|---|
| Yerel | stdio | `rdc mcp serve`, ajan tarafından başlatılır | Her araç |
| Uzak | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | [Yalnızca yerel araçlar](/en/docs/ai-agents-mcp-tools#local-only-tools) dışındakilerin tümü |

Yerel sunucu için `rdc` kurulu ve en az bir makineyle yapılandırılmış olmalıdır. Uzak sunucu için bir yapılandırmada bir grant gerekir.

## Yerel sunucu

`rdc mcp serve`, stdio üzerinden bir MCP sunucusu başlatır. Ajan bunu alt süreç olarak başlatır ve her araç çağrısı, mevcut yapılandırma ve SSH anahtarlarıyla ilgili `rdc` komutunu çalıştırır. Çağrılar arasında hiçbir şey tutulmaz.

### Claude Code

1. Sunucuyu projenin `.mcp.json` dosyasına ekleyin:

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. Adlandırılmış bir yapılandırma kullanmak için `args` sonuna `"--config", "production"` ekleyin.
3. Claude Code'un sunucuyu yüklemesi için yeniden başlatın.

### Cursor

1. Settings, ardından MCP Servers, ardından Add Server yolunu açın.
2. Adı `rdc`, komutu `rdc mcp serve` ve aktarımı stdio olarak ayarlayın.

### Seçenekler

| Seçenek | Varsayılan | Açıklama |
|--------|---------|-------------|
| `--config <name>` | Varsayılan yapılandırma | Her komut için adlandırılmış yapılandırma |
| `--timeout <ms>` | `120000` | Milisaniye cinsinden komut zaman aşımı |

Süresini aşan bir komut bir iş tanıtıcısı döndürür. Ajan, iş bitene kadar bunu `job_wait` ve `job_logs` ile izler.

## Uzak sunucu

Her bölgede bir MCP sunucusu çalışır. Her ajan, bir yapılandırmayı, bir son kullanma zamanını ve bir kapsamı (salt okunur bayrağı, araç izin listesi, makine ve depo adı desenleri) belirten tek bir grant'in URL'sine bağlanır. claude.ai gibi etkileşimli istemciler OAuth ile oturum açar, başsız (headless) ajanlar ise bir ajan bearer token'ı gönderir. Kimlik bilgileri, token ömürleri, bölgeler ve hız limitleri [Uzak MCP sunucusu](/en/docs/ai-agents-mcp-remote) sayfasındadır.

## Araçlar

[Araç başvurusu](/en/docs/ai-agents-mcp-tools), her aracı açıklamasıyla ve yıkıcı olup olmadığıyla, ayrıca örnek konuşmalarla listeler.

Bir ajan bağlandığında sunucu kısa bir tanıtım gönderir: özgün depo ve fork nedir, bu bağlantı neler yapabilir ve bir retten sonra ne yapılır. `help` aracı tüm `rdc` komutlarında ve İngilizce belgelerde arama yapar. Tam komut satırını, varsa onu çalıştıran aracı ve belge sayfasını verir. Her bağlantıda bulunur ve hiçbir şeyi değiştirmez.

Bazı yapay zeka uygulamaları bir sunucunun tüm araçlarını aynı anda yükler. Bunlar için grant oluştururken **Temel 20 aracı doldur** seçeneğini kullanın. Araçları gerektiğinde arayan uygulamalar tam listeyle en iyi sonucu verir.

Reddedilen bir çağrı neyin eksik olduğunu söyler ve bir insanın yapabileceği bir şey varsa komutu veya sayfayı belirtir.

## Güvenlik

Grand (özgün) depolar, bir insan ajan başlamadan önce izin vermedikçe ve yalnızca organizasyon politikası buna izin verdiği yerde ajana kapalı kalır. Fork'lar için izin gerekmez.

1. Sunucuyu barındıran ajanı başlatmadan önce terminalde izni dışa aktarın:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Ajanı aynı terminalden başlatın.

Ajanın oturum ortasında ayarladığı bir değişken sayılmaz. Depo başına gizli değerler özet olarak okunabilir ama MCP üzerinden asla yazılamaz: ajan, hatanın `next.options[].run` alanındaki komutu insana iletir. Bkz. [Yapay Zeka Ajanı Güvenliği](/en/docs/ai-agents-safety) ve [Depolar](/en/docs/repositories-secrets).

Bir ajanın okuduğu metin, örneğin bir dosya veya günlük, başkasının yazdığı bir talimat içerebilir. Bir fork içinde ajan, kimseye sorulmadan bu talimata uyabilir; fork ise özgün deponun verilerinin bir kopyasını taşır. Güvenilmeyen kaynaklardan dosya okuyan bir ajan için uzak sunucuyu salt okunur bir grant ile kullanın. Sunucu her değişikliği reddeder ve ajan bir depoda kendi komutunu çalıştıramaz. Deponun kendi sağlık kontrolünü başlatabilir.

## İlgili sayfalar

- [Yapay Zeka Ajanı Güvenliği](/en/docs/ai-agents-safety)
- [Claude Code kurulumu](/en/docs/ai-agents-claude-code)
- [JSON çıktı başvurusu](/en/docs/ai-agents-json-output)
