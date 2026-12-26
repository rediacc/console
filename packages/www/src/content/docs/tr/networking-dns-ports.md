---
title: "DNS ve Bağlantı Noktaları"
description: "Bir makine için DNS kayıtları oluşturun ve posta, veritabanları ve diğer HTTP dışı servisler için TCP ve UDP bağlantı noktalarını yönlendirin."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: tr
sourceHash: "0a67d9157e3a0917"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# DNS ve Bağlantı Noktaları

HTTP ve HTTPS trafiği ana makine adına göre yönlendirilir; bu yüzden DNS makineye işaret etmelidir. Diğer protokoller, makine başına kaydedilen TCP veya UDP giriş noktalarını kullanır. Bu sayfa ikisini de kapsar.

## DNS kayıtları

`--cf-dns-token` yapılandırılmışsa `rdc machine infra push` makine kayıtlarını Cloudflare'da oluşturur ve `rdc repo up` depo başına joker kaydı oluşturur. IP değiştiğinde mevcut kayıtlar güncellenir.

| Kayıt | Oluşturan | Hizmet verdiği |
|---|---|---|
| `server-1.example.com` ve `*.server-1.example.com` | `rdc machine infra push` | Özel alan adı rotaları |
| `*.marketing.server-1.example.com` | `rdc repo up` | Bir deponun otomatik rotaları |

`rediacc.domain=erp` gibi etiketlerin ihtiyaç duyduğu temel alan adı joker kaydı `*.example.com` her zaman elle oluşturulur.

Cloudflare olmadan aynı kayıtları elle A (IPv4) ve AAAA (IPv6) olarak oluşturun. Her makine, kendi IP'sine işaret eden kendi kayıtlarını alır.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## TCP ve UDP bağlantı noktalarını yönlendirme

1. Bağlantı noktalarını kaydedin, ardından push yapın:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Her bağlantı noktası `tcp-<port>` veya `udp-<port>` adlı bir giriş noktası olur. Listede her değişiklikten sonra yeniden push yapın.

2. `traefik.tcp.*` veya `traefik.udp.*` etiketleri ekleyin:

   ```yaml
   labels:
     - "traefik.enable=true"
     # Plain SMTP: no SNI, match any host
     - "traefik.tcp.routers.mail-smtp.entrypoints=tcp-25"
     - "traefik.tcp.routers.mail-smtp.rule=HostSNI(`*`)"
     - "traefik.tcp.routers.mail-smtp.service=mail-smtp"
     - "traefik.tcp.services.mail-smtp.loadbalancer.server.port=25"
     # IMAPS: TLS passthrough, the application terminates TLS
     - "traefik.tcp.routers.mail-imaps.entrypoints=tcp-993"
     - "traefik.tcp.routers.mail-imaps.rule=HostSNI(`mail.example.com`)"
     - "traefik.tcp.routers.mail-imaps.tls.passthrough=true"
     - "traefik.tcp.routers.mail-imaps.service=mail-imaps"
     - "traefik.tcp.services.mail-imaps.loadbalancer.server.port=993"
   ```

``HostSNI(`*`)``, SNI göndermeyen protokoller için her ana makine adıyla eşleşir. `tls.passthrough=true`, ham TLS bağlantısını şifresi çözülmeden iletir.

Bir veritabanını internete açmak bir risktir. Onu iç tutup uygulama üzerinden bağlanmayı tercih edin.

## Önceden yapılandırılmış bağlantı noktaları

Bu giriş noktaları `--tcp-ports` olmadan da vardır. IPv4 giriş noktaları için `--public-ipv4`, IPv6 giriş noktaları için `--public-ipv6` gerekir.

| Bağlantı noktası | Kullanım |
|---|---|
| 80, 443 | HTTP (HTTPS'e yönlendirir) ve HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Otomatik tahsis için dinamik aralık |

## İlgili sayfalar

- [Ağ İletişimi](/tr/docs/networking)
- [Yönlendirme etiketleri](/tr/docs/networking-labels)
- [TLS sertifikaları](/tr/docs/networking-tls)
