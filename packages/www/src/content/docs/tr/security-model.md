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
sourceHash: "202e6d7d5c694fd0"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
---

# Güvenlik modeli

Bu sayfa yapılandırma depolamanın neyi koruduğunu, hangi anahtarın neyi açtığını, tehlikeli komutların nasıl onaylandığını ve nelerin kurtarılabilir olduğunu belirtir. Kurulum için bkz. [Yapılandırma Depolama](/en/docs/config-storage); oturumlar ve token'lar için bkz. [Hesap Güvenliği ve API](/en/docs/account-security).

## Kural

Tek bir kuruluş anahtarı her ekibin yapılandırmalarını şifreler; [ekip yalıtımı](/tr/docs/config-storage#team-isolation) açıkken ise her ekip için bir anahtar kullanılır. Sunucu yalnızca şifreli veri saklar. Bu anahtarların hiçbirini, bir üyenin kilit açma gizli değerini veya bir üyenin özel anahtarını asla tutmaz; bu nedenle bir yapılandırmanın şifresini çözemez. Barındırılan komut hizmeti, çalışırken bir yapılandırmanın bölümlerini çalışma belleğinde açar. Yapay zeka sohbeti için bu, yapılandırmanın tamamıdır; ancak yapay zeka sağlayıcılarının anahtarlarından yalnızca kullanımda olan açılır. [Neyi, ne kadar süreyle açar](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Kimin neyi görebildiği

![Anahtar hiyerarşisi](/img/security-key-hierarchy.svg)

![Yapılandırma içeriğini kimler görebilir](/img/security-who-can-see.svg)

| Saldırganın elinde olan | Yapılandırma içeriğini görür | Neden |
|---|---|---|
| Yalnızca bir veritabanı kopyası | Hayır | Yapılandırma verisi veritabanında saklanmaz |
| Veritabanı ve nesne depolaması | Hayır | Sunucunun kendi katmanları, bir üyenin kilit açma anahtarı olmadan yeterli değildir |
| Tam bir sunucu ele geçirilmesi | Saklanan verilerden hayır | Sunucuda kuruluş anahtarı, kilit açma gizli değeri veya özel anahtar yoktur. Değiştirilmiş bir web uygulaması sunan bir sunucu, bir yapılandırmanın kilidi açıkken anahtarı kullanabilir ([Hiçbir tasarımın durduramadıkları](/tr/docs/security-model-console#what-no-design-can-stop)) |
| Kaldırılan bir üyenin cihazı | Zaten çekilmiş olanı | Bir sonraki anahtar değişikliği onlara hiçbir şey vermez |
| Sızdırılmış bir ajan kimlik bilgisi | En fazla bir yapılandırmayı, o kullanıcı olarak | Bkz. [Güvenlik modeli: ajanlar ve politika](/tr/docs/security-model-agents) |

Sunucu yine de üst veriyi (yapılandırma kimlikleri, ekipler, sürümler, zaman damgaları, boyutlar) görür ve istekleri reddedebilir veya geciktirebilir ve yapılandırmaları silebilir. Saklanan her blob deposuna, yapılandırmasına, ekibine ve sürümüne bağlıdır; bu yüzden sunucu birini fark edilmeden değiştiremez veya değiştirilemez ve CLI, gördüğünden daha eski bir sürümü reddeder.

## Anahtar kapsamı

![Anahtar kapsamı](/img/security-key-scope.svg)

- Varsayılan olarak kuruluş başına bir yapılandırma deposu ve bir kuruluş anahtarı. Bu durumda ekipler ayrı anahtarlar değil, sunucu tarafı erişim denetimidir. [Ekip yalıtımı](/tr/docs/config-storage#team-isolation) ile her ekibin kendi deposu ve anahtarı olur.
- Her üyenin, kuruluş anahtarına erişim sağlayan kişisel bir anahtarı vardır ve üyenin her kilit açma yolu, yani bir kilit açma anahtarı veya kurtarma kodu, bu kişisel anahtarı açar.
- Her yapılandırmanın kendi içerik anahtarı vardır; bu yüzden bir yapılandırma için verilen grant başka hiçbirini açmaz.
- Bir makine gizli değeri başsız bir makineyi kaydeder ve onu üreten üye olarak hareket eder.

## Onaylar ve passkey'ler

Her tehlikeli komut onay anahtarına bir dokunuş gerektirir ve kuruluş süreli istisnalara izin verebilir. Roller ve modlar [Güvenlik modeli: onaylar, anahtar değişikliği ve kurtarma](/en/docs/security-model-approvals) sayfasındadır. Her üye kurtarma kodunu ve ikinci bir kilit açma anahtarını tutar.

## Politika

Ekip politikasıyla daraltılmış bir kuruluş politikası, bir ajanın neler yapabileceğinin tavanıdır. Şifreli olarak saklanır; bu yüzden sunucu onu okuyamaz. Onu yalnızca sahipler ve yöneticiler (ve ekipleri için ekip yöneticileri) 2FA, yükseltilmiş bir oturum ve bir onayla yazar. Ayrıntılar [Güvenlik modeli: ajanlar ve politika](/en/docs/security-model-agents#policy) sayfasındadır.

## Ajanlar ve uzak MCP

Bir uzak MCP URL'si bir grant'i belirtir ve hiçbir anahtar içermez. Kimlik bilgisi bir başlıkta taşınır; URL içindeki bir kimlik bilgisi reddedilir. Bir grant varsayılan olarak 7 gün sonra sona erer. Sızdırılan bir kimlik bilgisi, grant sona erene veya iptal edilene kadar o tek yapılandırmada o kullanıcı olarak eylemde bulunur. Ayrıntılar [Güvenlik modeli: ajanlar ve politika](/tr/docs/security-model-agents#agents-and-remote-mcp) sayfasındadır.

## Anahtar değişikliği

Kuruluş anahtarını değiştirmek her yapılandırmayı yeniden anahtarlar ve kaldırılan üyeler hiçbir şey almaz ([ayrıntılar](/en/docs/security-model-approvals#key-change)).

## Nelerin kurtarılabilir olduğu

Kayıp bir cihaz veya kaybolan kilit açma anahtarları, ikinci kilit açma anahtarı ya da kurtarma kiti aracılığıyla kurtarılabilir. Her şeyi kaybeden bir üyeyi bir sahip veya yönetici yeniden ekler. Son anahtar sahibi her şeyi kaybederse hiçbir şey kurtarılamaz. Bkz. [kurtarma](/en/docs/security-model-approvals#what-is-recoverable).

## İlgili sayfalar

- [Güvenlik modeli: ajanlar ve politika](/en/docs/security-model-agents)
- [Güvenlik modeli: onaylar, anahtar değişikliği ve kurtarma](/en/docs/security-model-approvals)
- [Güvenlik modeli: konsol ve tarayıcı](/en/docs/security-model-console)
- [Yapılandırma Depolama](/en/docs/config-storage)
- [Hesap Güvenliği ve API](/en/docs/account-security)
