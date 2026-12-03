---
title: "Otomatik Başlatma ve Kurtarma"
description: "Otomatik başlatmanın depoları açılışta nasıl ayağa kaldırdığı, periyodik uzlaştırıcının sonradan çöken depoları nasıl kurtardığı ve kurtarma durumunun nasıl inceleneceği."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: tr
sourceHash: "ada42c952fc3dc07"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# Otomatik Başlatma ve Kurtarma

Otomatik başlatması etkin olan depolar açılışta kendiliğinden ayağa kalkar. Bunlardan biri sonradan çökerse periyodik bir uzlaştırıcı onu istem veya elle yeniden başlatma olmadan geri getirir. Otomatik başlatmanın açılıp kapatılması [Servisler: Açılışta Otomatik Başlatma](/en/docs/services-autostart) sayfasında anlatılır.

## Otomatik başlatma nasıl çalışır

Otomatik başlatmayı etkinleştirmek, deponun şifreli biriminde ikinci bir kilit açma yöntemi olarak rastgele bir anahtar dosyası ekler; böylece makine onu parola olmadan bağlar. Parola değişmeden çalışmaya devam eder. Açılışta `rediacc-autostart.service` birimi her otomatik başlatma deposunu bağlar, Docker daemon'unu başlatır ve Rediaccfile `up()` kancasını çalıştırır. Kapanışta `down()` çalıştırır, Docker'ı durdurur ve birimleri kapatır.

> **Güvenlik notu:** anahtar dosyası depoyu parola olmadan açar. Makinede root yetkisi olan herkes otomatik başlatma depolarını bağlayabilir. Hassas depolarda otomatik başlatmayı etkinleştirmeden önce bunu tehdit modelinizle tartın.

Hızlı anahtar dosyası ile kilit açma özelliğinden önce oluşturulan depolar, her bağlamada birkaç saniyelik bir anahtar türetme bedeli öder. Bunları dönüştürmek, depo bağlı değilken makinede yapılan bir operatör işidir.

## Periyodik uzlaştırıcı

Açılıştaki otomatik başlatma açılış başına bir kez çalışır ve yönlendirici bekçisi yalnızca çalışan bir Docker daemon'u olan bağlı bir deponun içindeki konteynerleri yeniden başlatır. Gerisini uzlaştırıcı karşılar. `rediacc-autostart-reconcile.timer` birimi yaklaşık 3 dakikada bir tetiklenir ve her otomatik başlatma deposunu denetler:

1. Birim bağlı mı?
2. Docker daemon'u çalışıyor mu?
3. Servisleri ayakta mı?

Bir denetim başarısız olduğunda uzlaştırıcı, anahtar dosyasını kullanarak birimi bağlar, daemon'u başlatır ve `up()` çalıştırır. Sağlıklı depolar, çalışan bir [soğuk yedeğe](/en/docs/backup-restore-cold) ait depolar ve geri çekilme penceresindeki depolar atlanır.

| Katman | Ele aldığı durum |
|-------|---------|
| Yönlendirici bekçisi | Sağlıklı bir deponun içinde çöken bir konteyner |
| Uzlaştırıcı | Birimi veya Docker daemon'u kaybolan bir depo |

## Geri çekilme ve hata işaretleri

Kurtarılamayan bir depo, giderek uzayan gecikmelerle yeniden denenir.

| Hata sayısı | Sonraki denemeden önceki bekleme |
|---------------|------------------------------|
| 1 | 1 dakika |
| 2 | 2 dakika |
| 3 | 5 dakika |
| 4 | 15 dakika |
| 5 ve sonrası | 30 dakika, ardından 60 dakika |

Art arda 5 hatadan sonra uzlaştırıcı bir işaret dosyası yazar ve bir hata kaydeder. İşaret, günlük döndürmeden etkilenmez ve deponun operatör ilgisine ihtiyaç duyduğu anlamına gelir. İşaret temizlenene kadar o depo için otomatik kurtarma durur.

Yaygın nedenler:

- Güvenilmeyen veya süresi dolmuş bir depo lisansı.
- Silinmiş bir anahtar dosyası; bu, paroladan başka bağlama yolu bırakmaz.
- Sözdizimi hatası ya da her zaman başarısız olan bir `up()` gibi bozuk bir Rediaccfile.

## Kurtarmayı inceleme

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Her işaret dosyası bir depo GUID'inin adını taşır. Bir adla eşleştirmek için `rdc repo list` kullanın. Nedeni giderdikten sonra işareti silin; bir sonraki zamanlayıcı tetiklenmesinde yeniden denenir:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid>
```

## İlgili sayfalar

- [Servisler: Açılışta Otomatik Başlatma](/en/docs/services-autostart)
- [Yedekleme ve Geri Yükleme](/en/docs/backup-restore)
