---
title: Yapılandırma Depolama Anahtarları ve Kurtarma
description: Kilit açma anahtarları, onay anahtarları, kurtarma kiti, üyeler ve kuruluş anahtarının değiştirilmesi
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: tr
sourceHash: "4b0fbbc67679a59f"
sourceCommit: "bb7011f71a5759fd627296e13f316a393f0b2659"
---

# Anahtarlar ve kurtarma

Her üye yapılandırmayı kendi kilit açma anahtarlarıyla açar ve tehlikeli komutları bir onay anahtarıyla onaylar. Bu sayfa anahtar türlerini, kurtarma kitini, üye yönetimini ve kuruluş anahtarı değişikliğini kapsar. Kurulum için bkz. [Yapılandırma Depolama](/en/docs/config-storage).

## Anahtar türleri

| Rol | Hangi passkey'ler | Ne yapar |
|---|---|---|
| **Kilit açma anahtarı** | PRF gizli değeri üreten bir passkey | Yapılandırmayı açar |
| **Onay anahtarı** | Herhangi bir passkey | Tehlikeli komutlar için onayları imzalar |
| **Kurtarma kodu** | Kurtarma kitindeki `RC1-` kodu | Elde kilit açma anahtarı olmadığında yapılandırmayı açar |

Bir kuruluş, Kasa sayfasında **Geçiş anahtarını zorunlu kıl** ayarını açabilir. Üyeler bu durumda kilidi bir passkey ile açar; diğer tek yol kurtarma kodudur. Kilit açma anahtarları, hiçbir şeyi yeniden şifrelemeden Kasa sayfasında eklenir ve kaldırılır.

## Passkey uyumluluğu

| Sağlayıcı | Kilit açma anahtarı | Onay anahtarı |
|---|:---:|:---:|
| YubiKey ve diğer FIDO2 güvenlik anahtarları | Evet | Evet |
| iCloud Keychain (macOS 15+, iOS 18+) | Evet | Evet |
| Google Password Manager | Evet | Evet |
| 1Password, Dashlane | Evet | Evet |
| Bitwarden uzantısı | Hayır | Evet |
| Windows Hello | Hayır | Evet |

Yerel PRF kimlik doğrulayıcısı olmayan bir masaüstü bir telefon kullanabilir: tarayıcı bir QR kodu gösterir ve telefon isteği onaylar. Hibrit PRF için iOS 18.4+ veya güncel bir Android gerekir.

## Kurtarma kiti

Her üye kayıt sırasında depo adını, hesap e-postasını, kodu, kodun QR'ını ve kurtarma adımlarını içeren bir kit alır. Kayıt devam etmeden önce bir kaydetme denetimi, kodun son 4 karakterini veya QR'ının taranmasını ister. Kurtarma kodunu kullanmak deponun tüm üyelerine bildirim gönderir; üye de ardından kodu saklar veya değiştirir.

## Kilitlenmeye karşı güvence

Sunucu, bir kilit açma anahtarını silmeyi, bir üyeyi kaldırmayı veya bir üyenin ayrılmasını kabul etmeyi, bu işlem iki anahtar sahibinden azını ve hiç kurtarma kodu bırakmayacaksa reddeder. Makine gizli değerleri ve ajan grant'leri anahtar sahibi sayılmaz. Son anahtar sahibi her kilit açma anahtarını ve kiti kaybederse depo kurtarılamaz.

## Üyeler

Üyeleri portalın **Kasa üyeleri** sayfasında yönetin.

1. **Ekleme.** Yeni üye tarayıcıda bir anahtar çifti oluşturur ve bir yöneticinin kilidi açık tarayıcısı kuruluş anahtarını ona mühürler.
2. **Doğrulama.** Anahtar paylaşılmadan önce üye, kendi ekranındaki kodu telefonda ya da yüz yüze okur ve yönetici onu yazar. Ardından yönetici kasa kodunu okur ve üye, anahtarı açmadan önce bu kodu yazar. Portal, iki kodu da kilit açma yöntemleri sayfasında gösterir.
3. **Kaldırma.** Üyenin anahtarları ve token'ları hemen silinir. İki aşamalı doğrulama ve yeniden kimlik doğrulama gerekir.

## Kuruluş anahtarını değiştirme

Kasa sayfasını kullanın veya şunu çalıştırın:

```bash
rdc vault rotate-key
```

- Yeni anahtar, kodunu yöneticinin yazdığı her üyeye gider. Bu üyelerin her biri bir sonraki kilit açmada yöneticinin okuduğu kasa kodunu yazar. Diğer herkes yeniden davet edilir.
- Geçiş anahtarıyla kilit açan yönetici önce yeni bir kurtarma kiti kaydeder. Eskisi, değişiklik bitene kadar geçerlidir.
- Her yapılandırma, geçmişi ve politikası yeniden şifrelenir.
- Kaldırılan üyeler hiçbir şey almaz.
- Makine gizli değerleri ve ajan grant'leri sona erer ve yeniden verilmelidir.

Bir kuruluş bunun yerine **Anahtar değişikliğinden sonra yeniden davet et** seçeneğini seçebilir: yeni anahtar yalnızca yöneticiye gider ve diğer her üye bir davetle yeniden katılır.

## İlgili sayfalar

- [Yapılandırma Depolama](/en/docs/config-storage)
- [Güvenlik](/en/docs/config-storage-security)
- [Güvenlik Modeli](/en/docs/security-model)
