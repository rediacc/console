---
title: "Sunucu Başvurusu"
description: "Depo dosyalarının nerede olduğu, depoları hangi arka plan servislerinin çalışır tuttuğu ve bir Rediacc sunucusundaki günlük görevler."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: tr
sourceHash: "8a22892414c7dfef"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---


# Sunucu Başvurusu

Bu sayfa, bir görev günlük `rdc` komutlarından fazlasını gerektirdiğinde bir Rediacc sunucusunun neler sunduğunu anlatır: depo dosyaları nerededir, depoları ne çalışır tutar ve yaygın görevler nasıl yapılır. İşin çoğu bir iş istasyonundan `rdc` ile yapılır. Genel tasarım için bkz. [Mimari](/tr/docs/architecture), Rediacc'ın iki parçası için [CLI ve sunucu ajanı](/tr/docs/cli-and-server-agent).

## Dizin düzeni

Veri deposu, makinedeki tüm depoları varsayılan olarak `/mnt/rediacc` konumunda tutar. Bir deponun dosyaları yalnızca depo bağlıyken okunabilir ve `rdc term connect my-app` ile açılan bir kabuk doğrudan deponun içinde başlar. Her servisin kendi dizini vardır:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Docker imajları, birimleri ve konteyner verileri de deponun içinde saklanır; böylece depoyla birlikte şifrelenir ve yedeklerde ve fork'larda depoyla birlikte taşınır.

## Systemd servisleri

Rediacc ajanı makinede arka plan servisleri olarak çalışır ve normal işleyişte ilgi gerektirmez. Bu servisler:

- Bağlı her depo için yalıtılmış bir Docker daemon'u çalıştırır.
- Ters vekil sunucunun rotalarını çalışan konteynerlerle eşitler.
- Otomatik başlatılan depoları açılışta bağlar ve birkaç dakikada bir, düşen otomatik başlatma depolarını yeniden başlatır.

`rdc machine status server-1` bunları gösterir, `rdc machine health server-1` ise çalışmayan bir servisi bildirir. Bir yükseltmeden sonra `rdc machine restart-services server-1` servisleri yeni sürüme geçirir. Bkz. [Açılışta otomatik başlatma](/tr/docs/services-autostart).

## Yaygın görevler

### Bir konteynerde komut çalıştırma

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Yapılandırma değişikliğinden sonra servisleri yeniden oluşturma

İş istasyonundan `rdc repo up` komutunu yeniden çalıştırın:

```bash
rdc repo up my-app
```

Değişen konteynerler yeniden oluşturulur. Bir depo kabuğunda, `docker-compose.yml` dosyasını içeren dizinden çalıştırılan `renet compose -- up -d` aynı işi tek bir servis için yapar.

### Bir konteyneri hangi daemon'un çalıştırdığını bulma

```bash
rdc machine status server-1
```

Rapor her depoyu konteynerleriyle birlikte listeler. `rdc repo status my-app` raporu tek bir depoya daraltır.

### Depo oluşturma ve başlatma

1. Oluşturun. Depolar varsayılan olarak şifrelidir:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Depoya `docker-compose.yml` ve bir `Rediaccfile` ekleyin.
3. Başlatın:

   ```bash
   rdc repo up my-app
   ```

## İpuçları

- Compose'u `docker-compose.yml` dosyasını tutan dizinden çalıştırın.
- Dağıtımdan sonra bir servisin `.rediacc.json` içindeki adres yuvasını asla değiştirmeyin.
- Artık kalan kaynakları bulmak için ara sıra `rdc machine prune server-1 --dry-run` çalıştırın.
- Riskli değişikliklerden önce bir yedek anlık görüntüsü alın (`rdc backup snapshot`).
- Bir deponun parolasını kaybetmek verisini kaybetmek demektir.

## İlgili sayfalar

- [Sunucu Başvurusu: komutlar](/tr/docs/server-reference-commands)
- [Sunucu Başvurusu: depolama](/tr/docs/server-reference-storage)
- [Ağ İletişimi](/tr/docs/networking)
- [Hub](/tr/docs/hub)
