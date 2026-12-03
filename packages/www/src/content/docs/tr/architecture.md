---
title: Mimari
description: 'Rediacc nasıl çalışır: rdc ve renet ayrımı, depo başına yalıtılmış Docker daemon''ları ve durumun nerede durduğu'
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: tr
sourceHash: "1c3bbab113f92902"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Mimari

Rediacc, SSH üzerinden konuşan iki araçtır: operatörün iş istasyonunda `rdc` ve her sunucuda `renet`. Bu sayfa, işi nasıl paylaştıklarını, depoların nasıl yalıtıldığını ve yapılandırmanın nerede durduğunu kapsar.

## Tüm yığın

Trafik internetten bir ters vekil sunucu üzerinden, her biri şifreli depolamayla desteklenen yalıtılmış Docker daemon'larına akar.

![Full Stack Architecture](/img/arch-full-stack.svg)

Her depo kendi Docker daemon'una, loopback IP alt ağına (bir /26, 64 adres) ve LUKS ile şifrelenmiş BTRFS birimine sahiptir. Bir rota sunucusu tüm daemon'lardaki çalışan konteynerleri keşfeder ve yönlendirmeyi Traefik'e iletir.

## İki araç

![Two-Tool Architecture](/img/arch-two-tool.svg)

- **rdc** macOS, Linux veya Windows üzerinde çalışır. Yerel yapılandırmayı okur, sunuculara SSH ile bağlanır ve renet'i çağırır.
- **renet** sunucuda root yetkisiyle çalışır. Şifreli disk imajlarını, Docker daemon'larını, servis orkestrasyonunu ve ters vekil sunucuyu yönetir.

Her `rdc` komutu, sunucuda renet'i çalıştıran bir SSH çağrısına dönüşür; bu yüzden elle SSH ile bağlanmaya gerek yoktur. Hangi aracın kullanılacağına dair pratik kural için bkz. [rdc vs renet](/en/docs/rdc-vs-renet). Yerel bir test kümesi için bkz. [Deneysel VM'ler](/en/docs/experimental-vms).

## rediacc kullanıcısı

`rdc machine setup`, depo dosyalarına sahip olan ve Rediaccfile işlevlerini çalıştıran bir `rediacc` sistem kullanıcısı (UID 7111, kabuk `/sbin/nologin`) oluşturur. Kimse bu kullanıcıyla oturum açmaz. `rdc`, yapılandırılmış SSH kullanıcısı (örneğin `deploy`) olarak bağlanır ve renet depo işini `sudo` ile `rediacc` olarak çalıştırır.

1. SSH kullanıcısının `sudo` yetkisi olmalıdır.
2. Tüm depo verileri, onu hangi SSH kullanıcısı yönetirse yönetsin `rediacc`'a aittir.
3. Bir Rediaccfile'daki `up()` ve `down()`, `rediacc` olarak çalışır.

## Docker yalıtımı

Bir depo bağlandığında renet, onun için kendi soketi olan özel bir Docker daemon'u başlatır; soketin adı deponun ağ kimliğinden gelir:

```
/var/run/rediacc/net-2816/docker-2816.sock
```

- Farklı depoların konteynerleri birbirini göremez.
- Her deponun kendi imaj önbelleği, ağları ve birimleri vardır.
- Ana makinenin kendi Docker daemon'u varsa ayrı kalır.

Rediaccfile işlevlerinde `DOCKER_HOST` otomatik olarak doğru sokete ayarlanır. Daemon'un verisi, deponun şifreli bağlama noktasının içinde durur; bu yüzden ana makineden ve diğer depolardan yalıtılmıştır.

`rdc term connect <repo>` ile bir depoya giren yapay zeka ajanı aynı yalıtımı alır: kendi bağlama ad alanında, yalnızca o tek daemon'a kapsamlanmış, ayrıcalıksız bir `rediacc` oturumu. Önce fork iş akışı görev başına bir copy-on-write fork ekler; böylece ajan grand (üretim) bir depoya hiç dokunmaz. Bkz. [Yapay Zeka Ajanı Güvenliği ve Koruma Önlemleri](/en/docs/ai-agents-safety).

## Yapılandırma yapısı

Tüm CLI durumu, `~/.config/rediacc/` altında `rediacc.json` gibi tek bir JSON dosyasıdır. Varsayılan yapılandırma ilk kullanımda oluşturulur ve `rdc config init <name>` adlandırılmış bir yapılandırma oluşturur. Doğrudan SSH, harici bir servis gerektirmez. İsteğe bağlı [şifreli yapılandırma eşitlemesi](/en/docs/config-storage) aynı dosyayı ekip başına saklar. Alanlar, bölümler ve güvenli düzenleme [Yapılandırma yapısı](/en/docs/architecture-config) sayfasındadır.

## Daha fazla ayrıntı

- [Depolama ve şifreleme](/en/docs/architecture-storage), LUKS depoları, depolama arka uçları ve Kubernetes depoları
- [Yapılandırma yapısı](/en/docs/architecture-config), yapılandırma dosyası ve nasıl düzenleneceği

## İlgili sayfalar

- [rdc vs renet](/en/docs/rdc-vs-renet)
- [Sunucu Başvurusu](/en/docs/server-reference)
- [Güvenlik Modeli](/en/docs/security-model)
