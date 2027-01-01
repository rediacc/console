---
title: "Rediacc'ten Ayrılma"
description: "Her uygulamayı verileri, anahtarları ve yapılandırmasıyla birlikte alın ve sıradan Docker ile çalıştırın."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: tr
sourceHash: "631e4f2935303e6f"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Rediacc'ten Ayrılma

Bu adımlar bir uygulamayı Rediacc çalışmayan bir Linux sunucusuna taşır. Bu sırada uygulamalar kendi makinelerinde çalışmaya devam eder. 1. ve 2. adımları ücretli plan bitmeden yapın. Adımlar varsayılan yerel depolamadaki Docker depoları içindir, Kubernetes depoları veya Ceph için değildir. Kendi bucket'ınızdaki anlık görüntüler yalnızca açık bir Rediacc hesabıyla okunabilir, bu yüzden onları önceden indirin.

- Yeni sunucuda Compose içeren Docker ve `cryptsetup` gerekir. İmajı oraya harici bir sürücüyle götürün veya `rsync --sparse` ile kopyalayın.
- Sürücüde, deponun tam boyutuna ulaşabilen imaj için yer gerekir. Yeni sunucuda açılan dosyalar için de yer gerekir.
- Komutlar `latest` etiketini ve `rediacc` yapılandırmasını kullanır. Başka bir etiket, işaretçilerde ve dosya adlarında `latest` yerine geçer. Başka bir yapılandırma için `--config <name>` ekleyin; dosyası `<name>.json` olur.

## 1. Yapılandırmayı ve anahtarları kaydedin

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` en yeni yapılandırmayı alır ve bu cihazda tutar. Yapılandırma hiç [yapılandırma depolamada](/tr/docs/config-storage) bulunmadıysa bu komutu atlayın.
2. `~/.config/rediacc/rediacc.json` dosyasını güvenli bir yere kopyalayın. Dosya SSH anahtarlarını, her deponun disk anahtarını ve saklanan gizli değerleri düz metin olarak içerir.
3. Diğer iki komut, bir deponun `credential` alanı olan disk anahtarını ve gizli değerlerini gösterir. İkisini de bir parola yöneticisinde saklayın. Komutlar etkileşimli bir terminal ister.
4. Ana parola varsa dosyadaki gizli değerler şifreli kalır ve yukarıdaki komutlar parolayı sorar. `rdc config master-password remove` dosyayı düz metne çevirir.

## 2. Uygulamayı ve verilerini kopyalayın

Uygulama yalnızca imajı kopyalanırken durur.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Uygulamayı yukarıdaki son komut olan `rdc repo up my-app` ile yeniden başlatın. Kopya, sürücüdeki `server-1/my-app.latest.<time>.img` dosyasıdır ve sonraki değişiklikleri içermez. Kesin taşıma için ilk iki komutu bir kez daha çalıştırın ve uygulamayı durmuş bırakın. Her çalıştırma kendi dosyasını yazar. `--update` ile yalnızca farklar gönderilir ve yeni kopya eskisinin yerini alır.

Daha eski durumlar için barındırılan yedekleri de indirin. Kimlikleri `rdc backup manifests -o json`, her birini deposu ve makinesiyle birlikte listeler:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Her anlık görüntü kendi dosyasını alır: `my-app.latest.<snapshot>.img`. Bu yüzden hepsi tek bir klasörde durabilir. Belirteç ve seçenekler [Yedek İndirme](/tr/docs/backup-download) sayfasındadır.

## 3. Kopyayı Rediacc olmadan açın

İmaj, standart bir şifreli Linux diskidir. `cryptsetup` bulunan herhangi bir Linux sunucusunda en yeni dosyayı açın ve 1. adımdaki disk anahtarını girin:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a`, veritabanlarının ihtiyaç duyduğu dosya sahiplerini korur. `--store` ile alınan imaj, makine klasörü olmadan doğrudan `--to` ile verilen klasörde bulunur.

## 4. Sıradan Docker ile başlatın

Önce compose dosyasını uyarlayın:

1. Erişilmesi gereken her servise `ports:` ekleyin. Bunu daha önce Rediacc'in proxy'si yapıyordu.
2. Rediacc'in ayarladığı değişkenleri değiştirin: `SERVICE_IP`, `DB_IP` ve diğer `<SERVICE>_IP` adları ile `REDIACC_*`. Bağlanmak için servis adını, dinlemek için `0.0.0.0` kullanın.
3. Her `REDIACC_SECRET_<KEY>` değişkenini ve `secrets:` altında Rediacc'in sağladığı her dosya yolunu, uygulamanın kendi `.env` veya gizli değer dosyasıyla değiştirin.
4. Adlandırılmış birimleri taşıyın. Verileri `.rediacc/docker/data/volumes/<volume>/_data` içindedir.
5. Rediaccfile içindeki `up()` işlevinin konteynerleri başlatmadan önce yaptıklarını elle çalıştırın.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Başlatmadan önce `docker compose config` çıktısını okuyun. Ayarlanmamış her değişken için uyarır. Compose yine de başlar ve unutulan bir gizli değer için de boş değer kullanır.

Servis adları konteynerler arasında çalışmaya devam eder. Ardından alan adını, HTTPS için seçtiğiniz bir ters proxy ile yeni sunucuya yönlendirin.

## Plan bittikten sonra ne olur

| Ne | Bitişten sonra |
|---|---|
| Çalışan uygulamalar | Çalışmaya devam eder ve yeniden başlatılabilir. Bkz. [Her İşlemin İhtiyaç Duyduğu](/tr/docs/subscription-licensing-operations) |
| Lisans yenilemeleri | Makine sayısından bağımsız olarak sürer |
| Barındırılan yedekler | Yenisi alınmaz. Geri yükleme ve indirme 30 gün çalışır, sonra yedekler silinir. Hatırlatmalar e-postayla gelir |
| Kendi bucket'ınızdaki yedekler | Dosyalar bucket'ta kalır, ancak onları yalnızca açık bir Rediacc hesabı okuyabilir. 2. adımdaki gibi `--from <store-id>` ile indirin |
| Kapatılan hesap | Sahibi 30 gün boyunca geri yükleyebilir. Sonra hesap ve verileri, yapılandırma depolama dahil, silinir |
