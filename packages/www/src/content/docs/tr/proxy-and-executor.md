---
title: Vekil ve Yürütücü
description: Tarayıcı ve ince istemci komutlarının, kendisine herhangi bir şey gönderilmeden önce kimliğini kanıtlayan bir komut servisi üzerinden nasıl çalıştığı
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: tr
sourceHash: "fdd407b762b26c62"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Vekil ve Yürütücü

Varsayılan olarak `rdc`, operatörün makinesinde yapılandırması ve SSH anahtarlarıyla çalışır ve sunuculara doğrudan bağlanır. Vekil modeli bunu ikiye böler: bir ince istemci ve işi yürüten bir **komut servisi** (yürütücü). [Web konsolunun](/tr/docs/web-console) Run düğmesi ve CLI'ın `--proxy` bayrağı ince istemcilerdir ve aynı protokolü konuşur.

## Komut niyeti

İnce istemci, komutun tanımlayıcısını (CLI sözleşmesindeki yolu, örneğin `repo up`) ve parametrelerini gönderir. Komut servisi komutu aynı sözleşmede çözer ve kendi SSH bağlantısı üzerinden çalıştırır. Çıktı istemciye akıtılır.

Komut servisi, `rdc serve` ile sunucu olarak başlatılan CLI'dır ve iki yerleşimden birindedir:

- **`--mode daemon`**, kuruluşun denetlediği bir ana makinede çalışır ve herhangi bir CLI gibi kaydolur (bkz. [Kayıt ve eşitleme](/tr/docs/config-storage-sync)). SSH kuruluşun ağından asla çıkmaz ve hiçbir Rediacc sistemi gizli değer görmez. `REDIACC_TOKEN` değerinin bir sahip veya yöneticinin oluşturduğu, `proxy:exec` ve `audit:write` kapsamlı bir hesap token'ına ayarlanması gerekir ve `--host` başka bir şey belirtmedikçe `127.0.0.1` üzerinde dinler. Loopback olmayan bir adres, `--tls-cert` ve `--tls-key` verilmedikçe reddedilir. Bunlar verildiğinde daemon HTTPS sunar, böylece bearer token'lar ağ üzerinden hiçbir zaman düz metin olarak geçmez.
- **`--mode container`**, Rediacc'ın her bölgede barındırdığı ve her kuruluş için ayrı olan bir konteynerde çalışır. Yapılandırma anahtarı saklamaz. Çalışırken yapılandırmanın bölümlerini çalışma belleğinde açar: [neyi açtığı ve ne kadar süreyle](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Barındırılan oturumlar

Barındırılan komut servisi kuruluş anahtarını asla almaz.

1. **Kanıtlanmış kimlik.** Servis oturum teklifini imzalar ve tarayıcı veya CLI imzayı istemciye gömülü anahtarlara karşı denetler. Yeniden yazılmış bir teklif denetimi geçemez ve ona hiçbir şey gönderilmez.
2. **Bağlı oturum.** Bir oturum, kuruluş ve hedef için gönderilen malzeme başka birinde açılmaz.
3. **Yapılandırmanın bölümleri için anahtarlar.** Her komut için istemci komutu, onayını ve hizmetin o komut için açtığı yapılandırma bölümlerinin anahtarlarını gönderir. Hizmet bu bölümleri komut sona erene kadar tutar. Yapay zekâ sohbetinin, zamanlanmış çalıştırmaların ve uzak MCP'nin [kendi kuralları](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) vardır.
4. **Mühürlü çıktı.** Çıktı şifrelenmiş döner; bu yüzden hesap sunucusu ve uç yalnızca şifreli veri taşır.
5. **Limitler.** Bir oturum 30 dakika boşta kalınca, en fazla 8 saat sonra ve yapılandırma tarayıcıda kilitlendiğinde sona erer.

Bir oturum tek bir grant'e ve tek bir ekibe aittir. İki ekipte olan bir kullanıcı, iki yapılandırmalı iki oturum alır ve bir ekibin yapılandırması diğerine asla sunulmaz. Bir grant, son kullanımından itibaren 30 dakika geçerlidir. Yürütücü bir oturumu artık tanımadığında (`EXECUTOR_SESSION_UNKNOWN`, örneğin yeniden başlatmadan sonra), CLI yeni bir oturum açar ve komutu bir kez yeniden çalıştırır.

Tehlikeli komutlar, üyenin onay anahtarıyla tam olarak o komut için imzalanmış bir onay taşır ve servis her onayı bir kez çalıştırır. Zamanlanmış rutinler ve ajan grant'leri gibi gözetimsiz işler kendisi için onaylanan makineleri ve depoları, yapılandırmanın SSH anahtarı, ayarları ve durum bölümüyle birlikte alır.

