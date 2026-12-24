---
title: Web Konsolu
description: rdc CLI'ın tamamını tarayıcıdan formlar, kaynak seçiciler, onaylar ve çalıştırma geçmişiyle çalıştırın
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: tr
sourceHash: "e8f995153b58eca2"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Web Konsolu

Web konsolu, `/account/console` adresindeki `rdc` CLI'ın üzerinde bir tarayıcı arayüzüdür. CLI sözleşmesinden üretilir; bu yüzden her komutun bir formu, doğrulaması, kaynak seçicileri ve bir Run düğmesi vardır ve yeni komutlar otomatik olarak görünür.

Konsol ücretli bir özelliktir, Ücretsiz planda gizlidir ve rol denetimlidir; böylece bir organizasyon yöneticisi onu kimin göreceğini denetler.

## Yapılandırmanın kilidini açma

Konsol makineleri, depoları ve diğer kaynakları şifreli [yapılandırma deposundan](/en/docs/config-storage) okur ve yalnızca tarayıcıda çözer.

- **Kilitliyken** komut kataloğu ve her form gezilebilir.
- **Kilit açıkken** komutlar çalışır ve seçiciler yapılandırmadan dolar. Bir PRF passkey'i veya kurtarma koduyla kilidi açın.

Tek bir kilit açma, açık her sekmeye hizmet eder ve yeniden yükleme kilidi açık tutar. Gizli değerler maskeli görünür ve bir seferde bir değer 2 dakika boyunca gösterilir. Yapılandırma, istek üzerine, oturum kapatıldığında veya üyenin seçtiği boşta kalma süresinden sonra (5 dakika ile 4 saat arası, varsayılan 30) kilitlenir; bu süre organizasyon tarafından sınırlanır. Bir ekip birden fazla yapılandırma tuttuğunda konsol ekibin varsayılanını açar. Bkz. [Ekip başına yapılandırmalar](/en/docs/config-storage#configs-per-team).

## Komut çalıştırma

1. Komutu katalogda ya da komut paletiyle (Cmd-K veya Ctrl-K) bulun.
2. Formu doldurun. Seçiciler makineleri, depoları, veri depolarını, depolamaları, kümeleri, bulut sağlayıcılarını ve yedekleme stratejilerini listeler ve elle yazılan bir değer de kabul edilir.
3. **Run**'a tıklayın. Komut ve yalnızca ihtiyaç duyduğu gizli değerler komut servisine şifreli olarak gider ve çıktı geri akar.
4. Formda gösterilen eşdeğer CLI komut satırını bir terminale veya betiğe kopyalayın.

Seçiciler bağımlı olarak filtrelenir: bir makine seçmek depo seçicisini ona daraltır ve bir başvuru oluşturucu `name:tag@machine` biçimini oluşturur. Bazı seçiciler, örneğin bir makinedeki konteynerler için, bir komutu canlı çalıştırır.

Bir makine girdisi oluşturmak gibi yalnızca yapılandırmayı düzenleyen komutlar uzaktan çalışmaz. Konsol bunları, değişikliğin şifrelendiği ve her yapılandırma düzenlemesi gibi push edildiği yapılandırma düzenleyicisine gönderir. Hangi komutların uzaktan çalıştığı için bkz. [Vekil ve Yürütücü](/en/docs/proxy-and-executor).

## Onaylar

Tehlikeli bir komut, bir makinedeki veya depodaki veriyi değiştirir ya da siler ve bir onay gerektirir.

- **Güvenli mod (varsayılan).** Konsol tam komutu gösterir ve onay anahtarına bir dokunuş ister; bu yalnızca o komut için bir kez geçerlidir.
- **Dangerously allow.** Organizasyon etkinleştirdiğinde bir üye onu 15 dakika ile 8 saat arasında açar. Bir başlık bitiş zamanını gösterir ve yapılandırma kilitlendiğinde erken biter.
- **Kapsam dışı.** Grand depolar ve tüm depo silmeleri, Dangerously allow açıkken de sorar; Dangerously allow, bir yapay zekanın önerdiği komutları kapsamaz.

Varsayılan olarak kilit açma passkey'i aynı zamanda onaylar. Bkz. [Kilit açma anahtarları ve onay anahtarları](/en/docs/config-storage#unlock-keys-and-approval-keys).

## Makine ekleme

Komut servisi yalnızca kayıtlı ana makine kimliği olan makinelere bağlanır. Yeni bir makine için bir yönetici, konsolun bir kez gösterdiği parmak izini onaylar. Değişen bir ana makine anahtarı, bir yönetici yenisini onaylayana kadar reddedilir.

## Gezinme

- **Kaynak sayfaları** makineleri, depoları ve işleri, eylem olarak eklenmiş komutlarla listeler.
- **Çalıştırma geçmişi** geçmiş çalıştırmaları oturum başına saklar; çıktıyı incelemek ve aynı parametrelerle yeniden çalıştırmak için.

## İlgili sayfalar

- [Yapılandırma Depolama](/en/docs/config-storage)
- [Vekil ve Yürütücü](/en/docs/proxy-and-executor)
- [Güvenlik Modeli](/en/docs/security-model)
