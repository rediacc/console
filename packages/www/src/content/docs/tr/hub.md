---
title: "Hub"
description: "Her kullanıcıya kendi Docker daemon'u olan, kimliği doğrulanmış ve yalıtılmış bir konteyner ortamı verin: isteğe bağlı başlatılır, boştayken kaldırılır, çalışma alanı ise kalır."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: tr
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub

Hub, OAuth2 ile oturum açmanın arkasında kullanıcı başına konteynerli ortamlar sağlar. Kullanıcılar tek bir URL açar, herhangi bir OAuth2 sağlayıcısıyla kimlik doğrular ve kişisel bir konteynere ulaşır. Konteynerler isteğe bağlı başlar, her kullanıcı yalıtılmış bir Docker daemon'u alır ve boştaki konteyner kaldırılır, çalışma alanı ise kalır.

Hub tamamen, bir deponun `docker-compose.yml` dosyasındaki tek bir servisin etiketleriyle yapılandırılır. Ana makinede bir servis olarak çalışır ve makineye, makinedeki Rediacc ajanının bir komutu olan `sudo renet hub install` ile kurulur.

## Nasıl çalışır

1. Bir kullanıcı `code.example.com` adresini ya da yapılandırılmış başka bir öneki açar.
2. Oturum çerezi yoksa Hub, OAuth2 sağlayıcısına yönlendirir.
3. Oturum açıldıktan sonra Hub kullanıcının konteynerini bulur. Yoksa özel bir Docker daemon'u oluşturur ve konteyneri başlatır.
4. İstekler o konteynere vekil edilir.
5. Boşta zaman aşımından sonra konteyner kaldırılır ve bellek boşaltmak için kullanıcının daemon'u durur. Çalışma alanı ve ana dizin kalır. Bir sonraki ziyaret yeni bir konteyner oluşturur. Çalışma alanındaki ve ana dizindeki dosyalar yerindedir. Çalışan programlar, terminal oturumları ve konteynerde başka yere kurulanlar ise yoktur.

## Hub kurulumu

1. Hub servisini deponun `docker-compose.yml` dosyasına ekleyin. `rediacc.install_as=systemd` etiketi, kullanıcı başına daemon'ların gerektirdiği şekilde onu bir ana makine servisi olarak çalıştırır:

   ```yaml
   services:
     hub:
       env_file:
         - ./hub/.env
       command:
         - hub
         - start
         - --docker-socket=${DOCKER_SOCKET}
         - --network-id=${REDIACC_NETWORK_ID}
         - --base-domain=${HUB_DOMAIN}
         - --workspace-dir=${REDIACC_WORKING_DIR}/devbox/workspaces
         - --idle-timeout=30m
       labels:
         - "rediacc.install_as=systemd"
         - "rediacc.hub.route.code=8080"
         - "rediacc.hub.image=ghcr.io/your-org/devcontainer:latest"
         - "rediacc.hub.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
         - "rediacc.hub.docker=per-user"
         - "traefik.http.routers.hub-code.rule=Host(`code.${HUB_DOMAIN}`)"
         - "traefik.http.routers.hub-code.entrypoints=websecure"
         - "traefik.http.routers.hub-code.tls.certresolver=letsencrypt"
         - "traefik.http.services.hub-code.loadbalancer.server.port=7112"
   ```

   Her rota, Hub'ın 7112 numaralı bağlantı noktasına işaret eden kendi Traefik yönlendiricisini gerektirir.

2. OAuth2 ayarlarını ve `HUB_DOMAIN` değişkenini `hub/.env` içine koyun (bkz. [Hub OAuth](/tr/docs/hub-oauth)). Orada `HUB_ALLOWED_GROUPS` değişkenini de üyeleri oturum açabilen gruplara, virgülle ayırarak ayarlayın: bu olmadan Hub her oturum açmayı reddeder.
3. Depoyu `rdc repo up` ile bir kez başlatın. Ardından ana makine servisini makineye root olarak kurun. Komutu compose dosyasının bulunduğu klasörde çalıştırın, çünkü deponun ayarlarını oradan okur:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env`, kabukta zaten bulunan ayarları beraberinde taşır, çünkü `sudo` tek başına bunları atar. Hub'ın onsuz başlayamayacağı bir ayar eksikse komut o ayarın adını söyler ve hiçbir şey yazmaz. Aksi halde Hub'ı da başlatır.

## Komutlar

| Komut | Amaç |
|---|---|
| `sudo renet hub install <compose-file>` | `install_as=systemd` servisleri için ana makine servisini oluşturur |
| `sudo renet hub uninstall <compose-file>` | Servisi kaldırır. Kullanıcı veri kökleri korunur. |
| `sudo renet hub gc <workspace-dir>` | Terk edilmiş kullanıcı başına veri köklerini kaldırır (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Tüm konteynerlerin JSON durumu |
| `sudo renet hub stop <username>` | Bir kullanıcının konteynerini durdurur |
| `sudo renet hub signout <username>` | Bir kullanıcının oturumunu hemen sonlandırır. Kullanıcı adı yerine `--all` tüm oturumları sonlandırır. |

## Başlatma bayrakları

| Bayrak | Varsayılan | Anlamı |
|---|---|---|
| `--idle-timeout` | `30m` | Bundan uzun süre boşta kalan konteynerleri kaldırır. Çalışma alanları ve ana dizinleri kalır. |
| `--max-containers` | `30` | Eşzamanlı en fazla konteyner |
| `--checkpoint` | kapalı | Bu sürümde etkisi yoktur: boştaki konteyner kaldırılır, çalışma alanı kalır |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Hiçbir etiket belirlemediğinde kullanılan imaj |
| `--port` | `7112` | Hub dinleme bağlantı noktası |

## İlgili sayfalar

- [Hub yapılandırması](/tr/docs/hub-configuration): şablonlar, limitler, kancalar ve modlar
- [Hub OAuth](/tr/docs/hub-oauth): sağlayıcı kurulumu
- [Hub işletimi](/tr/docs/hub-operations): panel, denetim günlüğü ve temizlik
- [Ağ İletişimi](/tr/docs/networking)
- [Geliştirme Ortamları](/tr/docs/development-environments)
