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
sourceHash: "8207245f4d8e46db"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub İşletimi

Bu sayfa çalışan bir Hub için ikinci gün görevlerini kapsar: panel, denetim günlüğü ve terk edilmiş kullanıcı verilerinin temizlenmesi. Kurulum için bkz. [Hub](/tr/docs/hub).

## Panel

Her kullanıcının Hub alan adında `/_hub/dashboard` adresinde bir paneli vardır. Çalışan ortamları durumu ve şablonuyla, her rotaya tek tıklamalık bağlantıları, boşta zamanlayıcılarını ve kullanıcı başına disk kullanımını, konteyner ve imaj sayılarını gösterir. İstatistikler yaklaşık 30 saniyede bir yenilenir.

## Denetim günlüğü

Kullanıcı başına bir daemon'daki kullanıcı kaynaklı her konteyner veya imaj olayı (create, start, stop, destroy, kill, pull, push), `/var/log/rediacc/hub/<user>.log` dosyasına tek bir JSON satırı olarak eklenir:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Bir konteyner kaldırılıp yenisi oluşturulduğunda günlük devam eder. Boyutunu `logrotate` ile sınırlayın:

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

Kullanıcı başına veri kökleri uzun süre çalışan ana makinelerde birikir. Daemon'u kalmamış ve eşikten (varsayılan olarak 30 gün) eski olanları önce önizleyin, ardından kaldırın. İçlerindeki imajlar da silinir:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Günlük çalıştırmak için ikinci komutu ana makinenin zamanlayıcısıyla, örneğin cron ile zamanlayın. `--max-age`, `12h`, `30d` veya `2w` gibi saat, gün veya hafta değerleri alır, ancak `0` almaz.

## Bir kullanıcının ortamını durdurma

[Panelde](#dashboard) her ortamda bir **Stop** düğmesi vardır. Kullanıcılar kendi ortamlarını durdurur. Yönetici tüm ortamları görür ve her birini durdurabilir. Durdurmak, çalışan süreçleri sonlandırır. [Geçici mod](/tr/docs/hub-configuration#ephemeral-mode) dışında çalışma alanı ve ana dizin kalır.

Yönetici belirlemek için `hub/.env` içindeki `HUB_ADMIN_USERS` değişkenine yöneticilerin kullanıcı adlarını virgülle ayırarak yazın ve makinede Hub'ı yeniden başlatın:

```bash
sudo systemctl restart rediacc-hub
```

Yeniden başlatma ortamları durdurmaz ve kullanıcıların oturumları açık kalır.

Root, oturum açmadan Hub'ın makinesinde de çalışabilir. Hub 7112 dışında bir portu dinliyorsa `--port <port>` ekleyin:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Bir kullanıcıyı sağlayıcıdan kaldırmak bir sonraki oturum açmada geçerli olur. `signout` erişimi hemen sonlandırır ve açık terminalleri kapatır, ancak ortam `stop` komutuna veya boşta kalma zaman aşımına kadar çalışmaya devam eder. Durdurmadan önce kullanıcının oturumunu sonlandırın, çünkü oturumu açık bir kullanıcının bir sonraki isteği ortamı yeniden başlatır.

`HUB_ADMIN_USERS`, üç komut ve gün veya hafta cinsinden `--max-age` için 4.0.1'den yeni bir Rediacc ajanı gerekir. `rdc machine setup <machine>` ajanı günceller.

## İlgili sayfalar

- [Hub](/tr/docs/hub)
- [Hub yapılandırması](/tr/docs/hub-configuration)
- [Hub OAuth](/tr/docs/hub-oauth)
- [Yedekleme ve Geri Yükleme](/tr/docs/backup-restore)
