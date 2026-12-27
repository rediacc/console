---
title: Uzak MCP Sunucusu
description: "claude.ai'yi bilgisayara hiçbir şey kurmadan bağlayın: uzak MCP sunucusu, oturum açma, bir grant'in neye izin verdiği, token ömürleri, bölgeler ve limitler."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: tr
sourceHash: "a0e812b1aae9361e"
sourceCommit: "d2510e0b6aab3f8b49ef08772128af1f6e3a03f9"
---

claude.ai'yi veya benzer bir yapay zeka uygulamasını bağlamak için portalda bir grant oluşturun, URL'sini uygulamaya verin ve oturum açın. Bilgisayara hiçbir şey kurmanız gerekmez. Uzak MCP sunucusu, bir ajanın makinesine `rdc` kurmadan bir yapılandırmaya ulaşmasını sağlar. Her ajan bir grant'in URL'sine bağlanır: `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Grant bir yapılandırmayı, bir son kullanma zamanını ve bir kapsamı belirtir: salt okunur bayrağı, araç izin listesi ile makine ve depo adı desenleri. Araç çağrıları kuruluşun yürütücüsünde çalışır. Rediacc'ın barındırdığı yürütücü, grant'in makinelerini ve depolarını gizli değerleriyle birlikte, ayrıca yapılandırmanın SSH anahtarını ve ayarlarını çalışma belleğinde açar. Grant sona erene kadar bunları çağrılar arasında açık tutabilir ([ayrıntılar](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Bir ajanı bağlama

1. Hesap portalında yapılandırma için bir grant oluşturun ve URL'sini kopyalayın.
2. URL'yi MCP istemcisine ekleyin.
3. İstemci istediğinde oturum açın (OAuth) veya grant'in ajan bearer token'ını gönderin.

Her iki kimlik bilgisi biçimi de grant'i tanımlar. URL'deki grant kimliği onu yalnızca adlandırır.

| Biçim | Kullanım | Gönderilme şekli |
|---|---|---|
| OAuth erişim token'ı | claude.ai gibi etkileşimli istemciler | `Authorization: Bearer <token>` |
| Ajan bearer `rmcp_<grantId>.<secret>` | Başsız (headless) ajanlar | `Authorization: Bearer` veya `x-api-key` |

Sorgu dizesindeki bir kimlik bilgisi 400 ile reddedilir. Eksik, süresi dolmuş veya başka bir grant için verilmiş bir OAuth token'ı, grant'in korunan kaynak belgesine işaret eden bir `WWW-Authenticate` başlığıyla 401 alır; böylece istemci yenileme yapar veya yeniden oturum açar. Bilinmeyen bir grant, yanlış bir gizli değer ve başka bir grant'in bearer'ı hep tek bir çıplak 401 alır.

## OAuth

Sunucu, PKCE'li (yalnızca S256) bir OAuth 2.1 yetkilendirme sunucusudur. İstemciler bir Client ID Metadata Document veya dinamik istemci kaydı ile kaydolur. Keşif `/.well-known/oauth-authorization-server` adresinden ve grant başına `/.well-known/oauth-protected-resource/g/<grantId>` adresinden başlar.

İstemci `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>` gönderir. Yetkilendirme yalnızca kaynağın adlandırdığı grant için tamamlanır ve bir token yalnızca o grant'in URL'sinde çalışır.

| Token | Ömür |
|---|---|
| Erişim token'ı | 1 saat ile grant'te kalan sürenin kısası |
| Yenileme token'ı | 30 gün ile grant'te kalan sürenin kısası |

Bir token hiçbir zaman grant'inden uzun yaşamaz. Yenileme token'ları döndürülür ve birini iki kez sunmak grant'in OAuth oturumunu iptal eder.

## Kapsam

Bir grant, yalnızca adını verdiği tek yapılandırmaya hizmet eder. Başka bir yapılandırmayı adlandıran araç çağrısı, hiçbir şey çalışmadan önce `REDIACC_GRANT_SCOPE` ile reddedilir. Birden fazla yapılandırması olan bir kullanıcı, yapılandırma başına bir grant yetkilendirir. İzin listesinin dışındaki bir araç veya salt okunur bir grant altındaki yazma aracı araç listesinde görünmez ve çağrıldığında reddedilir.

Orijinallerde çalışabilen bir agent yine de her değişiklik için onaya ihtiyaç duyar. İzni oluşturan kişiye bir bağlantı ve bir kod gösterir; kişi tam olarak o komutu geçiş anahtarıyla onaylar. Kopyalardaki değişiklikler onay gerektirmez.

Bir orijinali silmek daha fazlasını gerektirir. Bir kişi izni oluştururken, agent'ın bunu kendisinden isteyebileceğini işaretleyebilir. Her seferinde ayrı bir sayfa görür, geçiş anahtarıyla onaylar ve uygulamanın adını yazar. Silindiğinde uygulama hemen durur ve makine diskini en az yedi gün saklar. O zamana kadar `rdc repo undelete` onu geri getirir ve `rdc repo up` başlatır; portalda makinesinin sayfası onu "Silinenler" altında listeler. Sonrasında bu yalnızca, varsa, bir yedekle mümkündür. Bu işaret olmadan bir izin hiçbir zaman orijinal silmez ve bir kuruluş bunu tüm üyeleri için yasaklayabilir. Kendi barındırılan bir sunucuda bu işaret yoktur ve hiçbir bağlı agent orijinal silmez.

## Bölgeler

Bir grant kimliği bölgesiyle başlar; örneğin `eu_`. Grant'in başka bir bölgenin sunucusunda istenmesine 421 ve doğru URL ile yanıt verilir:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Süresi dolmuş grant'ler ve limitler

Süresi dolan, iptal edilen veya yapılandırma anahtarı döndürülürken anahtarını kaybeden bir grant, `initialize` ve araç listesine yine de yanıt verir. Her araç çağrısı ise kullanıcının yeniden yetkilendirmek için açacağı bir `reauthUrl` ile `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` veya `REDIACC_KEY_ROTATED` döndürür.

Her grant dakikada 60 çağrıya ve aynı anda 5 uçuştaki çağrıya izin verir. Bu limitlerden birini aşan çağrı, `retryAfterSeconds` ile `REDIACC_RATE_LIMITED` döndürür.

## İlgili sayfalar

- [MCP sunucusu kurulumu](/tr/docs/ai-agents-mcp)
- [Araç başvurusu](/tr/docs/ai-agents-mcp-tools)
- [Yapay Zekâ Ajanı Güvenliği](/tr/docs/ai-agents-safety)
