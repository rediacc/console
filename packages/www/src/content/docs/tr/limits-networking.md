---
title: Bağlantı Noktaları, Rotalar ve Sertifikalar
description: Rediacc'ın hangi bağlantı noktalarını açtığı, daha fazlasının nasıl açılacağı ve HTTPS rotası ile sertifika limitleri.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: tr
sourceHash: "773739ef8badfe13"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Bağlantı Noktaları, Rotalar ve Sertifikalar

Bir makine, `rdc machine infra set <machine> --public-ipv4 <ip>` ile bir genel IP yapılandırılana kadar hiçbir bağlantı noktası açmaz. Sonrasında küçük, sabit bir küme açıktır ve geri kalan her şey istenene kadar kapalı kalır.

## Varsayılan olarak açık bağlantı noktaları

| Bağlantı noktası | Protokol | Amaç |
|---|---|---|
| 80 | TCP | HTTP, Traefik tarafından işlenir |
| 443 | TCP | HTTPS, Traefik tarafından işlenir |
| 10000-10010 | TCP | Rediacc tarafından yönetilen TCP yönlendirmesi için aralık |

80 ve 443 numaralı bağlantı noktaları ham TCP bağlantı noktalarından farklıdır. Ters vekil sunucu her isteği açık bir yönlendirme tablosuna karşı denetler. Yapılandırılmış servisi olmayan bir alan adı için gelen istek 404 alır ve uygulama koduna asla ulaşmaz.

## Başka bir bağlantı noktası açma

Veritabanı, önbellek, mesaj aracısı, DNS ve posta bağlantı noktaları varsayılan olarak kapalıdır. Tek bir servisten bir bağlantı noktası açmak için compose dosyasında etiketler ekleyin:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Bir makinedeki her servis için bir bağlantı noktası açmak için:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Veritabanı veya önbellek bağlantı noktalarını dışarıya açmaktan kaçının. Web servisleri otomatik HTTPS rotaları kullanır ve depolama servisleri iç kalır.

## HTTPS rotaları ve sertifikalar

`rediacc.service_port` etiketli her servis otomatik olarak bir HTTPS rotası alır. Rota sayısı yalnızca deponun 61 servislik üst sınırıyla sınırlıdır.

Joker sertifikalar, depo başına ilk dağıtımda Let's Encrypt üzerinden, DNS-01 sınamasıyla düzenlenir. Let's Encrypt, kayıtlı alan adı başına haftada 50 sertifikaya izin verir. Her depo bir joker sertifika aldığından, bir hafta içinde tek bir alan adı altında 50 veya daha fazla depo oluşturmak üst sınıra ulaşır. Fork'lar üst deponun sertifikasını yeniden kullanır ve kotadan hiçbirini kullanmaz.

## İlgili sayfalar

- [Ağ İletişimi](/tr/docs/networking)
- [Sınırlar ve Kotalar](/tr/docs/limits)
