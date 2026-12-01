---
title: Web Konsolu
description: rdc CLI'nin tamamını tarayıcıdan formlar, kaynak seçiciler, onaylar ve çalıştırma geçmişiyle kullanın
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: tr
sourceHash: "4b1ca8c6ba7c7344"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Web Konsolu

Web konsolu, `rdc` CLI'nin tamamı için bir tarayıcı arayüzüdür. Her CLI komutu konsolda bir form, doğrulama, kaynak seçiciler ve bir Çalıştır düğmesiyle görünür. Konsol CLI sözleşmesinden üretilir; CLI'de bulunan her komut konsolda da vardır ve yeni komutlar kendiliğinden eklenir.

Web portalında `/account/console` adresinde bulunur.

## Kullanılabilirlik

Web konsolu ücretli bir özelliktir. Ücretli planlara dahildir, Community planında gizlidir. Erişim ayrıca role bağlıdır; kimin göreceğine kuruluş yöneticisi karar verir.

## Yapılandırma depolamayla ilişkisi

Konsol kaynakları (makineler, depolar vb.) şifreli yapılandırma deposundan okur ve yalnızca tarayıcıda çözer.

- **Kilitliyken** komutların tüm kataloğu, her komutun formu ve parametreleri gezilebilir durumdadır.
- **Komut çalıştırmak ve seçicileri kullanmak için** yapılandırma önce bir kilit açma anahtarıyla açılır: PRF destekli bir passkey ya da kurtarma kodu (bkz. [Yapılandırma Depolama](/tr/docs/config-storage)).

Kuruluş anahtarı tarayıcının arka plandaki tek bir worker'ında kalır ve dışa aktarılamaz. Tek bir kilit açma, açık tüm sekmelere yeter ve sayfa yenilendiğinde kilit açık kalır. Gizli bilgiler maskeli görünür; aynı anda yalnızca bir değer 2 dakika boyunca gösterilir. Yapılandırma istek üzerine, oturum kapatıldığında ya da üyenin seçtiği boşta kalma süresi (5 dakikadan 4 saate, varsayılan 30) dolduğunda kilitlenir; bu süre kuruluşun belirlediği üst sınırla sınırlıdır.

## Kaynak seçiciler

Kilit açıldıktan sonra komut formlarındaki serbest metin alanlarının yerini, çözülmüş yapılandırmadan beslenen seçiciler alır: makineler, depolar, datastore'lar, depolama alanları, kümeler, bulut sağlayıcılar ve yedekleme stratejileri. Bazı seçiciler bir komut çalıştırılarak canlı çözülür; örneğin bir makinedeki konteynerler ya da bir datastore'daki snapshot'lar.

Seçiciler birbirine bağlı filtrelenir: bir makine seçmek, depo seçicisini o makineyle sınırlar. Depo referansları için bir ref oluşturucu, tek tek seçimlerden `name:tag@machine` biçimini tam olarak derler. Seçiciler kısıt değil, ipucudur; elle yazılan değer de kabul edilir.

## Komutları çalıştırma

Çalıştır düğmesi komutu, yalnızca o komutun ihtiyaç duyduğu gizli bilgilerle birlikte, uçtan uca mühürlü olarak komut servisine gönderir. Servis komutu çalıştırır, çıktıyı mühürlü olarak akıtır ve komut bittiğinde gizli bilgileri unutur. Bunun nasıl işlediği ve hangi komutların bu yolla çalıştığı için [Proxy ve Executor](/tr/docs/proxy-and-executor) sayfasına bakın.

Yalnızca yapılandırmayı düzenleyen komutlar (örneğin makine girdisi oluşturmak) hiç uzaktan çalışmaz. Konsol bunları yerleşik yapılandırma düzenleyicisine yönlendirir; değişiklik orada diğer yapılandırma düzenlemeleri gibi şifrelenir ve gönderilir.

Her form, eşdeğer CLI komut satırını da gösterir; böylece konsolda hazırlanan her şey doğrudan bir terminale veya betiğe kopyalanabilir.

## Onaylar

Bir makinedeki ya da depodaki verileri değiştiren veya silen tehlikeli bir komut onay ister.

- **Güvenli mod (varsayılan).** Konsol komutun tamamını gösterir ve onay anahtarıyla tek dokunuş ister. Onay tam olarak o komutu kapsar ve yalnızca bir kez geçerlidir.
- **Dangerously allow.** Kuruluş etkinleştirdiğinde üye bunu 15 dakika ile 8 saat arasında açar. Tehlikeli komutlar o sürede dokunuşsuz çalışır, her sayfada bitiş saatini gösteren bir şerit durur ve yapılandırma kilitlenirse mod erken biter.
- **Her zaman sorar.** Grand depolar, tüm depoyu silme işlemleri ve bir yapay zekânın önerdiği her komut, her modda onay ister.

Onay anahtarı herhangi bir passkey olabilir; varsayılan olarak kilit açan passkey onay da verir. Bkz. [Yapılandırma Depolama](/tr/docs/config-storage#unlock-keys-and-approval-keys).

## Makineler ve ana makine kimliği

Komut servisi yalnızca ana makine kimliği kayıtlı olan makinelere bağlanır. Yeni bir makineyi bir yönetici bir kez kaydeder: konsol makinenin ana makine anahtarını tarar ve parmak izini gösterir, yönetici de onaylar. Ana makine anahtarı değişen bir makine, yönetici yenisini onaylayana kadar reddedilir.

## Konsolda yolunuzu bulma

- **Kaynak sayfaları**: makineler, depolar ve işler için birer liste ve ayrıntı sayfası vardır; ilgili komutlar eylem olarak bu sayfalara eklenir.
- **Komut paleti**: Cmd-K (Ctrl-K) ile adıyla herhangi bir komuta veya kaynağa atlanır.
- **Çalıştırma geçmişi**: önceki çalıştırmalar oturum başına saklanır; çıktıyı incelemek ve aynı parametrelerle yeniden çalıştırmak için kullanılır.

## İlgili Sayfalar

- [Yapılandırma Depolama](/tr/docs/config-storage), şifreli yapılandırma deposunu kurma ve kilidini açma
- [Proxy ve Executor](/tr/docs/proxy-and-executor), Çalıştır düğmesinin arkasındaki yürütme modeli
- [Güvenlik Modeli](/tr/docs/security-model), onaylar, komut servisi ve tarayıcının neyi koruduğu
