---
title: "Servis ağ iletişimi"
description: "Servislerin loopback IP'lerini nasıl aldığı, konteynerlerin birbirine adla nasıl ulaştığı ve yeniden başlatma politikalarının nasıl davrandığı."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: tr
sourceHash: "3e717c7f0501abc7"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Servis ağ iletişimi

Her depo, `127.x.x.x` aralığında 64 loopback adresinden oluşan kendi alt ağını alır ve her servis onun içinde benzersiz bir adrese bağlanır. Farklı depolardaki servisler çakışma olmadan aynı bağlantı noktalarını kullanabilir. Servislerin ters vekil sunucu üzerinden nasıl açıldığı için bkz. [Ağ İletişimi](/en/docs/networking).

## Servis haritası

Depo kökündeki `.rediacc.json`, her servis adını bir **yuvaya** eşler ve her yuva alt ağdaki bir adrestir:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Dosyanın elle yazılması gerekmez. `rdc repo up`, bir Rediaccfile içeren her dizini bir compose dosyası (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` veya `compose.yaml`) için tarar, yeni servisleri bir sonraki boş yuvaya ekler ve sonucu kaydeder.

Bir servisin adresi, deponun alt ağı içinde `slot + 2`'dir. İlk iki adres ve sonuncusu ayrılmıştır; bu yüzden bir depo en fazla 61 servis tutar (0 ile 60 arası yuvalar). `2816` ağ kimliği için taban `127.0.11.0` adresidir:

| Servis | Yuva | Adres |
|---|---|---|
| api | 0 | `127.0.11.2` |
| postgres | 1 | `127.0.11.3` |
| redis | 2 | `127.0.11.4` |

Her adres Rediaccfile'a `{SERVICE}_IP` olarak aktarılır; ad büyük harfle ve tireler alt çizgiye çevrilmiş olarak: `listmonk-app`, `LISTMONK_APP_IP` olur.

## Servisleri compose'da kullanma

`renet compose` her servise ana makine ağını ayarlar. `network_mode: host` değerini elle eklemeyin. Bir servis `0.0.0.0` veya `localhost` adresine bağlanabilir ve yine de kendi adresinde yer alır. Başka bir servise bağlanmak için, fork'lar dahil doğru adrese çözülen **servis adını** kullanın.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

Veritabanlarında veya yapılandırma dosyalarında saklanan bağlantı dizelerine `${POSTGRES_IP}` koymayın. Bu, ham bir IP'yi içine işler, fork yalıtımını bozar ve doğrulamada başarısız olur.

Fork'lar, üst deponun alt alan adı altında `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` rotalarını alır. Özel alan adları fork'lar için atlanır.

## Yeniden başlatma politikaları

`restart: always`, `unless-stopped` ve `on-failure` compose'da bırakmak için güvenlidir. Rediacc, çalışan konteynerlerde bunları `restart: no` ile değiştirir; böylece Docker'ın kendi yeniden başlatması, kontrol noktası ve geri yükleme sırasında bir konteyneri bayat bir durumdan sürdüremez. Özgün değer `.rediacc.json` içinde `services.<name>.restart_policy` altında saklanır ve makine düzeyindeki bir bekçi durmuş konteynerleri ona göre yeniden başlatır.

- Bekçi, `docker stop` çalıştırmış bir operatörle çatışmamak için bir durdurmadan sonra 30 saniye bekler.
- `on-failure` yalnızca sıfırdan farklı bir çıkıştan sonra yeniden başlatır. Temiz bir durdurma (çıkış 0) başarısızlık değildir ve durmuş kalır.
- Soğuk bir yedek için bilerek durdurulan konteynerler, politikalarından bağımsız olarak sonrasında yeniden başlatılır.
- `docker inspect` her zaman `no` gösterir. `.rediacc.json` içindeki kayıtlı politika gerçek niyettir.
- Eski kalmış kayıtlı bir politika, konteyneri yeniden oluşturan `rdc repo up` yeniden çalıştırılarak düzeltilir.

## Köprü ağı kapalıdır

Bir deponun Docker daemon'unun köprü ağı yoktur. Bir depo kabuğundaki düz bir `docker run <image>` başlar, ancak konteynerin yalnızca bir loopback arayüzü vardır; DNS ve giden erişim yoktur, çünkü aksi hâlde depolar arasındaki loopback yalıtımı atlanırdı. Servisler için `renet compose` kullanın. Anlık hata ayıklama için `--network host` verin:

```bash
docker run --rm --network host -it ubuntu bash
```

## İlgili sayfalar

- [Servisler](/en/docs/services)
- [Ağ İletişimi](/en/docs/networking)
- [Yedekleme ve geri yükleme](/en/docs/backup-restore)
