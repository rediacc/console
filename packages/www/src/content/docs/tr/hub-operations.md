---
title: "Hub İşletimi"
description: "Hub ortamlarını panel ve denetim günlüğüyle izleyin ve terk edilmiş kullanıcı başına verileri temizleyin."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: tr
sourceHash: "bd6cf5ea3812b5fc"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Hub İşletimi

Bu sayfa çalışan bir Hub için ikinci gün görevlerini kapsar: panel, denetim günlüğü ve terk edilmiş kullanıcı verilerinin temizlenmesi. Kurulum için bkz. [Hub](/en/docs/hub).

## Panel

Her kullanıcının Hub alan adında `/_hub/dashboard` adresinde bir paneli vardır. Çalışan ortamları durumu ve şablonuyla, her rotaya tek tıklamalık bağlantıları, boşta zamanlayıcılarını ve kullanıcı başına disk kullanımını, konteyner ve imaj sayılarını gösterir. İstatistikler yaklaşık 30 saniyede bir yenilenir.

## Denetim günlüğü

Kullanıcı başına bir daemon'daki kullanıcı kaynaklı her konteyner veya imaj olayı (create, start, stop, destroy, kill, pull, push), `/var/log/rediacc/hub/<user>.log` dosyasına tek bir JSON satırı olarak eklenir:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Günlük, kontrol noktası ve geri yükleme boyunca devam eder. Boyutunu `logrotate` ile sınırlayın:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Terk edilmiş verileri temizleme

Kullanıcı başına veri kökleri uzun süre çalışan ana makinelerde birikir. Daemon'u kalmamış ve eşikten (varsayılan olarak 30 gün) eski olanları önce önizleyin, ardından kaldırın:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Günlük çalıştırmak için komutu, servisi ikinci komutu çalıştıran bir systemd zamanlayıcısıyla (`OnCalendar=daily`, `Persistent=true`) zamanlayın.

## Bir kullanıcının ortamını durdurma

```bash
renet hub status           # all containers, as JSON
renet hub stop alice       # stop one user's container
```

## İlgili sayfalar

- [Hub](/en/docs/hub)
- [Hub yapılandırması](/en/docs/hub-configuration)
- [Hub OAuth](/en/docs/hub-oauth)
- [Yedekleme ve Geri Yükleme](/en/docs/backup-restore)
