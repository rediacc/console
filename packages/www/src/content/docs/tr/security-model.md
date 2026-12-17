---
title: Güvenlik Modeli
description: Yapılandırma depolamada kimin neyi görebildiği, anahtarların nasıl kapsamlandığı, tehlikeli komutların nasıl onaylandığı ve nelerin kurtarılabilir olduğu.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: tr
sourceHash: "638ac64c9e89f4d0"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Güvenlik modeli

Bu sayfa yapılandırma depolamanın neyi koruduğunu, hangi anahtarın neyi açtığını, tehlikeli komutların nasıl onaylandığını ve nelerin kurtarılabilir olduğunu belirtir. Kurulum için bkz. [Yapılandırma Depolama](/en/docs/config-storage); oturumlar ve token'lar için bkz. [Hesap Güvenliği ve API](/en/docs/account-security).

## Kural

Tek bir organizasyon anahtarı her ekibin yapılandırmalarını şifreler. Sunucu yalnızca şifreli veri saklar. Organizasyon anahtarını, bir üyenin kilit açma gizli değerini veya bir üyenin özel anahtarını asla tutmaz; bu yüzden bir yapılandırmanın şifresini çözemez.

## Kimin neyi görebildiği

![Anahtar hiyerarşisi](/img/security-key-hierarchy.svg)

![Yapılandırma içeriğini kimler görebilir](/img/security-who-can-see.svg)

| Saldırganın elinde olan | Yapılandırma içeriğini görür | Neden |
|---|---|---|
| Yalnızca bir veritabanı kopyası | Hayır | Yapılandırma verisi veritabanında saklanmaz |
| Veritabanı ve nesne depolaması | Hayır | Sunucunun kendi katmanları, bir üyenin kilit açma anahtarı olmadan yeterli değildir |
| Tam bir sunucu ele geçirilmesi | Hayır | Sunucuda organizasyon anahtarı, kilit açma gizli değeri veya özel anahtar yoktur |
| Kaldırılan bir üyenin cihazı | Zaten çekilmiş olanı | Bir sonraki anahtar değişikliği onlara hiçbir şey vermez |
| Sızdırılmış bir ajan URL'si | Bir yapılandırmayı, o kullanıcı olarak | Bkz. [Güvenlik modeli: ajanlar ve politika](/en/docs/security-model-agents) |

Sunucu yine de üst veriyi (yapılandırma kimlikleri, ekipler, sürümler, zaman damgaları, boyutlar) görür ve istekleri reddedebilir, geciktirebilir veya silebilir. Saklanan her blob deposuna, yapılandırmasına, ekibine ve sürümüne bağlıdır; bu yüzden sunucu birini fark edilmeden değiştiremez veya değiştirilemez ve CLI, gördüğünden daha eski bir sürümü reddeder.

## Anahtar kapsamı

![Anahtar kapsamı](/img/security-key-scope.svg)

- Organizasyon başına bir yapılandırma deposu ve bir organizasyon anahtarı. Ekipler ayrı anahtarlar değil, sunucu tarafı erişim denetimidir.
- Her üyenin, organizasyon anahtarına erişim sağlayan kişisel bir anahtarı vardır ve üyenin her kilit açma anahtarı (passkey'ler ve kurtarma kodu) onu açar.
- Her yapılandırmanın kendi içerik anahtarı vardır; bu yüzden bir yapılandırma için verilen grant başka hiçbirini açmaz.
- Bir makine gizli değeri başsız bir makineyi kaydeder ve onu üreten üye olarak hareket eder.

## Onaylar ve passkey'ler

Her tehlikeli komut onay anahtarına bir dokunuş gerektirir ve organizasyon süreli istisnalara izin verebilir. Roller ve modlar [Güvenlik modeli: onaylar, anahtar değişikliği ve kurtarma](/en/docs/security-model-approvals) sayfasındadır. Her üye kurtarma kodunu ve ikinci bir kilit açma anahtarını tutar.

## Politika

Ekip politikasıyla daraltılmış bir organizasyon politikası, bir ajanın neler yapabileceğinin tavanıdır. Şifreli olarak saklanır; bu yüzden sunucu onu okuyamaz. Onu yalnızca sahipler ve yöneticiler (ve ekipleri için ekip yöneticileri) 2FA, yükseltilmiş bir oturum ve bir onayla yazar. Ayrıntılar [Güvenlik modeli: ajanlar ve politika](/en/docs/security-model-agents#policy) sayfasındadır.

## Ajanlar ve uzak MCP

Bir uzak MCP URL'si bir yapılandırmanın anahtarını taşır ve varsayılan olarak 7 gün sonra sona erer. Sızdırılan bir URL, sona erene veya iptal edilene kadar o tek yapılandırmada o kullanıcı olarak eylemde bulunur. Ayrıntılar [Güvenlik modeli: ajanlar ve politika](/en/docs/security-model-agents#agents-and-remote-mcp) sayfasındadır.

## Anahtar değişikliği

Organizasyon anahtarını değiştirmek her yapılandırmayı yeniden anahtarlar ve kaldırılan üyeler hiçbir şey almaz ([ayrıntılar](/en/docs/security-model-approvals#key-change)).

## Nelerin kurtarılabilir olduğu

Kayıp bir cihaz veya kaybolan kilit açma anahtarları, ikinci kilit açma anahtarı ya da kurtarma kiti aracılığıyla kurtarılabilir. Her şeyi kaybeden bir üyeyi bir sahip veya yönetici yeniden ekler. Son anahtar sahibi her şeyi kaybederse hiçbir şey kurtarılamaz. Bkz. [kurtarma](/en/docs/security-model-approvals#what-is-recoverable).

## İlgili sayfalar

- [Güvenlik modeli: ajanlar ve politika](/en/docs/security-model-agents)
- [Güvenlik modeli: onaylar, anahtar değişikliği ve kurtarma](/en/docs/security-model-approvals)
- [Güvenlik modeli: konsol ve tarayıcı](/en/docs/security-model-console)
- [Yapılandırma Depolama](/en/docs/config-storage)
- [Hesap Güvenliği ve API](/en/docs/account-security)
