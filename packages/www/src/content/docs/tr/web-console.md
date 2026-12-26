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
sourceHash: "ce58fbd1a08359b1"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Web Konsolu

Web konsolu, `/account/console` adresindeki `rdc` CLI'ın üzerinde bir tarayıcı arayüzüdür. CLI sözleşmesinden üretilir; bu yüzden her komutun doğrulamalı ve kaynak seçicili bir formu vardır ve yeni komutlar otomatik olarak görünür. [Vekil üzerinden çalışabilen](/tr/docs/proxy-and-executor#what-can-run-through-a-proxy) her komutun ayrıca bir **Çalıştır** düğmesi vardır.

Konsol ücretli bir özelliktir, Ücretsiz planda gizlidir ve rol denetimlidir; böylece bir kuruluş yöneticisi onu kimin göreceğini denetler.

## Yapılandırmanın kilidini açma

Konsol makineleri, depoları ve diğer kaynakları şifreli [yapılandırma deposundan](/tr/docs/config-storage) okur ve tarayıcıda çözer.

- **Kilitliyken** komut kataloğu ve her form gezilebilir.
- **Kilit açıkken** komutlar çalışır ve seçiciler yapılandırmadan dolar. Bir kilit açma anahtarı veya kurtarma koduyla kilidi açın.

Tek bir kilit açma, açık her sekmeye hizmet eder ve yeniden yükleme kilidi açık tutar. Gizli değerler maskeli görünür ve bir seferde bir değer 2 dakika boyunca gösterilir. Yapılandırma, istek üzerine, oturum kapatıldığında veya üyenin seçtiği boşta kalma süresinden sonra (5 dakika ile 4 saat arası, varsayılan 30 dakika) kilitlenir; bu süre kuruluş tarafından sınırlanır. Bir ekip birden fazla yapılandırma tuttuğunda konsol ekibin varsayılanını açar. Bkz. [Ekip başına yapılandırmalar](/tr/docs/config-storage#configs-per-team).

## Komut çalıştırma

1. Komutu katalogda ya da komut paletiyle (Cmd-K veya Ctrl-K) bulun.
2. Formu doldurun. Seçiciler makineleri, depoları, veri depolarını, depolamaları, kümeleri, bulut sağlayıcılarını ve yedekleme stratejilerini listeler ve elle yazılan bir değer de kabul edilir.
3. **Çalıştır** öğesine tıklayın. Komut ve hizmetin o komut için açtığı yapılandırma bölümlerinin anahtarları komut hizmetine şifreli olarak gider ve çıktı geri akar. [Barındırılan komut hizmetinin neyi açtığına ve ne kadar süreyle açtığına](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) bakın.
4. Formda gösterilen eşdeğer CLI komut satırını bir terminale veya betiğe kopyalayın.

Seçiciler bağımlı olarak filtrelenir: bir makine seçmek depo seçicisini ona daraltır ve bir başvuru oluşturucu `name:tag@machine` biçimini oluşturur. Bazı seçiciler, örneğin bir makinedeki konteynerler için, bir komutu canlı çalıştırır.

`config set` veya `machine add` gibi, yapılandırmayı değiştiren birçok komut da komut hizmetinde çalışır. Hizmet değişikliği geri döndürür; tarayıcı onu denetleyip kaydeder. `config edit` gibi orada çalışamayan komutlar, değişikliğin şifrelenip push edildiği, konsolun yapılandırma düzenleyicisine gider. Hangi komutların uzaktan çalıştığı için bkz. [Vekil ve Yürütücü](/tr/docs/proxy-and-executor).

## Onaylar

Tehlikeli bir komut, bir makinedeki veya depodaki veriyi değiştirir ya da siler ve bir onay gerektirir.

- **Güvenli mod (varsayılan).** Konsol tam komutu gösterir ve onay anahtarına bir dokunuş ister; bu yalnızca o komut için bir kez geçerlidir.
- **Riskli izin.** Kuruluş etkinleştirdiğinde bir üye onu 15 dakika ile 8 saat arasında açar. Bir başlık bitiş zamanını gösterir ve yapılandırma kilitlendiğinde erken biter.
- **Kapsam dışı.** Grand depolar ve tüm depo silmeleri, Riskli izin açıkken de sorar; Riskli izin, bir yapay zekânın önerdiği komutları kapsamaz. Yapay zekâ bazı adımlardan önce size sorar, diğer adımlar ise soru sorulmadan çalışabilir.

Varsayılan olarak kilit açma passkey'i aynı zamanda onaylar. Bkz. [Kilit açma anahtarları ve onay anahtarları](/tr/docs/config-storage#unlock-keys-and-approval-keys).

## Makine ekleme

Komut servisi yalnızca kayıtlı ana makine kimliği olan makinelere bağlanır. Yeni bir makine için konsol parmak izini gösterir ve bir yönetici bunu bir kez onaylar. Değişen bir ana makine anahtarı, bir yönetici yenisini onaylayana kadar reddedilir.

## Gezinme

- **Kaynak sayfaları** makineleri, depoları ve işleri, eylem olarak eklenmiş komutlarla listeler.
- **Çalıştırma geçmişi** geçmiş çalıştırmaları oturum başına saklar; çıktıyı incelemek ve aynı parametrelerle yeniden çalıştırmak için.

## İlgili sayfalar

- [Yapılandırma Depolama](/tr/docs/config-storage)
- [Vekil ve Yürütücü](/tr/docs/proxy-and-executor)
- [Güvenlik Modeli](/tr/docs/security-model)
