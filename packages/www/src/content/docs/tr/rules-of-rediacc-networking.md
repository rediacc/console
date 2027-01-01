---
title: "Ağ Kuralları"
description: "Bir Rediacc deposunun içindeki servis adresleri, servis adları, rotalar, bağlantı noktası yönlendirme ve depolama."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: tr
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Ağ Kuralları

Her deponun kendi Docker daemon'u ve kendi özel adres aralığı vardır ve her servis ondan bir adres alır. Bu kurallar, servislerin birbirini nasıl bulduğunu, dışarıdan trafiğin onlara nasıl ulaştığını ve verilerinin nerede durduğunu anlatır.

## Adresler ve yalıtım

- **Servis başına bir adres.** Servisler `0.0.0.0` veya `localhost` adresine bağlanır ve her biri yine de kendi adresinde yer alır. `${SERVICE_IP}` adresine bağlanmak hâlâ çalışır ama gerekli değildir.
- **Sağlık denetimleri** `localhost` veya `${SERVICE_IP}` kullanabilir.
- **Depolar arasında bağlantı noktası çakışmaları olmaz.**
- **Depolar birbirine ulaşamaz.** Deponun kendi aralığı dışındaki adreslere yapılan bağlantılar engellenir. Fork'lar da hesaba katılır: bir fork'un üst deponun adreslerine yaptığı bağlantılar fork'un kendi servislerine ulaşır; böylece fork kendi veri kopyasını okur ve üst deponunkini asla okumaz.
- **Düz `docker run` ağsızdır.** Depo daemon'u köprü ağını devre dışı bırakır; bu yüzden elle başlatılan bir konteynerin ağ erişimi yoktur. `renet compose` kullanın ya da tek seferlik bir konteynere `--network host` verin.

## Servis adları

Servisler birbirine compose servis adıyla, örneğin `db` veya `redis` ile bağlanır. Her ad, depo içinde doğru adrese çözülür. Docker'ın kendi DNS adları ana makine ağında çalışmaz.

`${DB_IP}` veya ham adresleri dosyalarda ya da veritabanlarında saklamayın. Bir fork üst deponun adreslerini yönlendirir, ancak yalnızca bir kuşak: bir fork'un fork'u yine hiçbir yere varmayan adresleri tutar. Adlar her zaman doğru çözülür.

## Rotalar

Compose servis adı, rota URL'sinin ilk parçasıdır.

| Depo | URL |
|------------|-----|
| Asıl | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Cloudflare token'ı varsa fork'lar üst deponun joker sertifikasını kullanır ve yeni sertifika gerektirmez. Token yoksa bir fork'un her adresi [kendi sertifikasını](/tr/docs/networking-tls) alır. Özel alan adları Traefik etiketlerini kullanır ve asıl depoya aittir; bu yüzden fork dostu değildir. Alan adı ve TLS kurulumu [Genel Trafik Kurulumu](/tr/docs/setup-infrastructure) sayfasındadır.

HTTP dışı bağlantı noktalarını etiketlerle yönlendirin:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Depolama

- Docker'ın depoladığı her şey, imajlar, adlandırılmış birimler ve konteyner katmanları dahil, şifreli deponun içinde durur. Depoyla birlikte yedeklenir ve fork'lanır.
- Açıklık için `${REDIACC_WORKING_DIR}` altındaki bind mount'lar önerilir. Adlandırılmış birimler de güvenlidir.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Anlık görüntüler, bind mount ile bağlanmış veri dahil tüm depoyu yakalar.
- Veri deposu sabit boyutlu bir havuzdur. `rdc machine status <machine> --system` boş alanı gösterir. Büyütmek için bkz. [Veri deposunu büyütme](/tr/docs/setup-datastore#grow-a-datastore).

## İlgili sayfalar

- [Rediacc Kuralları](/tr/docs/rules-of-rediacc)
- [Ağ İletişimi](/tr/docs/networking)
- [Servisler](/tr/docs/services)
