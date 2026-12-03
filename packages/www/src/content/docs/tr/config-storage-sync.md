---
title: Yapılandırma Depolama Kaydı ve Eşitleme
description: CLI'ı yapılandırma depolamaya bağlayın, başsız makineleri kaydedin, çevrimdışı okuyun ve sürümleri geri yükleyin
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: tr
sourceHash: "c105feffbce711ba"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Kayıt ve eşitleme

`rdc vault enable`, etkin CLI yapılandırmasını şifreli depoya bağlar. Bağlandıktan sonra yapılandırma her komutta eşitlenir, okumalar çevrimdışı çalışır ve eski sürümler geri yüklenebilir.

## CLI'ı bağlama

1. `rdc auth login` ile oturum açın.
2. `rdc vault enable` çalıştırın. CLI bir bağlantı ve `7KQ2-M9XD-P4RT` gibi bir **eşleştirme kodu** yazdırır.
3. Bağlantıyı aynı hesapla oturum açılmış bir tarayıcıda açın ve terminaldeki eşleştirme kodunu yazın.
4. Bir kilit açma anahtarıyla kilidi açın.
5. CLI, cihaz anahtarını işletim sisteminin anahtar zincirinde saklar ve başarıyı bildirir.

İstek 10 dakika sonra sona erer ve Ctrl+C onu iptal eder. CLI ile tarayıcı hiçbir zaman doğrudan konuşmaz; bu yüzden tarayıcısı olmayan bir sunucuda, tarayıcının Windows'ta olduğu WSL'de ya da bir telefonla çalışır. Değiştirilmiş bir bağlantı eşleştirme kodu karşılaştırmasında başarısız olur ve hiçbir şey serbest bırakılmaz.

Depo boşken etkinleştirme, depoyu yerel yapılandırmadan tohumlar ve gidiş dönüşü kanıtlamak için geri çeker. Depoda zaten içerik varsa enable onunla uzlaşır ve `--force` verilmedikçe gerçek bir ayrışmada iptal eder. `--config-id <id>` mevcut bir yapılandırmaya bağlanır.

## Başsız makineler

Tarayıcısı olmayan bir sunucu veya CI çalıştırıcısı, bir makine gizli değeriyle kaydolur.

1. Depo kilitliyken **Machine secrets** sayfasında gizli değeri üretin. `RM1-` gizli değeri kimliğiyle birlikte bir kez gösterilir ve organizasyon, bir ekip veya tek bir yapılandırma kapsamındadır.
2. `config:enroll` kapsamlı bir API token'ı oluşturun.
3. Kaydolun:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Gizli değer `REDIACC_MACHINE_SECRET` değişkeninden, yoksa standart girdiden, yoksa gizli bir istemden gelir ve asla komut satırı argümanı olmaz. Bir makine gizli değeri, onu üreten üye olarak hareket eder. İptal etmek yeni kayıtları ve token'larını durdurur.

## Çevrimdışı okumalar ve yazmalar

- **Okumalar çevrimdışı çalışır.** Şifreli bir önbellekten, önbellekteki sürümü ve zamanı belirten bir eskilik uyarısıyla.
- **Yazmalar sunucu gerektirir** ve kapalı başarısız olur. Başarılı olan bir komut, değişikliğin sunucuda olduğu anlamına gelir.
- **Eşzamanlı düzenlemeler**, iki makineden pull, yeniden oynatma ve push ile birleştirilir; böylece başka yerdeki eşzamanlı bir düzenlemenin üzerine yazılmaz.
- **`remote` bloğu olmayan yerel bir yapılandırma** tamamen çevrimdışı çalışır.

## Neler eşitlenir

Bir yapılandırmadaki her şey eşitlenir; şu cihaza özgü alanlar hariç: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` ve `account.e2ePublicKey`.

## Sürümler ve geri yükleme

Sunucu her yapılandırmanın son 50 sürümünü tutar.

```bash
rdc vault versions
rdc vault restore <version>
```

Geri yükleme, eski içeriği mevcut olanın üzerine yeni bir sürüm olarak yayımlar ve her cihaz onu bir sonraki pull'unda alır. `rdc vault status` bağlantıyı gösterir ve `rdc vault disable` bağlantıyı keser.

## İlgili sayfalar

- [Yapılandırma Depolama](/en/docs/config-storage)
- [Anahtarlar ve kurtarma](/en/docs/config-storage-keys)
- [Yapılandırma yapısı](/en/docs/architecture-config)
