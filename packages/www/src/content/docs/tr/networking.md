---
title: "Ağ İletişimi"
description: "Yalıtılmış depolardaki servislerin nasıl erişilebilir olduğu: çekirdek ağ yalıtımı, ters vekil sunucu, otomatik rotalar ve uygulamalı bir dağıtım."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: tr
sourceHash: "fc64105ce4d0a360"
sourceCommit: "ee7c0947f5b215a3c314a58358e6260795c50bbb"
---

# Ağ İletişimi

Her depo, kendi loopback IP aralığına sahip kendi yalıtılmış Docker daemon'unda çalışır. Makinedeki bir ters vekil sunucu, çalışan konteynerleri etiketlerinden keşfeder ve TLS ile TCP/UDP yönlendirmesi dahil internet trafiğini onlara yönlendirir. Bu sayfa modeli ve eksiksiz bir dağıtımı kapsar. Ayrıntılar alt sayfalardadır.

Servislerin loopback IP'lerini nasıl aldığı ve `.rediacc.json` yuva sistemi için bkz. [Servisler](/en/docs/services-networking).

## Ağ yalıtımı

Yalıtım otomatiktir ve Linux çekirdeği 6.1 veya daha yenisini gerektirir.

- Servisler her zamanki gibi `0.0.0.0` veya `127.0.0.1` adresine bağlanır. Çekirdek adresi servisin atanan loopback IP'sine yeniden yazar.
- Deponun kendi `/26` aralığı dışındaki bir loopback IP'ye bağlantı engellenir; bu yüzden bir depo başkasına ulaşamaz. Tek istisna fork'lardır: üst deponun aralığına yönelik bağlantıları fork'un kendi servislerine yönlendirilir (bkz. [Sınırlar](/en/docs/limits)).

## Yönlendirme nasıl çalışır

Her makinede iki bileşen çalışır. Rota sunucusu tüm depo daemon'larındaki konteynerleri keşfeder ve etiketlerini okur. Traefik rota sunucusunu birkaç saniyede bir yoklar ve sonucu uygular: HTTP/HTTPS yönlendirmesi, TLS sonlandırma ve TCP/UDP yönlendirmesi.

`renet compose` ile başlatılan bir konteyner, elle vekil sunucu yapılandırması olmadan yönlendirilebilir olur. Bir makinede renet'i güncellemek rota sunucusunu kısa süreliğine yeniden başlatır. Bu sırada Traefik bilinen son yapılandırmasıyla hizmet vermeyi sürdürür; bu yüzden trafik kesilmez ve uygulama konteynerlerine dokunulmaz.

İki etiket katmanı yönlendirmeyi denetler:

- **`rediacc.*` etiketleri** otomatik enjekte edilir. Yalnızca bunları taşıyan bir konteyner `{service}.{repo}.{machine}.{baseDomain}` otomatik rotasını alır. Bir fork, üst deponun joker sertifikası altında `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` rotasını alır; bu yüzden bir fork yeni bir sertifika gerektirmez.
- **`traefik.*` etiketleri** özel alan adları, TLS ve giriş noktaları için compose dosyasında yazılır.

Her iki katman için bkz. [Yönlendirme etiketleri](/en/docs/networking-labels).

## Bir web uygulaması dağıtma

Bu, `app.example.com` adresinde TLS'li bir uygulama dağıtır. Veritabanı Traefik etiketi taşımaz ve iç kalır.

1. Makineyi bir kez yapılandırın ([Makine Kurulumu](/en/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email admin@example.com --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Bir `app.example.com` A kaydını makinenin genel IP'sine yönlendirin ([DNS ve bağlantı noktaları](/en/docs/networking-dns-ports)).
3. `docker-compose.yml` içindeki servise etiketler ekleyin:

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. Depoyu, `up()` işlevi `renet compose -- up -d` çalıştıran bir Rediaccfile'dan başlatın:

   ```bash
   rdc repo up my-app
   ```

Saniyeler içinde rota keşfedilir ve bir sertifika istenir; `https://app.example.com` canlıya geçer.

## Sorun giderme

Denetimleri makinede `renet proxy status`, `renet proxy routes` ve `renet proxy health` ile çalıştırın.

| Sorun | Neden | Çözüm |
|---|---|---|
| Servis rotalarda yok | Konteyner durmuş veya etiketler eksik | Konteyneri ve etiketlerini deponun daemon'unda denetleyin |
| Sertifika düzenlenmedi | DNS makineye işaret etmiyor veya Cloudflare token'ı geçersiz | DNS çözümlemesini ve token izinlerini doğrulayın |
| 502 Bad Gateway | Uygulama `loadbalancer.server.port` üzerinde dinlemiyor | Bağlantı noktasını uygulamayla eşleştirin |
| TCP bağlantı noktasına ulaşılamıyor | Bağlantı noktası kayıtlı değil | `rdc machine infra set <machine> --tcp-ports ...`, ardından `rdc machine infra push` çalıştırın |
| Aktarıcıya (STUN/TURN) ulaşılamıyor | Adresler başlangıçta önbelleğe alınmış | DNS veya IP değişikliklerinden sonra servisi yeniden oluşturun |

## İlgili sayfalar

- [Yönlendirme etiketleri](/en/docs/networking-labels)
- [TLS sertifikaları](/en/docs/networking-tls)
- [DNS ve bağlantı noktaları](/en/docs/networking-dns-ports)
- [Servisler](/en/docs/services)
- [Makine Kurulumu](/en/docs/setup)
