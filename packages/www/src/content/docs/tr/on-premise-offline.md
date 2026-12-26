---
title: "Şirket İçi Çevrimdışı ve CLI"
description: "Sunucuyu internete kapalı bir makineye kurun ve CLI'ı şirket içi sunucudan kurup güncelleyin."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: tr
sourceHash: "80255c0fef27d0d8"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Şirket İçi Çevrimdışı ve CLI

İnternete kapalı makineler, başka yerde oluşturulan imzalı bir paketten kurulur. Sunucu çalıştıktan sonra CLI ondan kurulabilir ve ondan güncellemesi söylenebilir. Standart kurulum için bkz. [Şirket İçi Kurulum](/tr/docs/on-premise).

## İnternete kapalı bir makineye kurma

1. İnternet erişimi olan bir makinede paketi oluşturun:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Komut bir imzalayan parmak izi yazdırır. Onu paketten farklı bir yolla internete kapalı tarafa taşıyın.

2. Paketi makineye ulaşan iş istasyonuna taşıyın ve kurulumu başlatın:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Kurulum paketi doğrular, üst akışta hiçbir şey çağırmaz ve lisanslama adımında durur. Bir sertifika istek dosyası yazar. Çevrimdışıyken yalnızca `--tls byo` çalışır.

3. Çevrimiçi ve oturum açık bir makinede sertifikayı üretin:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. 2. adımdaki kurulumu `--cert cert.json` ile yeniden çalıştırın.

Yükseltmeyi aynı şekilde, `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>` ile yapın.

## CLI'ı sunucudan kurma

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Betik CLI'ı sunucudan indirir, güncelleme kanalını sunucudan okur ve ona işaret eden varsayılan bir yapılandırma yazar. `rdc update` bundan sonra sunucuyu denetler. Kanal değişkeni gerekmez.

İnternet erişimi yoksa güncellemelerin herkese açık CDN'den değil sunucudan gelmesi için sürüm konumunu da ayarlayın:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Birden fazla sunucu kullanma

Adlandırılmış yapılandırmalar ortamları birbirinden ayırır. Her biri kendi hesap sunucusu URL'sini ve API token'ını saklar; bu yüzden yapılandırma değiştirmek tüm bağlamı değiştirir.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Değişkenler

| Değişken | Kullanan | Amaç |
|---|---|---|
| `REDIACC_SERVER_URL` | Kurulum betiği | Hesap sunucusu URL'si |
| `REDIACC_RELEASES_URL` | Kurulum betiği, güncelleyici | Sürüm uç noktası. Varsayılan: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Kurulum betiği | Sunucudan algılanan güncelleme kanalını geçersiz kılar |
| `REDIACC_ACCOUNT_SERVER` | CLI | Tüm komutlar için hesap sunucusunu geçersiz kılar |
| `REDIACC_UPDATE_CHANNEL` | CLI | `rdc update` için kanalı geçersiz kılar |

CLI, sunucunun şifreleme açık anahtarını, desteklenen en düşük CLI sürümünü ve güncelleme kanalını sunucunun kendisinden öğrenir; bu yüzden yalnızca sunucu URL'si gerekir.

## İlgili sayfalar

- [Şirket İçi Kurulum](/tr/docs/on-premise)
- [Şirket içi lisanslama](/tr/docs/on-premise-licensing)
- [Sürüm Kanalları](/tr/docs/release-channels)
