---
title: "Compose Dosyalarını Taşıma"
description: "Bir docker-compose.yml dosyasını Rediacc deposuna uyarlayın: ana makine ağı, servis adları ve otomatik bağlama."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: tr
sourceHash: "fe55625706381a04"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# Compose Dosyalarını Taşıma

Her depo kendi Docker daemon'unu çalıştırır ve servisleri, her biri benzersiz bir loopback adresiyle ana makine ağ ad alanını paylaşır. Sıradan Docker için yazılmış bir compose dosyası, `renet compose` altında çalışmadan önce birkaç silme gerektirir. Hiçbir şey eklenmesi gerekmez.

## Öncesi ve sonrası

Geleneksel dosya:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

Depo dosyası:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## Neler değişir

1. **`ports:` eşlemelerini kaldırın.** Ana makine ağı bunları yok sayar. Bir servisi HTTP üzerinden açmak için `rediacc.service_port` etiketini ekleyin. TCP ve UDP yönlendirmesi `rediacc.tcp_ports` ve `rediacc.udp_ports` kullanır.
2. **`network_mode`'u kaldırın.** `renet compose` her servise ana makine ağını ayarlar.
3. **Yeniden başlatma politikalarını koruyun.** Otomatik olarak işlenirler ve durmuş konteynerler bir bekçi tarafından kurtarılır.
4. **Servis adıyla bağlanın.** Her servis adı, depo içinde doğru adrese çözülür; örneğin `postgres` veya `redis`. Bağlantı dizelerindeki, özellikle veritabanlarında veya yapılandırma dosyalarında saklananlardaki ham IP'ler fork yalıtımını bozar. Adlar her fork'ta doğru çözülür.
5. **Bağlamaya dokunmayın.** Bir servis `0.0.0.0` veya `localhost` üzerinde dinleyebilir; çekirdek bağlamayı servisin kendi loopback adresine yönlendirir. Depolar arasında bağlantı noktası çakışmaları olmaz.

Bir servisin adresi ayrıca `{SERVICE}_IP` olarak da bulunur: büyük harfli servis adı, tireler alt çizgiyle değiştirilmiş. `listmonk-app` servisi `LISTMONK_APP_IP` olur. Ona açıkça bağlanmak isteğe bağlıdır.

## Engellenen ayarlar

`privileged: true`, `pid: host`, `ipc: host` ve sistem yollarına ana makine bind mount'ları reddedilir. Yukarıdaki bağlantı noktası etiketleri dışında `rediacc.*` etiketleri ayarlamayın; çünkü geri kalanı otomatik olarak enjekte edilir.

## Sonucu denetleme

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Bir servis yanlış davranırsa, `docker compose` ile değil `renet compose` ile başladığını doğrulayın.

## İlgili sayfalar

- [Taşıma Rehberi](/en/docs/migration)
- Adres ataması için [Servisler](/en/docs/services-networking)
- Rotalar ve alan adları için [Ağ İletişimi](/en/docs/networking)
- [Rediacc Kuralları](/en/docs/rules-of-rediacc)
