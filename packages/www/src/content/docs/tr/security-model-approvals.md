---
title: "Güvenlik Modeli: Onaylar, Anahtar Değişikliği ve Kurtarma"
description: "Passkey rolleri, tehlikeli komutların nasıl onaylandığı, kuruluş anahtarı değiştiğinde ne olduğu ve nelerin kurtarılabilir olduğu."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: tr
sourceHash: "96b3df9a9269fc57"
sourceCommit: "bb7011f71a5759fd627296e13f316a393f0b2659"
---

# Güvenlik modeli: onaylar, anahtar değişikliği ve kurtarma

Bu sayfa kilidi açan ve onaylayan passkey'leri, tehlikeli komutlar için onay modlarını, anahtar değişikliğini ve kurtarmayı kapsar. Daha geniş model [Güvenlik modeli](/en/docs/security-model) sayfasındadır.

## Passkey rolleri

| Rol | Passkey | Amaç |
|---|---|---|
| Kilit açma anahtarı | PRF'li bir passkey: bir güvenlik anahtarı, bir telefon, iCloud Keychain, Google Password Manager, 1Password | Yapılandırmayı açar |
| Onay anahtarı | Bitwarden dahil herhangi bir passkey | Onayları imzalar; yapılandırmayı asla açmaz |

Kilit açabildiğinde varsayılan olarak tek bir passkey ikisini de yapar. Bir üye veya kuruluş ayrı bir onay anahtarı zorunlu kılabilir. Her üye kurtarma kodunu ve ikinci bir kilit açma anahtarını tutar.

## Onaylar

- **Güvenli mod (varsayılan).** Tehlikeli komut başına bir dokunuş. Her onay tam olarak o komutu imzalar ve bir kez geçerlidir.
- **Riskli izin.** Kuruluş etkinleştirir (varsayılan olarak kapalıdır). Bir üye onu 15 dakika ile 8 saat arasında açar, açıkken bir başlık gösterilir ve yapılandırma kilitlendiğinde sona erer.
- **Kapsam dışı.** Grand depolar ve tüm depo silmeleri, Riskli izin açıkken de sorar; Riskli izin, bir yapay zekânın önerdiği komutları kapsamaz. Yapay zekâ bazı adımlardan önce size sorar, diğer adımlar ise soru sorulmadan çalışabilir.
- **Zamanlanmış rutinler.** Güvenlik denetimleri, yedekler ve sağlık denetimleri yalnızca bir yöneticinin önceden onayladığı düzeltme türlerini, onaylanan makinelerde ve depolarda uygular. Diğer her şey bir kişiyi bekler.

## Anahtar değişikliği

Kuruluş anahtarını değiştirmenin dört etkisi vardır:

1. Kodunu yöneticinin karşılaştırdığı her mevcut üye yeni anahtarı alır.
2. Her yapılandırma ve geçmişi yeniden anahtarlanır.
3. Sunucunun kendi gizli değeri değiştirilir.
4. Kaldırılan üyeler hiçbir şey almaz.

İki kod telefonda ya da yüz yüze karşılaştırılır: yönetici her üyenin kodunu yazar ve her üye, yeni anahtar kullanılmadan önce kasa kodunu yazar. Sunucu bu kodların hiçbirini göstermez. Bir kuruluş bunun yerine anahtar değişikliğinden sonra tüm üyeleri yeniden davet edebilir.

## Nelerin kurtarılabilir olduğu

![Kilit açma ve kurtarma yolları](/img/security-unlock-recovery.svg)

| Durum | Kurtarma |
|---|---|
| Kayıp cihaz | İkinci kilit açma anahtarıyla kilidi açın, ardından bir yedek ekleyin |
| Kaybolan kilit açma anahtarları | Kurtarma kitiyle kilidi açın, ardından yeni bir kilit açma anahtarı kaydedin |
| Kaybolan kit | Çalışan bir kilit açma anahtarından yeniden üretin; eski çıktı çalışmaz |
| Her şey kayıp | Bir sahip veya yönetici üyeyi yeniden ekler |
| Son anahtar sahibi her şeyi kaybeder | Kurtarılamaz; bu yüzden ikinci bir kilit açma anahtarı ve ikinci bir anahtar sahibi istenir |
| Üye kaldırıldı | Anahtarları ve token'ları hemen gider |

Sunucu, iki anahtar sahibinden azını ve hiç kurtarma kodu bırakmayacak bir kilit açma anahtarı silmeyi, üye kaldırmayı veya üye ayrılmasını reddeder.

## İlgili sayfalar

- [Güvenlik modeli](/en/docs/security-model)
- [Güvenlik duyuruları](/en/docs/security-advisories#approvals)
- [Yapay zekâ ajanı güvenliği](/en/docs/ai-agents-safety)
