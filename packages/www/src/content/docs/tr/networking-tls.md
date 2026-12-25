---
title: "TLS Sertifikaları"
description: "Otomatik Let's Encrypt sertifikaları, joker kapsamı, sertifikaları bir depoya dışa aktarma ve istemci önbelleğini eşitleme."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: tr
sourceHash: "e4f19b9d0ef98f0e"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# TLS Sertifikaları

Sertifikalar, Cloudflare DNS-01 sınamasıyla Let's Encrypt üzerinden otomatik düzenlenir. Kimlik bilgileri yapılandırma başına bir kez ayarlanır ve tüm makineler tarafından paylaşılır. Yenileme, sona ermeden yaklaşık 30 gün önce makinede işlem gerektirmeden gerçekleşir.

## Düzenlemeyi yapılandırma

1. Güvence altına alınacak alan adlarında `Zone:DNS:Edit` yetkisi olan bir Cloudflare API token'ı oluşturun.
2. Onu saklayın ve yapılandırmayı push edin:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email admin@example.com --cf-dns-token -
   rdc machine infra push server-1
   ```

Token olmadan joker sertifikalar düzenlenemez. HTTP çalışmaya devam eder, HTTPS çalışmaz.

## Her rotanın aldığı

- **Otomatik rotalar**, ilk `rdc repo up` sırasında istenen, depo başına `*.marketing.server-1.example.com` gibi bir joker kullanır.
- **Fork'lar** üst deponun jokerini yeniden kullanır ve yeni bir istek asla tetiklemez.
- **Özel alan adı rotaları** (`rediacc.domain`) makine düzeyinde bir joker, `*.server-1.example.com` kullanır.
- **`tls.certresolver=letsencrypt` olan rotalar**, rotanın ana makine adından eklenen joker adlar alır.

## Bir konteyner içinde sertifika kullanma

Bir posta sunucusu gibi sertifika dosyalarını kendisi okuyan bir servis, yönlendirilen konteynerindeki `rediacc.cert_export=true` etiketiyle katılır. Makine bu durumda, o deponun Traefik kurallarında adı geçen ana makineler için sertifikaları depo bağlama noktasına yazar:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Yalnızca bir deponun kendi ana makineleri dışa aktarılır; bu yüzden hiçbir depo başkasının sertifikasını alamaz. Dosyalar birkaç dakikada bir ve rotalar değiştikçe yenilenir. Dizini compose dosyasından salt okunur olarak bağlayın. `mail/` gibi bir alt dizindeki compose dosyası ona üst dizin üzerinden ulaşır:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

`data/tls/<domain>/` boş kalırsa üç şeyi denetleyin:

1. Yönlendirilen konteyner `rediacc.cert_export=true` taşıyor mu.
2. Alan adı Traefik `Host` veya `HostSNI` kurallarından birinde geçiyor mu ve düzenlenmiş bir sertifikası var mı.
3. Dışa aktarma kurulu. `rdc machine infra push <machine>` onu vekil sunucuyla birlikte kurar; şüpheniz varsa komutu yeniden çalıştırın.

## İstemci tarafı sertifika önbelleği

CLI, düzenlenen sertifikaların sıkıştırılmış bir kopyasını temel alan adına göre anahtarlanmış olarak yapılandırmada tutar. Birden fazla makinenin sertifikaları paylaşmasını sağlar ve çevrimdışı envanter olarak hizmet eder.

| Eylem | Komut |
|---|---|
| Bir makineden çekme | `rdc machine infra tls pull <machine>` |
| Bir makineye gönderme | `rdc machine infra tls push <machine>` |
| Durum denetlenirken çekme | `rdc machine status <machine> --sync-certs` |
| Önbelleği gösterme | `rdc machine infra tls status` |
| Eski girdileri kaldırma | `rdc config prune --certs-only` |

`rdc repo up`, temel alan adı için önbellekteki kopya 6 saatten eskiyse otomatik olarak çeker. `rdc machine infra push` önbelleği makineye gönderir ve sona erme tarihi daha uzun olan sertifika kazanır. Her çekme, eski otomatik rota girdilerini ve 7 günden uzun süre önce süresi dolmuş sertifikaları temizler.

## İlgili sayfalar

- [Ağ İletişimi](/en/docs/networking)
- [Yönlendirme etiketleri](/en/docs/networking-labels)
- [DNS ve bağlantı noktaları](/en/docs/networking-dns-ports)
- [Makine Kurulumu](/en/docs/setup#infrastructure-configuration)
