---
title: Yapılandırma Depolama Kaydı ve Eşitleme
description: "CLI'ı yapılandırma depolamaya bağlayın (tarayıcısı olmayan sunucuda da, makine gizli değeriyle), çevrimdışı okuyun ve sürümleri geri yükleyin."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: tr
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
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

Depo boşken etkinleştirme, depoyu yerel yapılandırmadan tohumlar ve gidiş dönüşü kanıtlamak için geri çeker. Portaldaki ilk kurulumdan sonra olduğu gibi, sunucudaki kopya henüz boşsa CLI yerel yapılandırmayı bu kopyaya yüklemeyi önerir. Depoda zaten içerik varsa enable onunla uzlaşır ve `--force` verilmedikçe gerçek bir ayrışmada iptal eder. `--config-id <id>` mevcut bir yapılandırmaya bağlanır.

## Başsız makineler

Tarayıcısı olmayan bir sunucu veya CI çalıştırıcısı, bir makine gizli değeriyle kaydolur.

1. Deponun kilidi açıkken **Makine sırları** sayfasında gizli değeri üretin. `RM1-` gizli değeri kimliğiyle birlikte bir kez gösterilir ve portalda seçili ekiple sınırlıdır.
2. Aynı ekip için `config:enroll` kapsamlı bir API token'ı oluşturun. Başka bir ekibin token'ı bu gizli değerle kayıt yapamaz.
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

## Mühürlü yerel önbellek

Uzak depo etkinleştirilmiş bir yapılandırma varsayılan olarak diskte mühürlenir. Önbellek dosyasındaki her sır, işletim sistemi anahtarlığında (Secret Service, Keychain, DPAPI veya Linux çekirdek anahtarlığı) tutulan rastgele bir anahtarla şifreli metin olarak saklanır. Makine ve depo adları gibi genel alanlar okunabilir kalır, bu yüzden listelenmeleri anahtar gerektirmez.

- **Mühürleme bir sonraki yazmada olur.** Mevcut bir uzak yapılandırma, önbellek yenilemesi dahil, bir sonraki kaydedilişinde mühürlenir ve `.bak` kopyası mühürlü baytlarla üzerine yazılır. Yerel bir yapılandırma bu yolla mühürlenmez.
- **İsteğe bağlı ana parola.** `rdc config master-password set` anahtarlık anahtarının üstüne bir parola ekler, `change` ve `remove` onu yönetir. Parola bir istemden veya `--password-file` ile okunur, hiçbir zaman değer alan bir bayraktan okunmaz.
- **Vazgeçme.** `rdc config seal off` bir yapılandırmayı mühürsüz tutar, `rdc config seal on` onu yeniden mühürler, `rdc config seal status` durumu gösterir.
- **Anahtarlık anahtarı kaybolursa**, örneğin Linux çekirdek anahtarlığını boşaltan bir yeniden başlatmadan sonra, CLI yapılandırmayı depodan yeniden çeker, yeni bir anahtarla mühürler ve tek bir bildirim yazdırır. Çevrimdışıyken listeleme çalışmaya devam eder ve bir sırrı okumak `rdc vault refresh` komutunu ister. Saklanan API token'ı anahtar kaybından sonra okunamaz, bu yüzden `rdc auth login` çalıştırılmalıdır.
- **`REDIACC_SECRET_STORE=file` mühürlemeyi kapatır.** Anahtar yapılandırmanın yanında düz metin olarak dururdu, bu yüzden yazmalar bir bildirimle mühürsüz sürer ve `rdc config seal on` başarısız olur.
- **Depoyu devre dışı bırakmak** (`rdc vault disable` veya `--local`) yapılandırmanın mührünü kaldırır ve anahtarlık girdisini siler.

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

- [Yapılandırma Depolama](/tr/docs/config-storage)
- [Anahtarlar ve kurtarma](/tr/docs/config-storage-keys)
- [Yapılandırma yapısı](/tr/docs/architecture-config)
