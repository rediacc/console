---
title: "Sorun Giderme: Docker"
description: "Yanlış Docker daemon'undaki konteynerleri, ağı olmayan konteynerleri ve bir renet yükseltmesinden sonra başarısız olan bir depo daemon'unu düzeltin."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: tr
sourceHash: "5e8d35334da1d780"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Sorun Giderme: Docker

Her depo kendi Docker daemon'unu çalıştırır; ana makineden ve diğer depolardan yalıtılmıştır. Docker sürprizlerinin çoğu yanlış daemon ile konuşmaktan ya da bu yalıtımdan gelir.

## Docker komutları yanlış daemon'u kullanıyor

Her deponun kendi Docker daemon'u vardır. Docker komutlarını, doğru daemon'u seçen depo kabuğu üzerinden çalıştırın:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Ana makinenin kendi Docker'ında görünen konteynerler genellikle bir Rediaccfile'daki `sudo docker` çağrısından gelir. `sudo`, depo daemon'unu seçen ortamı düşürür ve Rediacc çağrıyı engeller. `sudo`'yu kaldırın: Rediaccfile işlevleri ihtiyaç duydukları ayrıcalıklarla zaten çalışır.

## `docker run` içinde ağ yok

Bir depo kabuğunda düz `docker run` ile başlatılan bir konteynerin yönlendirilebilir ağı yoktur; bu yüzden `apt update`, `pip install` ve `curl` DNS'te başarısız olur. Bu kasıtlıdır: depolar birbirinden yalıtılmıştır ve servisler `renet compose` üzerinden ana makine ağını kullanır. Tek seferlik bir konteyner için `--network host` ekleyin:

```bash
docker run --rm --network host -it ubuntu bash
```

Üretim servisleri için bir Rediaccfile kullanın ([Servisler](/en/docs/services)).

## Daemon bir renet yükseltmesinden sonra başarısız oluyor

Deponun Docker yapılandırması her başlatmada yeniden üretilir; bu yüzden taşıma gerekmez. Makinedeki daemon servisini yeniden başlatın ve hâlâ başarısız oluyorsa günlüğü okuyun:

```bash
sudo systemctl restart rediacc-docker-<network-id>
sudo journalctl -u rediacc-docker-<network-id> --no-pager -n 50
```

Ağ kimliği `rdc repo status my-app@server-1` çıktısında görünür.

## İlgili sayfalar

- [Sorun Giderme](/en/docs/troubleshooting)
- [Servisler](/en/docs/services)
