---
title: Vekil ve Yürütücü
description: Tarayıcı ve ince istemci komutlarının, kimliğini kanıtlayan ve yalnızca her komutun ihtiyaç duyduğunu gören bir komut servisi üzerinden nasıl çalıştığı
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: tr
sourceHash: "4fcfedce94f27ac6"
sourceCommit: "a084c802ff374ed7b66ac79a1a6bf0f82657d717"
---

# Vekil ve Yürütücü

Varsayılan olarak `rdc`, operatörün makinesinde yapılandırması ve SSH anahtarlarıyla çalışır ve sunuculara doğrudan bağlanır. Vekil modeli bunu ikiye böler: bir ince istemci ve işi yürüten bir **komut servisi** (yürütücü). [Web konsolunun](/en/docs/web-console) Run düğmesi ve CLI'ın `--proxy` bayrağı ince istemcilerdir ve aynı protokolü konuşur.

## Komut niyeti

İnce istemci, komutun tanımlayıcısını (CLI sözleşmesindeki yolu, örneğin `repo up`) ve parametrelerini gönderir. Komut servisi komutu aynı sözleşmede çözer ve kendi SSH bağlantısı üzerinden çalıştırır. Çıktı istemciye akıtılır.

Komut servisi, `rdc serve` ile sunucu olarak başlatılan CLI'dır ve iki yerleşimden birindedir:

- **`--mode daemon`**, organizasyonun denetlediği bir ana makinede çalışır ve herhangi bir CLI gibi kaydolur (bkz. [Kayıt ve eşitleme](/en/docs/config-storage-sync)). SSH organizasyonun ağından asla çıkmaz ve hiçbir Rediacc sistemi gizli değer görmez. `REDIACC_TOKEN` değerinin bir sahip veya yöneticinin oluşturduğu, `proxy:exec` ve `audit:write` kapsamlı bir hesap token'ına ayarlanması gerekir ve `--host` başka bir şey belirtmedikçe `127.0.0.1` üzerinde dinler. Loopback olmayan bir adres, `--tls-cert` ve `--tls-key` verilmedikçe reddedilir. Bunlar verildiğinde daemon HTTPS sunar, böylece bearer token'lar ağ üzerinden hiçbir zaman düz metin olarak geçmez.
- **`--mode container`**, bölge başına barındırılan, organizasyon anahtarlı bir konteynerde çalışır. Yapılandırma anahtarı tutmaz ve yalnızca her komutun ihtiyaç duyduğunu alır.

## Barındırılan oturumlar

Barındırılan komut servisi organizasyon anahtarını asla almaz.

1. **Kanıtlanmış kimlik.** Servis oturum teklifini imzalar ve tarayıcı veya CLI imzayı istemciye gömülü anahtarlara karşı denetler. Yeniden yazılmış bir teklif denetimi geçemez ve ona hiçbir şey gönderilmez.
2. **Bağlı oturum.** Bir oturum, organizasyon ve hedef için gönderilen malzeme başka birinde açılmaz.
3. **Komut başına malzeme.** Her komut için istemci komutu, onayını ve yalnızca ihtiyaç duyduğu gizli değerleri, örneğin hedef makinenin adresini ve SSH anahtarını gönderir. Servis bunları komut bitince bırakır.
4. **Mühürlü çıktı.** Çıktı şifrelenmiş döner; bu yüzden hesap sunucusu ve uç yalnızca şifreli veri taşır.
5. **Limitler.** Bir oturum 30 dakika boşta kalınca, en fazla 8 saat sonra ve yapılandırma tarayıcıda kilitlendiğinde sona erer.

Bir oturum tek bir grant'e ve tek bir ekibe aittir. İki ekipte olan bir kullanıcı, iki yapılandırmalı iki oturum alır ve bir ekibin yapılandırması diğerine asla sunulmaz. Bir grant, son kullanımından itibaren 30 dakika geçerlidir. Yürütücü bir oturumu artık tanımadığında (`EXECUTOR_SESSION_UNKNOWN`, örneğin yeniden başlatmadan sonra), CLI yeni bir oturum açar ve komutu bir kez yeniden çalıştırır.

Tehlikeli komutlar, üyenin onay anahtarıyla tam olarak o komut için imzalanmış bir onay taşır ve servis her onayı bir kez çalıştırır. Zamanlanmış rutinler ve ajan grant'leri gibi gözetimsiz işler yalnızca kendisi için onaylanan makineleri ve depoları alır. Bir yapılandırmadaki ana makineye özgü çalışma zamanı verisi servise asla ulaşmaz.

## Yapılandırma değişiklikleri

`repo create`, `repo fork` veya `repo delete` gibi yapılandırmayı değiştiren bir komut, bir makineye dokunmadan önce değişikliği yapılandırma deposuna kaydeder. Barındırılan hizmet bunu grant'in kendi yazma erişimiyle ve üyenin ekibinin değiştirebileceği kapsamda gönderir, başka bir cihazdan gelen eşzamanlı değişiklik ise birleştirilip yeniden denenir. Değişiklik kaydedilemezse komut, herhangi bir makine işine başlamadan durur ve `CONFIG_WRITE_UNAVAILABLE` veya `CONFIG_WRITE_FAILED` bildirir. Böylece yapılandırma girdisi olmayan hiçbir birim ya da fork oluşmaz. Zaman aşımı veya kopan bir akış, işi hâlâ çalışıyor olabilecek bir deponun girdisini asla silmez. Değiştiren bir komut, denetim olayı iletilemediğinde ayrıca `AUDIT_UNAVAILABLE` ile başarısız olur.

## Vekil üzerinden neler çalışabilir

Sözleşmedeki her komut bir `proxyCapable` bayrağı taşır ve komut servisi, istemcinin ne gönderdiğinden bağımsız olarak onu uygular.

| Komut türü | Vekil destekli |
|---|:---:|
| Makine düzlemi, etkileşimsiz (dağıtım, yedek, durum, günlükler) | Evet |
| Yapılandırma düzlemi (web konsolu bunları yapılandırma düzenleyicisine yönlendirir) | Hayır |
| Etkileşimli (terminaller, VS Code oturumları) | Hayır, TTY yok |
| `rdc repo sync` gibi istemci tarafı aktarımlar | Hayır, yürütücünün istemcinin dosyalarına erişimi yok |

Web konsolu, bir komutun Run düğmesi alıp almayacağına karar vermek için aynı bayrağı okur.

## Bilinen makineler ve erişim

Komut servisi, kayıtlı ana makine kimliği olmayan bir makineyi reddeder (`SSH_HOST_KEY_UNPINNED`). Onu `rdc machine scan-keys <machine>` ile bir kez kaydedin ya da parmak izini web konsolunda onaylayın. Makine geçişleri, kaynak adresi kısıtlamaları ve hataları [Erişim ve makine geçişleri](/en/docs/proxy-and-executor-access) sayfasındadır.

## İşler

Her makine düzlemi komutu makinede bir iş olarak çalışır; bu yüzden kopan bir bağlantı işi asla durdurmaz. Kısa işler sonuçlarını aynı istekte döndürür, daha uzunlar ise yoklanacak veya beklenecek bir iş kimliği döndürür. Bkz. [İşler, biletler ve yoklama](/en/docs/proxy-and-executor-jobs).

## İlgili sayfalar

- [Web Konsolu](/en/docs/web-console)
- [Yapılandırma Depolama](/en/docs/config-storage)
- [Güvenlik Modeli](/en/docs/security-model)
