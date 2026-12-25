---
title: Mimari
description: 'Rediacc her depoya ne sağlar: CLI ve sunucu ajanı, depo başına yalıtılmış bir Docker daemon''u ve şifreleme, ve yapılandırmanın nerede durduğu'
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: tr
sourceHash: "0044f3aacab2aaa9"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Mimari

Rediacc, SSH üzerinden konuşan iki parçadan oluşur: operatörün iş istasyonunda `rdc` CLI ve her sunucuda Rediacc ajanı. Bu sayfa, işi nasıl paylaştıklarını, her deponun hangi yalıtımı aldığını ve yapılandırmanın nerede durduğunu kapsar.

## Tüm yığın

Trafik internetten bir ters vekil sunucu üzerinden bir sunucudaki depolara akar. Her depo kendi başına yalıtılmış bir birimdir:

- **Kendi Docker daemon'u.** Konteynerler, imajlar, ağlar ve birimler tek bir depoya aittir.
- **Kendi özel ağ aralığı.** Her servis kendi adresini alır ve farklı depoların konteynerleri birbirine erişemez.
- **Kendi şifreleme anahtarı.** Depo, bekleyen veri olarak şifrelenir ve anahtar müşterinin yapılandırmasında tutulur.

Ters vekil sunucu (Traefik), tüm depolardaki çalışan konteynerleri keşfeder ve genel trafiği elle vekil sunucu yapılandırması gerekmeden onlara yönlendirir. Bkz. [Ağ](/en/docs/networking).

## İki araç

- **rdc** macOS, Linux veya Windows üzerinde çalışır. Yerel yapılandırmayı okur, sunuculara SSH ile bağlanır ve Rediacc ajanını yönetir.
- **Rediacc ajanı** sunucuda root yetkisiyle çalışır. Şifreli depoları, bunların Docker daemon'larını, servis orkestrasyonunu ve ters vekil sunucuyu yönetir. `rdc` onu kurar ve güncel tutar.

Her `rdc` komutu işini SSH üzerinden yapar; bu yüzden elle SSH ile bağlanmaya gerek yoktur. İki parçaya dair pratik kural için bkz. [CLI ve sunucu ajanı](/en/docs/cli-and-server-agent). Yerel bir test kümesi için bkz. [Deneysel VM'ler](/en/docs/experimental-vms).

## rediacc kullanıcısı

`rdc machine setup`, depo dosyalarına sahip olan ve Rediaccfile işlevlerini çalıştıran bir `rediacc` sistem kullanıcısı oluşturur. Kimse bu kullanıcıyla oturum açmaz. `rdc`, yapılandırılmış SSH kullanıcısı (örneğin `deploy`) olarak bağlanır ve depo işi `rediacc` olarak çalışır.

1. SSH kullanıcısının `sudo` yetkisi olmalıdır.
2. Tüm depo verileri, onu hangi SSH kullanıcısı yönetirse yönetsin `rediacc`'a aittir.
3. Bir Rediaccfile'daki `up()` ve `down()`, `rediacc` olarak çalışır.

## Docker yalıtımı

Bir depo başlatıldığında ona özel bir Docker daemon'u verilir:

- Farklı depoların konteynerleri birbirini göremez.
- Her deponun kendi imaj önbelleği, ağları ve birimleri vardır.
- Ana makinenin kendi Docker daemon'u varsa ayrı kalır.

Rediaccfile işlevleri ve depo kabukları, `DOCKER_HOST` önceden ayarlanmış olarak doğru daemon'a otomatik olarak ulaşır. Daemon'un verisi şifreli deponun içinde durur; bu yüzden ana makineden ve diğer depolardan yalıtılmıştır.

`rdc term connect <repo>` ile bir depoya giren yapay zekâ ajanı aynı yalıtımı alır: o depoyla ve onun tek daemon'uyla sınırlı, ayrıcalıksız bir `rediacc` oturumu. Önce fork iş akışı her göreve kendi fork'unu verir; böylece ajan grand (üretim) bir depoya hiç dokunmaz. Bkz. [Yapay Zekâ Ajanı Güvenliği ve Koruma Önlemleri](/en/docs/ai-agents-safety).

## Yapılandırma yapısı

Tüm CLI durumu, `~/.config/rediacc/` altında `rediacc.json` gibi tek bir JSON dosyasıdır. Varsayılan yapılandırma ilk kullanımda oluşturulur ve `rdc config init <name>` adlandırılmış bir yapılandırma oluşturur. Doğrudan SSH, harici bir servis gerektirmez. İsteğe bağlı [şifreli yapılandırma eşitlemesi](/tr/docs/config-storage) aynı dosyayı ekip başına saklar. Dosyanın bölümleri ve güvenli düzenleme [Yapılandırma yapısı](/tr/docs/architecture-config) sayfasındadır.

## Daha fazla ayrıntı

- [Depolama ve şifreleme](/en/docs/architecture-storage), şifreli depolar, depolama arka uçları ve Kubernetes depoları
- [Yapılandırma yapısı](/en/docs/architecture-config), yapılandırma dosyası ve nasıl düzenleneceği

## İlgili sayfalar

- [CLI ve sunucu ajanı](/en/docs/cli-and-server-agent)
- [Sunucu Başvurusu](/en/docs/server-reference)
- [Güvenlik Modeli](/en/docs/security-model)
