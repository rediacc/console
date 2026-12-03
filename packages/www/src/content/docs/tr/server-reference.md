---
title: "Sunucu Başvurusu"
description: "Doğrudan bir Rediacc sunucusunda çalışmak için dizin düzeni, systemd servisleri ve günlük iş akışları."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: tr
sourceHash: "2c30e5a8e1477481"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Sunucu Başvurusu

Bu sayfa, bir Rediacc sunucusunun SSH üzerinden nasıl göründüğünü anlatır: dosyalar nerede durur, hangi servisler çalışır ve yaygın görevler nasıl yapılır. İşin çoğu bir iş istasyonundan `rdc` ile yapılır. Doğrudan sunucu erişimi hata ayıklama içindir. Mimari için bkz. [Mimari](/en/docs/architecture), iki aracın farkı için [rdc vs renet](/en/docs/rdc-vs-renet).

## Dizin düzeni

```
/mnt/rediacc/                          main datastore
├── repositories/{uuid}                encrypted disk images (LUKS)
├── mounts/{uuid}/                     decrypted repository
│   ├── .rediacc.json                  service to IP slot mapping
│   ├── .rediacc/docker/               Docker daemon data
│   └── {service}/                     docker-compose.yml, Rediaccfile, data/
└── immovable/                         read-only shared content

/opt/rediacc/proxy/                    reverse proxy configuration and certificates
/run/rediacc/net-{id}/docker-{id}.sock per-repository Docker socket
```

`{id}`, `renet list repositories` tarafından gösterilen deponun ağ kimliğidir.

## Systemd servisleri

Her deponun şu birimleri vardır:

| Birim | Amaç |
|---|---|
| `rediacc-docker-{id}.service` ve `.socket` | Yalıtılmış Docker daemon'u ve soketi |
| `rediacc-loopback-{id}.service` | Loopback IP takma adları |
| `rediacc-k3s-{id}.service` | Küme düğümü (yalnızca küme ana makineleri) |

Tüm depolar tarafından paylaşılanlar:

| Birim | Amaç |
|---|---|
| `rediacc-router.service` | Rota keşfi |
| `rediacc-autostart.service` | Depoları açılışta bağlar |
| `rediacc-autostart-reconcile.timer` | Birkaç dakikada bir, düşen otomatik başlatma depolarını yeniden başlatır |

## Yaygın görevler

Tüm `renet` komutları root gerektirir. `renet compose` ve `renet docker`, iletilen argümanlardan önce `--` gerektirir.

### Bir konteynerde komut çalıştırma

```bash
sudo renet docker --network-id {id} -- exec -it {container} bash
```

### Yapılandırma değişikliğinden sonra servisleri yeniden oluşturma

`docker-compose.yml` dosyasını içeren dizinden çalıştırın:

```bash
sudo renet compose -- up -d
```

Değişen konteynerler yeniden oluşturulur.

### Bir konteyneri hangi daemon'un çalıştırdığını bulma

```bash
renet list containers
```

Aynı Docker soketine `DOCKER_HOST=unix:///run/rediacc/net-{id}/docker-{id}.sock docker ps` ile doğrudan da ulaşılabilir.

### Depo oluşturma ve başlatma

1. Oluşturun. Depolar varsayılan olarak şifrelidir:

   ```bash
   sudo renet repository create --name {uuid} --network-id {id} --size 2G
   ```

2. Bağlama noktasına `docker-compose.yml`, `Rediaccfile` ve `.rediacc.json` ekleyin.
3. Başlatın:

   ```bash
   sudo renet repository up --name {uuid} --network-id {id} --password-stdin
   ```

## İpuçları

- Compose'u `docker-compose.yml` dosyasını tutan dizinden çalıştırın.
- Dağıtımdan sonra `.rediacc.json` yuva atamalarını asla değiştirmeyin.
- Eski `/var/run/` yolları değil, `/run/rediacc/...` soket yollarını kullanın.
- Yetim ağları ve IP'leri bulmak için ara sıra `renet prune --dry-run` çalıştırın.
- Riskli değişikliklerden önce bir yedek anlık görüntüsü alın (`rdc backup snapshot`).
- Bir deponun parolasını kaybetmek verisini kaybetmek demektir.

## İlgili sayfalar

- [Sunucu Başvurusu: komutlar](/en/docs/server-reference-commands)
- [Sunucu Başvurusu: depolama](/en/docs/server-reference-storage)
- [Ağ İletişimi](/en/docs/networking)
- [Hub](/en/docs/hub)
