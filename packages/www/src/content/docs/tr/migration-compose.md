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
sourceHash: "c83e1490d45712ec"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Compose Dosyalarını Taşıma

Her depo kendi Docker daemon'unu çalıştırır ve servislerinin her biri kendi adresini alır. Sıradan Docker için yazılmış bir compose dosyası, servisleri başlatan Rediacc ajanı komutu `renet compose` altında çalışmadan önce birkaç silme gerektirir. Hiçbir şey eklenmesi gerekmez.

`rdc repo import-check`, bir compose dosyasının gerektirdiği değişiklikleri, bir deponun uyguladığı kurallara göre denetleyip listeler. Bkz. [Önce uygulamayı denetleyin](/tr/docs/migration#check-the-app-first).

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
5. **Bağlamaya dokunmayın.** Bir servis `0.0.0.0` veya `localhost` üzerinde dinleyebilir ve yine de kendi adresinde yer alır. Depolar arasında bağlantı noktası çakışmaları olmaz.

Bir servisin adresi ayrıca `{SERVICE}_IP` olarak da bulunur: büyük harfli servis adı, tireler alt çizgiyle değiştirilmiş. `listmonk-app` servisi `LISTMONK_APP_IP` olur. Ona açıkça bağlanmak isteğe bağlıdır.

## Engellenen ayarlar

`privileged: true`, `pid: host`, `ipc: host` ve sistem yollarına ana makine bind mount'ları reddedilir. `renet compose` komutunun enjekte ettiği etiketleri, örneğin `rediacc.service_ip` etiketini ayarlamayın. Elle ayarlanacak etiketler [Yönlendirme Etiketleri](/tr/docs/networking-labels) sayfasında listelenmiştir.

## Sonucu denetleme

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Bir servis yanlış davranırsa, `docker compose` ile değil `renet compose` ile başladığını doğrulayın.

## İlgili sayfalar

- [Taşıma Rehberi](/tr/docs/migration)
- Adres ataması için [Servisler](/tr/docs/services-networking)
- Rotalar ve alan adları için [Ağ İletişimi](/tr/docs/networking)
- [Rediacc Kuralları](/tr/docs/rules-of-rediacc)
