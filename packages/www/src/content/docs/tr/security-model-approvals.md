---
title: "Güvenlik Modeli: Onaylar, Anahtar Değişikliği ve Kurtarma"
description: "Passkey rolleri, tehlikeli komutların nasıl onaylandığı, organizasyon anahtarı değiştiğinde ne olduğu ve nelerin kurtarılabilir olduğu."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: tr
sourceHash: "e7edd2c2420a3a13"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Güvenlik modeli: onaylar, anahtar değişikliği ve kurtarma

Bu sayfa kilidi açan ve onaylayan passkey'leri, tehlikeli komutlar için onay modlarını, anahtar değişikliğini ve kurtarmayı kapsar. Daha geniş model [Güvenlik modeli](/en/docs/security-model) sayfasındadır.

## Passkey rolleri

| Rol | Passkey | Amaç |
|---|---|---|
| Kilit açma anahtarı | PRF'li bir passkey: bir güvenlik anahtarı, bir telefon, iCloud Keychain, Google Password Manager, 1Password | Yapılandırmayı açar |
| Onay anahtarı | Bitwarden dahil herhangi bir passkey | Onayları imzalar; yapılandırmayı asla açmaz |

Kilit açabildiğinde varsayılan olarak tek bir passkey ikisini de yapar. Bir üye veya organizasyon ayrı bir onay anahtarı zorunlu kılabilir. Her üye kurtarma kodunu ve ikinci bir kilit açma anahtarını tutar.

## Onaylar

- **Güvenli mod (varsayılan).** Tehlikeli komut başına bir dokunuş. Her onay tam olarak o komutu imzalar ve bir kez geçerlidir.
- **Dangerously allow.** Organizasyon etkinleştirir (varsayılan olarak kapalıdır). Bir üye onu 15 dakika ile 8 saat arasında açar, açıkken bir başlık gösterilir ve yapılandırma kilitlendiğinde sona erer.
- **Kapsam dışı.** Grand depolar ve tüm depo silmeleri, Dangerously allow açıkken de sorar; Dangerously allow, bir yapay zekanın önerdiği komutları kapsamaz.
- **Zamanlanmış rutinler.** Güvenlik denetimleri, yedekler ve sağlık denetimleri yalnızca bir yöneticinin önceden onayladığı düzeltme türlerini, onaylanan makinelerde ve depolarda uygular. Diğer her şey bir kişiyi bekler.

## Anahtar değişikliği

Organizasyon anahtarını değiştirmenin dört etkisi vardır:

1. Kodunu yöneticinin karşılaştırdığı her mevcut üye yeni anahtarı alır.
2. Her yapılandırma ve geçmişi yeniden anahtarlanır.
3. Sunucunun kendi gizli değeri değiştirilir.
4. Kaldırılan üyeler hiçbir şey almaz.

İki kod telefonda ya da yüz yüze karşılaştırılır: yönetici her üyenin kodunu yazar ve her üye, yeni anahtar kullanılmadan önce kasa kodunu yazar. Sunucu bu kodların hiçbirini göstermez. Bir organizasyon bunun yerine anahtar değişikliğinden sonra tüm üyeleri yeniden davet edebilir.

## Nelerin kurtarılabilir olduğu

![Kilit açma ve kurtarma yolları](/img/security-unlock-recovery.svg)

| Durum | Kurtarma |
|---|---|
| Kayıp cihaz | İkinci kilit açma anahtarıyla kilidi açın, ardından bir yedek ekleyin |
| Kaybolan kilit açma anahtarları | Kurtarma kitiyle kilidi açın, ardından yeni bir passkey kaydedin |
| Kaybolan kit | Çalışan bir kilit açma anahtarından yeniden üretin; eski çıktı çalışmaz |
| Her şey kayıp | Bir sahip veya yönetici üyeyi yeniden ekler |
| Son anahtar sahibi her şeyi kaybeder | Kurtarılamaz; bu yüzden ikinci bir kilit açma anahtarı ve ikinci bir anahtar sahibi istenir |
| Üye kaldırıldı | Anahtarları ve token'ları hemen gider |

Sunucu, iki anahtar sahibinden azını ve hiç kurtarma kodu bırakmayacak bir kilit açma anahtarı silmeyi, üye kaldırmayı veya üye ayrılmasını reddeder.

## İlgili sayfalar

- [Güvenlik modeli](/en/docs/security-model)
- [Güvenlik duyuruları](/en/docs/security-advisories#approvals)
- [Yapay zeka ajanı güvenliği](/en/docs/ai-agents-safety)
