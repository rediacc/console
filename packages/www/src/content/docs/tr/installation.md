---
title: "Kurulum"
description: "rdc CLI'ı Linux, macOS ve Windows'ta kurun, güncelleyin ve geri alın."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: tr
sourceHash: "9f70969f6bd1600f"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Kurulum

`rdc`, elle kurulan tek araçtır ve iş istasyonunda çalışır. Sunucudaki Rediacc ajanını `rdc machine setup` kurar. Aşağıdan bir kurulum yöntemi seçin, ardından `rdc --version` ile doğrulayın.

## Kurulum betiği

Linux ve macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

İkili dosya `$HOME/.local/bin` içine iner. Eksikse bu dizini kabuk profilindeki `PATH`'e ekleyin.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

İkili dosya `%LOCALAPPDATA%\rediacc\bin` içine iner ve yükleyici onu `PATH`'e eklemeyi önerir.

## Paket yöneticileri

Tüm depolar `releases.rediacc.com/<format>/<channel>/` altındadır. Edge kanalı için `stable` yerine `edge` yazın.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, RHEL uyumlu)**

```bash
sudo curl -fsSL https://releases.rediacc.com/rpm/stable/rediacc.repo -o /etc/yum.repos.d/rediacc.repo
sudo dnf install rediacc-cli
```

**Zypper (openSUSE Leap 16.0+)**

```bash
sudo zypper addrepo https://releases.rediacc.com/rpm/stable/rediacc.repo
sudo zypper --gpg-auto-import-keys refresh
sudo zypper install rediacc-cli
```

**APK (Alpine)**

```bash
echo "https://releases.rediacc.com/apk/stable" | sudo tee -a /etc/apk/repositories
sudo apk update && sudo apk add --allow-untrusted rediacc-cli
```

**Pacman (Arch)**

```bash
echo "[rediacc]
SigLevel = Optional TrustAll
Server = https://releases.rediacc.com/archlinux/stable/\$arch" | sudo tee -a /etc/pacman.conf
sudo pacman -Sy rediacc-cli
```

**npm** için Node.js 24.15 veya üstü gerekir:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Bu paket yöneticileri yalnızca CLI'ı kurar. Sunucu işletim sistemleri [Gereksinimler](/en/docs/requirements) sayfasında listelenir; Rocky ve Alma 10 CLI'ı çalıştırır ama sunucu olarak çalışmaz.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Etiketler: `:stable` (ayrıca `:latest`), `:edge` ve değiştirilemez bir sabitleme için `:<version>`.

## Güncelleme ve geri alma

| Görev | Komut |
|------|---------|
| Güncelleme | `rdc update` |
| Kurmadan denetleme | `rdc update --check-only` |
| Sürümü, kanalı ve durumu gösterme | `rdc update --status` |
| Önceki sürüme dönme | `rdc update --rollback` |

## Sürüm kanalları

`stable`, `edge` üzerinde yedi gün geçtikten sonra bir sürüm alır; `edge`, main'e yapılan her birleştirmeyi alır. Önizleme derlemeleri bir `pr-N` kanalı kullanır. Kanal; kurulum betikleri, paket depoları, Docker etiketleri ve `rdc update` için aynı şekilde geçerlidir. Ödünleşimler için bkz. [Sürüm Kanalları](/en/docs/release-channels).

Kurulum betikleri varsayılan olarak `edge` kanalını ya da mevcut bir yapılandırmada saklanan kanalı kullanır. Başka bir kanalı, betiği çalıştıran kabukta değişkeni ayarlayarak seçin:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

Bir çekme isteği önizleme sitesinden kurulan CLI, o önizleme için otomatik olarak yapılandırılır: güncellemeler ve hesap komutları `pr-N` kanalını ve sunucusunu izler.

## Uzak ikili dosya güncellemeleri

Dağıtımlar, yedekler ve `rdc machine setup` gibi bir makineyi değiştiren komutlar, önce ona eşleşen Rediacc ajanını kurar. Güncelleme trafiği kesmez: rotalar son yapılandırmalarıyla hizmet vermeye devam eder, mevcut bağlantılar etkilenmez ve uygulama konteynerlerine dokunulmaz. Salt okunur komutlar ajanı asla değiştirmez ve sürümler farklıysa uyarı yazdırır.

