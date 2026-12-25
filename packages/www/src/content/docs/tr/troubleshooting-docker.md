---
title: "Sorun Giderme: Docker"
description: "Yanlış Docker daemon'undaki konteynerleri, ağı olmayan konteynerleri ve bir Rediacc ajanı yükseltmesinden sonra başarısız olan bir depo daemon'unu düzeltin."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: tr
sourceHash: "baaa161ad9ff5978"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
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

Bir depo kabuğunda düz `docker run` ile başlatılan bir konteynerin yönlendirilebilir ağı yoktur; bu yüzden `apt update`, `pip install` ve `curl` DNS'te başarısız olur. Bu kasıtlıdır: depolar birbirinden yalıtılmıştır ve `renet compose` ile başlatılan servisler kendi adreslerini alır. Tek seferlik bir konteyner için `--network host` ekleyin:

```bash
docker run --rm --network host -it ubuntu bash
```

Üretim servisleri için bir Rediaccfile kullanın ([Servisler](/en/docs/services)).

## Daemon bir Rediacc ajanı yükseltmesinden sonra başarısız oluyor

Deponun Docker yapılandırması her başlatmada yeniden oluşturulur; bu yüzden taşıma gerekmez. Depo daemon'larını, her seferinde bir depo olmak üzere, kurulu sürümle yeniden başlatın. Bu işlem her deponun konteynerlerini yeniden başlatır:

```bash
rdc machine restart-services server-1 --include-docker
```

Bir depo hâlâ başarısız oluyorsa onu durdurup başlatın, ardından makinenin bulgularını okuyun:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## İlgili sayfalar

- [Sorun Giderme](/en/docs/troubleshooting)
- [Servisler](/en/docs/services)
