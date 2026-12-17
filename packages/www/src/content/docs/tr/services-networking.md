---
title: "Servis ağ iletişimi"
description: "Servislerin kendi IP adreslerini nasıl aldığı, konteynerlerin birbirine adla nasıl ulaştığı ve yeniden başlatma politikalarının nasıl davrandığı."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: tr
sourceHash: "3cc17f5ccb1ce400"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Servis ağ iletişimi

Her depo kendi özel adres aralığını alır ve her servis bu aralıkta kendi adresini alır. Farklı depolardaki servisler çakışma olmadan aynı bağlantı noktalarını kullanabilir ve birbirine ulaşamaz. Servislerin ters vekil sunucu üzerinden nasıl açıldığı için bkz. [Ağ İletişimi](/en/docs/networking).

## Servis haritası

Depo kökündeki `.rediacc.json`, her servis adını bir **yuvaya** eşler ve her yuva deponun aralığındaki bir adrestir:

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

Bir depo en fazla 61 servis tutar (0 ile 60 arası yuvalar). Bir yuva, depo var olduğu sürece adresini korur; bu yüzden dağıtımdan sonra yuva atamalarını değiştirmeyin.

Her adres Rediaccfile'a `{SERVICE}_IP` olarak aktarılır; ad büyük harfle ve tireler alt çizgiye çevrilmiş olarak: `listmonk-app`, `LISTMONK_APP_IP` olur.

## Servisleri compose'da kullanma

Bir Rediaccfile'ın servisleri başlatmak için kullandığı komut olan `renet compose`, her servise ana makine ağını ayarlar. `network_mode: host` değerini elle eklemeyin. Bir servis `0.0.0.0` veya `localhost` adresine bağlanabilir ve yine de kendi adresinde yer alır. Başka bir servise bağlanmak için, fork'lar dahil doğru adrese çözülen **servis adını** kullanın.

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

Bir deponun Docker daemon'unun köprü ağı yoktur. Bir depo kabuğundaki düz bir `docker run <image>` başlar, ancak konteynerin DNS'i ve giden erişimi yoktur, çünkü aksi hâlde depolar arasındaki yalıtımı atlamış olurdu. Servisler için `renet compose` kullanın. Anlık hata ayıklama için `--network host` verin:

```bash
docker run --rm --network host -it ubuntu bash
```

## İlgili sayfalar

- [Servisler](/en/docs/services)
- [Ağ İletişimi](/en/docs/networking)
- [Yedekleme ve geri yükleme](/en/docs/backup-restore)
