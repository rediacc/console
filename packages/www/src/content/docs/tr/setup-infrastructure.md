---
title: "Genel Trafik Kurulumu"
description: "Bir makine için temel alan adını, genel adresleri ve TLS iletişim kişisini ayarlayın, ardından vekil sunucu yapılandırmasını push edin."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: tr
sourceHash: "3458c86c13ab5afb"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Genel Trafik Kurulumu

Depoları internette sunan bir makine bir temel alan adına, genel adreslerine ve bir TLS iletişim kişisine ihtiyaç duyar. Bu altyapı ayarları yapılandırmada saklanır ve tek bir push, trafiği depo servislerine yönlendiren ters vekil sunucuyu dağıtır.

## Bir makineyi yapılandırma

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Seçenek | Kapsam | Açıklama |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Makine | Genel IPv4 adresi |
| `--public-ipv6 <ip>` | Makine | Genel IPv6 adresi |
| `--base-domain <domain>` | Makine | Uygulamalar için temel alan adı |
| `--cert-email <email>` | Yapılandırma | Let's Encrypt'in sertifikalar için aldığı adres. Sona erme bildirimi göndermez |
| `--cf-dns-token <token>` | Yapılandırma | Sertifika sınaması için Cloudflare DNS API token'ı |
| `--tcp-ports <ports>` | Makine | Yönlendirilecek ek TCP bağlantı noktaları, virgülle ayrılmış (`25,143,993`) |
| `--udp-ports <ports>` | Makine | Yönlendirilecek ek UDP bağlantı noktaları (`53`) |

Makine kapsamlı seçenekler tek bir makineye uygulanır. Yapılandırma kapsamlı seçenekler (`--cert-email`, `--cf-dns-token`) bir kez ayarlanır ve yapılandırmadaki her makine tarafından paylaşılır. Vekil sunucu giriş noktaları yalnızca yapılandırılmış adres aileleri için vardır.

Sonucu gözden geçirin:

```bash
rdc machine infra show server-1
```

## Yapılandırmayı push etme

```bash
rdc machine infra push server-1
```

Push, eşleşen Rediacc ajanını dağıtır, ters vekil sunucuyu ve servislerini yapılandırır ve bir DNS token'ı ayarlıysa makine için Cloudflare DNS kayıtlarını (`server-1.example.com` ve `*.server-1.example.com`) oluşturur. Eksik kayıtlar oluşturulur, değişen adresler güncellenir ve doğru kayıtlara dokunulmaz. Token olmadan DNS bir uyarıyla atlanır.

Depo başına joker kayıtlar `rdc repo up` tarafından oluşturulur.

## Sonucu denetleme

1. Saklanan ayarları doğrulamak için `rdc machine infra show server-1` çalıştırın.
2. Servisi `rediacc.service_port` etiketi taşıyan bir depoyu dağıtın.
3. Dağıtımın sonunda `rdc repo up` tarafından yazdırılan URL'yi açın.

Yeni rotalar bir dağıtımdan birkaç saniye sonra etkinleşir.

## Makineler arasında sertifika paylaşma

Sertifikalar yapılandırmada önbelleğe alınır. `rdc machine infra tls push <machine>` önbelleği bir makineye kopyalar, `tls pull` ondan indirir ve `tls status` önbellekteki envanteri listeler. Sertifika akışı için bkz. [Ağ İletişimi](/tr/docs/networking).

## İlgili sayfalar

- Etiketler, yönlendirme ve DNS kayıtları için [Ağ İletişimi](/tr/docs/networking)
- Temel kurulum için [Makine Kurulumu](/tr/docs/setup)
- Altyapıyı otomatik yapılandırabilen [Bulut Sağlama](/tr/docs/setup-cloud-provisioning)