Bir güncellemeden sonra proxy rotalarının yenilenmesini `--skip-router-restart` veya `REDIACC_SKIP_ROUTER_RESTART=1` ile atlayın.

## Kullanım verileri

`rdc`, örneğin hangi komutun çalıştığı, ne kadar sürdüğü ve başarısız olup olmadığı gibi kullanım verilerini yalnızca bir kişi evet dedikten sonra gönderir. Soruyu bir terminalde, `rdc auth login` veya `rdc config init` sırasında bir kez sorar. [Telemetri Politikası](/tr/telemetry-policy) hepsini listeler. Yanıt istendiği zaman değiştirilebilir:

| Görev | Komut |
|------|---------|
| Hayır de | `rdc telemetry off` |
| Soruyu yeniden gör ve yanıtla | `rdc telemetry on` |
| Açık mı kapalı mı ve neden, göster | `rdc telemetry status` |

Yanıt, aynı kullanıcı hesabının her yapılandırması ve her `rdc` komutu için geçerlidir. Yalnızca cihazda saklanır ve hiçbir zaman eşitlenmez. Yanıt yoksa veya okunamıyorsa hayır sayılır: `rdc` o zaman kullanım verisi için hiçbir bağlantı açmaz. Bir betiğe, CI işine veya yapay zekâ ajanına hiçbir zaman sorulmaz ve `rdc telemetry on` onları reddeder. `REDIACC_TELEMETRY_DISABLED=1` ve `CI` ortam değişkenleri, evet yanıtından sonra bile kullanım verilerini kapalı tutar.

Bir sunucudaki Rediacc ajanı, yalnızca kuruluşun sahibi portaldaki kuruluş ayarlarında izin verdiğinde kullanım verisi gönderir. Ajanı `rdc` başlattığında cihazdaki yanıtın da evet olması gerekir. Aynı sayfa, kuruluşun tüm bilgisayarlarının kullanım verilerini ve barındırılan konsolun istatistiklerini kapatır.

Bir cihazdaki anahtarın etkilemedikleri:

- Diğer kişiler, diğer kullanıcı hesapları ve diğer cihazlar. Her birinin kendi yanıtı vardır.
- Barındırılan konsolda veya bir proxy üzerinden çalışan komutlar. Orada neyin kaydedildiğini Telemetri Politikası açıklar.
- Zaten çalışan işler. Bir makinedeki iş, başladığı andaki ayarı korur; çalışan bir komut da son performans profilini yine gönderebilir.

Bir makinedeki zamanlanmış yedekler ve diğer zamanlayıcılar `rdc` olmadan çalışır ve kullanım verisi göndermez.

## Kapalı ülkeler

Avrupa Birliği hukuku Rusya, Belarus ve Kuzey Kore'yi bu yazılıma kapatır. Kontrol, ağ adresinin o andaki ülkesine bakar. Kimseye uyruğu sorulmaz; VPN veya Tor aranmaz.

| Yer | İndirme ve güncellemeler | Yeni hesap | Ücretsiz lisans | Ücretli sipariş |
|------|------|------|------|------|
| Rusya, Belarus, Kuzey Kore | Hayır | Hayır | Hayır | Hayır |
| İran, Suriye, Küba, Ukrayna'nın işgal altındaki bölgeleri | Evet | Evet | Evet | Hayır |

Kapalı bir erişim noktası HTTP 451 durumu ve kısa bir metinle yanıt verir. Belgeler ve herkese açık kaynak kodu her yerde açık kalır.

Rusya, Belarus veya Kuzey Kore'ye seyahat eden bir müşteri için:

- Çalışan uygulamalar çalışmaya devam eder. Yüklü lisanslar kendi bitiş tarihlerine kadar geçerli kalır ve diğer ülkelerdeki sunucular lisanslarını her zamanki gibi yeniler.
- Var olan bir hesapta oturum açmak mümkündür.
- `rdc update` ile yeni veya yenilenen bir lisans, nedenini belirten bir mesajla reddedilir.

Yanlışlıkla verilen bir ret durumunda, örneğin hatalı bir ağ adresi nedeniyle, contact@rediacc.com adresine yazın.

## İlgili sayfalar

- [Gereksinimler](/en/docs/requirements)
- [Hızlı Başlangıç](/en/docs/quick-start)
- [Sürüm Kanalları](/en/docs/release-channels)
- [Araçlar](/en/docs/tools)
