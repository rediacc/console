---
title: "Şirket İçi Kurulum"
description: "Rediacc hesap sunucusunu operatörün denetimindeki bir makineye tek komutla kurun ve güncel tutun."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: tr
sourceHash: "1dd0a3795414c4d9"
sourceCommit: "079f0b93db1aa6c2dc92e6057931bdde7660b1c4"
---

# Şirket İçi Kurulum

Rediacc, hesap sunucusunu, web portalını ve CLI dağıtımını müşterinin denetlediği altyapıda çalıştırabilir. `rdc server install`, SSH üzerinden ulaşılabilen bir makinedeki tüm işi üstlenir: makine denetimleri, Rediacc ajanı kurulumu, DNS, TLS, anahtar üretimi, lisanslama, başlatma ve sahip hesabı. Kayıtlı bir hesap gerekir (`rdc auth login`). Sunucu bundan sonra kendi lisanslarını planın limitleri içinde yönetir.

Her değerin bir bayrağı vardır. Terminalde eksik bir değer sorulur. `--yes` ile hiçbir şey sorulmaz ve eksik bir değer reddedilir. Her adım kaydedilir; bu yüzden yeniden çalıştırma yapılmış olanı atlar.

## Kurulum

Makine zaten var olmalıdır: bir veri merkezindeki sunucu ya da yerel ağdaki bir cihaz. Bulut VM'leri önce `rdc machine provision` ile oluşturulur.

1. Yapılandırılmış bir makineye kurun ya da yeni birini adresle kaydedin:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` ve `--name`, SSH bağlantı noktasını ve kayıtlı makine adını belirler.

2. Kurulumun yazdırdığı DNS kayıtlarını oluşturun. Sunucu alan adı ve yedek deposu alan adı (`--store-domain`) için A ve AAAA kayıtlarını listeler ve ikisi de çözülene kadar bekler. Bir bölgeye hiçbir kayıt yazılmaz. `--no-dns-wait` bunları yazdırır ve devam eder; bu, bir yerel ağ adına uygundur.

3. `--tls` ile bir TLS yöntemi seçin:

   | Yöntem | Gerektirdiği |
   |---|---|
   | `letsencrypt` | 443 numaralı bağlantı noktasına internetten erişilebilmesi. Let's Encrypt `--cert-email` adresini alır, ancak sona erme bildirimi göndermez. |
   | `cloudflare` | DNS-01 sınaması için `--cf-token` |
   | `byo` | Her iki alan adını da kapsayan bir PEM sertifikası için `--tls-cert` ve `--tls-key`. `--tls-ca`, sağlık denetiminin kullandığı CA'yı adlandırır. |

4. Kurtarma paketini kaydedin. Bir terminalde kurulum, onu bir kez yazdırarak biter: imzalama anahtarları ve nesne deposu kimlik bilgileri. Asla günlüğe yazılmaz ve asla `--output json` çıktısının parçası olmaz. Her zaman yeniden yazın:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` dosyayı yalnızca sahibin izinleriyle yazar. Onsuz paket stdout'a gider. `--bws-project <id>` ayrıca anahtarları bir Bitwarden Secrets Manager projesine kopyalar. Onsuz anahtarlar makineden yalnızca kurtarma paketinde çıkar.

Sunucu imajı varsayılan olarak `ghcr.io/rediacc/server:latest` değerini kullanır. `--image` başka bir başvuru seçer, `--image-file` bir `docker save` tar dosyası gönderir ve `--local-image`, `--image` değerini yerel Docker'dan kaydedip gönderir. Son ikisi makineden kayıt defterine erişimi gereksiz kılar.

## Durumu denetleme

```bash
rdc server status accounts.example.com
```

Durum; sağlığı, katmanı, sertifikayı ve imajı gösterir. Cihazda alan adı için bir kurulum kaydı yoksa `--machine` ve `--repo` hedefi adlandırır.

## Passkey'ler ve yapılandırma depolama

[Yapılandırma depolama](/tr/docs/config-storage) passkey gerektirir ve tarayıcı her passkey'i portalın alan adına bağlar. Sunucu iki değeri de kendi genel adresinden alır; bu yüzden `--domain` ile yapılan bir kurulumda ek ayar gerekmez. Sunucunun `secrets.env` dosyasındaki iki değişken bu değerlerin yerine geçer:

