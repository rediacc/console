---
title: "Ağ Kuralları"
description: "Bir Rediacc deposunun içindeki loopback adresleri, servis adları, rotalar, bağlantı noktası yönlendirme ve depolama."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: tr
sourceHash: "a5bf5037c6c87a83"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Ağ Kuralları

Her deponun kendi Docker daemon'u ve kendi loopback adres bloğu vardır ve her servis ondan bir adres alır. Bu kurallar, servislerin birbirini nasıl bulduğunu, dışarıdan trafiğin onlara nasıl ulaştığını ve verilerinin nerede durduğunu anlatır.

## Adresler ve yalıtım

- **Servis başına bir adres.** Servisler `0.0.0.0` veya `localhost` adresine bağlanır ve çekirdek bağlamayı servisin kendi adresine yönlendirir. `${SERVICE_IP}` adresine bağlanmak hâlâ çalışır ama gerekli değildir.
- **Sağlık denetimleri** `localhost` veya `${SERVICE_IP}` kullanabilir.
- **Depolar arasında bağlantı noktası çakışmaları olmaz.**
- **Depolar birbirine ulaşamaz.** Çekirdek, deponun kendi aralığı dışındaki adreslere bağlantıları engeller. Tek istisna, üst deponun aralığına yönelik bağlantıları fork'un kendi servislerine yönlendirilen fork'tur; böylece kendi veri kopyasını okur ve üst deponunkini asla okumaz.
- **Düz `docker run` ağsızdır.** Depo daemon'u köprü ağını devre dışı bırakır; bu yüzden elle başlatılan bir konteynerin yalnızca loopback'i vardır. `renet compose` kullanın ya da tek seferlik bir konteynere `--network host` verin.

## Servis adları

Servisler birbirine compose servis adıyla, örneğin `db` veya `redis` ile bağlanır. Her ad, depo içinde doğru adrese çözülür. Docker'ın kendi DNS adları ana makine ağında çalışmaz.

`${DB_IP}` veya ham adresleri dosyalarda ya da veritabanlarında saklamayın. Bir fork üst deponun adreslerini yönlendirir, ancak yalnızca bir kuşak: bir fork'un fork'u yine hiçbir yere varmayan adresleri tutar. Adlar her zaman doğru çözülür.

## Rotalar

Compose servis adı, rota URL'sinin ilk parçasıdır.

| Depo | URL |
|------------|-----|
| Asıl | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Fork'lar üst deponun joker sertifikasını yeniden kullanır; bu yüzden yeni sertifika gerektirmez. Özel alan adları Traefik etiketlerini kullanır ve asıl depoya aittir; bu yüzden fork dostu değildir. Alan adı ve TLS kurulumu [Genel Trafik Kurulumu](/en/docs/setup-infrastructure) sayfasındadır.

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
- Veri deposu sabit boyutlu bir havuzdur. `rdc machine status <machine> --system` boş alanı gösterir ve `rdc datastore resize` onu büyütür. Bkz. [Veri Depoları](/en/docs/setup-datastore).

## İlgili sayfalar

- [Rediacc Kuralları](/en/docs/rules-of-rediacc)
- [Ağ İletişimi](/en/docs/networking)
- [Servisler](/en/docs/services)