## Yapılandırma değişiklikleri

`repo create` veya `repo fork` gibi yapılandırmaya bir depo ekleyen bir komut, bir makineye dokunmadan önce değişikliği yapılandırma deposuna kaydeder. `repo delete` ise önce makinede çalışır, yapılandırmayı sonra değiştirir. Bu değişiklik kaydedilemezse girdi kalır; `--proxy` olmadan çalıştırılan ikinci bir `rdc repo delete` bunu çözer. Barındırılan hizmet, bir yapılandırmayı kaydedebilecek hiçbir anahtar tutmaz. Değişikliği geri döndürür; tarayıcı veya `rdc` onu, üyenin ekibinin değiştirebileceği kapsamda denetleyip kaydeder. Başka bir cihazdan gelen eşzamanlı değişiklik birleştirilip yeniden denenir. Uzak MCP üzerinden yapılan bir değişiklik, bir kişi tarayıcıda onaylayana kadar mühürlü olarak bekler. Yeni bir depo kaydedilemezse komut, herhangi bir makine işine başlamadan durur ve `CONFIG_WRITE_UNAVAILABLE` veya `CONFIG_WRITE_FAILED` bildirir. Böylece yapılandırma girdisi olmayan hiçbir birim ya da fork oluşmaz. Zaman aşımı veya kopan bir akış, işi hâlâ çalışıyor olabilecek bir deponun girdisini asla silmez. Değiştiren bir komut, denetim olayı iletilemediğinde ayrıca `AUDIT_UNAVAILABLE` ile başarısız olur.

## Vekil üzerinden neler çalışabilir

Sözleşmedeki her komut bir `proxyCapable` bayrağı taşır ve komut servisi, istemcinin ne gönderdiğinden bağımsız olarak onu uygular.

| Komut türü | Vekil destekli |
|---|:---:|
| Makine düzlemi, etkileşimsiz (dağıtım, yedek, durum, günlükler) | Evet |
| Yapılandırma düzlemi, sözleşmede uzaktan kullanım için işaretli (`config show`, `config set`, `machine add` gibi) | Evet |
| Yapılandırma düzlemi, işaretsiz (`config edit` gibi; web konsolu bunları yapılandırma düzenleyicisine gönderir) | Hayır |
| Etkileşimli (terminaller, VS Code oturumları) | Hayır, TTY yok |
| `rdc repo sync` gibi istemci tarafı aktarımlar | Hayır, yürütücünün istemcinin dosyalarına erişimi yok |

Web konsolu, bir komutun Run düğmesi alıp almayacağına karar vermek için aynı bayrağı okur.

## `--proxy` ile passkey onayı

Bir komut passkey gerektirdiğinde, örneğin özgün bir uygulamada değişiklik yapılırken, `rdc --proxy` onay sayfasının bağlantısını, bir QR kodu ve bir eşleşme kodu yazdırıp bekler. Sayfada aynı eşleşme kodu gösterilir; onaylamadan önce ikisi karşılaştırılır. Onay tam olarak bu komut için geçerlidir ve komut ardından bir kez çalışır. Soru soran bir komut hiçbir şeyi değiştirmeden sona erer. Evet yanıtı, kendi onayı olan yeni bir çalıştırma başlatır. Bazı komutlar bu yolla onaylanamaz ve reddedilir; küme veya veri deposu komutları gibi sunucu adı vermeyenler ile `rdc repo migrate` bunlardandır. Bir yapay zekâ ajanından veya terminali olmayan bir betikten onay istenmez.

## Bilinen makineler ve erişim

Komut servisi, kayıtlı ana makine kimliği olmayan bir makineyi reddeder (`SSH_HOST_KEY_UNPINNED`). Onu `rdc machine scan-keys <machine>` ile bir kez kaydedin ya da parmak izini web konsolunda onaylayın. Makine geçişleri, kaynak adresi kısıtlamaları ve hataları [Erişim ve makine geçişleri](/tr/docs/proxy-and-executor-access) sayfasındadır.

## İşler

Her makine düzlemi komutu makinede bir iş olarak çalışır; bu yüzden kopan bir bağlantı işi asla durdurmaz. Kısa işler sonuçlarını aynı istekte döndürür, daha uzunlar ise yoklanacak veya beklenecek bir iş kimliği döndürür. Bkz. [İşler, biletler ve yoklama](/tr/docs/proxy-and-executor-jobs).

## İlgili sayfalar

- [Web Konsolu](/tr/docs/web-console)
- [Yapılandırma Depolama](/tr/docs/config-storage)
- [Güvenlik Modeli](/tr/docs/security-model)