| Değişken | Değer |
|---|---|
| `WEBAUTHN_ORIGIN` | Portalın açıldığı adres, örneğin `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Passkey'lerin bağlı olduğu alan adı: bu adresin ana makine adı veya onun üst alan adı |

Verilen değer çalışamayacak bir değerse sunucu başlamaz ve günlük hangi değerin düzeltileceğini söyler. IP adresiyle veya düz HTTP üzerinden açıldığında tarayıcılar passkey sunmaz. Sunucu bu durumda yapılandırma depolama olmadan çalışır ve nedenini günlüğe yazar.

Alan adı sonradan değişirse mevcut passkey'ler kullanılamaz hale gelir. Üyeler yapılandırma depolamayı kurtarma kitleriyle yeniden açar ve yeni bir passkey ekler.

## Güncelleme

| Bileşen | Komut |
|---|---|
| CLI | `rdc update` |
| Makinedeki Rediacc ajanı | `rdc machine setup <machine>` |
| Sunucu imajı ve şablonu | `rdc server upgrade <domain>` |

`rdc server upgrade`, depoyu bir geri alma noktası olarak fork'lar, yeni imajı yerleştirir, yerleşik şablon daha yeniyse yeniden uygular ve yeniden başlatır. Kurulum gibi `--image`, `--image-file` ve `--local-image` kabul eder.

## Uzak MCP uç noktası

Sunucu, [uzak MCP uç noktasını](/tr/docs/ai-agents-mcp-remote) da `/mcp` altında barındırır. Bu yüzden bir ajan, `mcp.<region>.rediacc.cloud` adresi yerine sunucunun kendi alan adındaki `/mcp/g/<grantId>` adresine bağlanır. Burada bulutla aynı işleyici, sunucunun kendi veritabanı üzerinde ve her grant için dakikada 60 çağrı ile aynı anda 5 çağrı sınırıyla çalışır.

Araç çağrıları, kuruluşun denetlediği bir daemon üzerinde çalışır. Daemon `rdc serve --mode daemon` ile başlatılır ve `REDIACC_TOKEN`, bir sahip veya yöneticinin oluşturduğu, `proxy:exec` ve `audit:write` kapsamlı bir token'a ayarlanır (bkz. [Vekil ve Yürütücü](/tr/docs/proxy-and-executor)). Sunucu ona `EXECUTOR_URL` ayarı üzerinden ya da bir kurulum birden çok kuruluşa hizmet veriyorsa kuruluşta saklanan yürütücü URL'si üzerinden ulaşır. URL HTTPS olmalıdır, HTTP yalnızca loopback adresine izin verilir ve saklanan bir CA sertifikası daemon'un sertifikasını sabitler. Kullanılabilir daemon'u olmayan bir kuruluş `EXECUTOR_NOT_MAPPED` veya `EXECUTOR_ENDPOINT_REFUSED` alır, başka bir kuruluşun daemon'unu asla almaz. Bir komutun ihtiyaç duyduğu lisans, komutu çağıran kişinin adına verilir.

Buluttan farkları:

- Yolda Cloudflare yoktur. Bulutun Worker sırları olarak tuttuğu sırlar burada sunucu ana makinesinde ortam değişkenleri veya yapılandırmadır, dolayısıyla Worker sırları sınırının yerini o ana makineye erişim alır.
- İstek imzalama anahtarlarının ikisi de süreç başına rastgeledir. Yeniden başlatma sırasında süren bir oturum açma veya onay yeniden istenir.
- Metadata belgesi üzerinden kaydolan OAuth istemcileri için sunucunun o belgeyi getirebilmesi gerekir, bu yüzden internet erişimi olmayan bir ana makine onları kaydedemez. Ajan bearer token'ı yine de çalışır.

## İlgili sayfalar

- [Şirket içi lisanslama](/tr/docs/on-premise-licensing): yetki devri sertifikaları ve yenileme
- [Şirket içi çevrimdışı ve CLI](/tr/docs/on-premise-offline): internete kapalı kurulumlar ve sunucudan CLI
- [Lisans Zinciri ve Yetki Devri](/tr/docs/license-chain)
- [Sürüm Kanalları](/tr/docs/release-channels)
