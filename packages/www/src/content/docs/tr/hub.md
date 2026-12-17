---
title: "Hub"
description: "Her kullanıcıya kendi Docker daemon'u olan, isteğe bağlı başlatılan ve boştayken kontrol noktasına alınan, kimliği doğrulanmış ve yalıtılmış bir konteyner ortamı verin."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: tr
sourceHash: "e6b810a3d351c5ba"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Hub

Hub, OAuth2 ile oturum açmanın arkasında kullanıcı başına konteynerli ortamlar sağlar. Kullanıcılar tek bir URL açar, herhangi bir OAuth2 sağlayıcısıyla kimlik doğrular ve kişisel bir konteynere ulaşır. Konteynerler isteğe bağlı başlar, her kullanıcı yalıtılmış bir Docker daemon'u alır ve boştaki oturumlar CRIU ile kontrol noktasına alınır; böylece saniyeler içinde devam eder.

Hub tamamen, bir deponun `docker-compose.yml` dosyasındaki tek bir servisin etiketleriyle yapılandırılır. Ana makinede bir servis olarak çalışır ve makineye `sudo renet hub install` ile kurulur.

## Nasıl çalışır

1. Bir kullanıcı `code.example.com` adresini ya da yapılandırılmış başka bir öneki açar.
2. Oturum çerezi yoksa Hub, OAuth2 sağlayıcısına yönlendirir.
3. Oturum açıldıktan sonra Hub kullanıcının konteynerini bulur. Yoksa özel bir Docker daemon'u oluşturur ve konteyneri başlatır.
4. İstekler o konteynere vekil edilir.
5. Boşta zaman aşımından sonra konteyner kontrol noktasına alınır ve bellek boşaltmak için kullanıcının daemon'u durur. Bir sonraki oturum açma ikisini de geri yükler.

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
         - --checkpoint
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

2. OAuth2 ayarlarını `hub/.env` içine koyun (bkz. [Hub OAuth](/en/docs/hub-oauth)).
3. Ana makine birimini bir kez, root olarak kurun:

   ```bash
   sudo renet hub install /path/to/docker-compose.yml
   systemctl daemon-reload && systemctl enable --now rediacc-hub
   ```

## Komutlar

| Komut | Amaç |
|---|---|
| `sudo renet hub install <compose-file>` | `install_as=systemd` servisleri için ana makine servisini oluşturur |
| `sudo renet hub uninstall <compose-file>` | Servisi kaldırır. Kullanıcı veri kökleri korunur. |
| `sudo renet hub gc <workspace-dir>` | Terk edilmiş kullanıcı başına veri köklerini kaldırır (`--max-age`, `--dry-run`) |
| `renet hub status` | Tüm konteynerlerin JSON durumu |
| `renet hub stop <username>` | Bir kullanıcının konteynerini durdurur |

## Başlatma bayrakları

| Bayrak | Varsayılan | Anlamı |
|---|---|---|
| `--idle-timeout` | `30m` | Bundan uzun süre boşta kalan konteynerleri kontrol noktasına alır veya durdurur |
| `--max-containers` | `30` | Eşzamanlı en fazla konteyner |
| `--checkpoint` | kapalı | Boştaki konteynerleri CRIU ile kontrol noktasına alır |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Hiçbir etiket belirlemediğinde kullanılan imaj |
| `--port` | `7112` | Hub dinleme bağlantı noktası |

## İlgili sayfalar

- [Hub yapılandırması](/en/docs/hub-configuration): şablonlar, limitler, kancalar ve modlar
- [Hub OAuth](/en/docs/hub-oauth): sağlayıcı kurulumu
- [Hub işletimi](/en/docs/hub-operations): panel, denetim günlüğü ve temizlik
- [Ağ İletişimi](/en/docs/networking)
- [Geliştirme Ortamları](/en/docs/development-environments)
