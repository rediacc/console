---
title: "Yönlendirme Etiketleri"
description: "Trafiği otomatik rediacc etiketleri, özel alan adları, Traefik etiketleri ve ara katmanlarla konteynerlere yönlendirin."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: tr
sourceHash: "9f0afa574613391c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Yönlendirme Etiketleri

`docker-compose.yml` içindeki Docker etiketleri, vekil sunucuya bir konteynere nasıl yönlendireceğini söyler. `rediacc.*` etiketleri otomatik olarak enjekte edilir; `traefik.*` etiketleri ise özel alan adları, TLS ve ara katmanlar için elle eklenir. Yönlendirme modeli için bkz. [Ağ İletişimi](/tr/docs/networking).

## Otomatik etiketler

`renet compose` bu etiketleri enjekte eder. Asla elle yazılmazlar.

| Etiket | Anlamı |
|---|---|
| `rediacc.service_name` | Servis kimliği |
| `rediacc.service_ip` | Atanan servis adresi |
| `rediacc.network_id` | Deponun ortamının tanımlayıcısı |
| `rediacc.repo_name` | Depo adı |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Servisin dinlediği bağlantı noktaları |

Yalnızca bu etiketleri taşıyan bir konteyner internetten erişilen bir rota almaz. Veritabanları ve önbellekler gibi iç servisler bu durumda kalmalıdır. Bir servise otomatik HTTPS rotası vermek için HTTP portuyla `rediacc.service_port` etiketini ekleyin.

## Tek etiketle özel alan adı

`rediacc.domain`, Traefik kuralları yazmadan bir alan adı belirler. Noktasız bir değer kısa bir addır ve makinenin temel alan adı eklenir. Noktalı bir değer olduğu gibi kullanılır.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Bir makine adı yapılandırılmışsa servis iki rota alır: `cloud.example.com` ve `cloud.server-1.example.com`.

## Traefik etiketleri

`traefik.enable=true`, vekil sunucuya otomatik bir rota yerine konteynerin kendi kurallarını kullanmasını söyler. Sözdizimi standart [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/) sözdizimidir.

| Etiket | Amaç |
|---|---|
| `traefik.http.routers.<name>.rule` | Yönlendirme kuralı, genellikle ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (IPv4 üzerinden HTTPS) ve `websecure-v6` (IPv6 üzerinden HTTPS) |
| `traefik.http.routers.<name>.tls.certresolver` | Otomatik sertifikalar için `letsencrypt` |
| `traefik.http.services.<name>.loadbalancer.server.port` | Uygulamanın konteyner içinde dinlediği bağlantı noktası |

`<name>`, bir rotanın etiketleri boyunca tutarlı olan herhangi bir tanımlayıcıdır.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Genel HTTPS rotaları için önce makine altyapısının yapılandırılması gerekir. Bkz. [TLS sertifikaları](/tr/docs/networking-tls) ve [DNS ve bağlantı noktaları](/tr/docs/networking-dns-ports).

## Ara katmanlar

Ara katmanlar istekleri ve yanıtları değiştirir. Birini etiketlerle tanımlayın ve yönlendiriciye bağlayın.

HSTS'yi etkinleştirme:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Büyük yüklemelere izin verme (burada 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Birden fazla ara katman virgülle zincirlenir: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Geri kalanı [Traefik ara katman başvurusunda](https://doc.traefik.io/traefik/middlewares/overview/) listelenir.

## İlgili sayfalar

- [Ağ İletişimi](/tr/docs/networking)
- [TLS sertifikaları](/tr/docs/networking-tls)
- [DNS ve bağlantı noktaları](/tr/docs/networking-dns-ports)
