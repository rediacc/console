---
title: "Rediacc Kuralları"
description: "Bir uygulamanın Rediacc deposunda çalışmak için uyması gereken kurallar: Rediaccfile, compose, dağıtım ve yaygın hatalar."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: tr
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Rediacc Kuralları

Her depo, kendi Docker daemon'u, şifreli bir birimi ve ayrılmış bir adres aralığı olan yalıtılmış bir ortamda çalışır. Bu sayfadaki kurallara uyan bir uygulama orada değişmeden çalışır. Ağ iletişimi, depolama, canlı taşıma ve güvenliğin kendi sayfaları vardır.

## Rediaccfile

- Her depo bir `Rediaccfile` gerektirir; yaşam döngüsü işlevleri olan bir bash betiğidir.
- `up()` servisleri başlatır ve `down()` onları durdurur. `info()` isteğe bağlıdır ve durumu bildirir.
- Dosya kaynak olarak yüklenir; bu yüzden ortam değişkenlerinin yanı sıra kabuk değişkenlerini de kullanabilir.

| Değişken | Açıklama |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Bağlı deponun kökü |
| `REDIACC_NETWORK_ID` | Deponun yalıtılmış ortamının tanımlayıcısı |
| `REDIACC_REPOSITORY` | Depo GUID'i |
| `{SVCNAME}_IP` | Bir servisin adresi, servis adı büyük harfle |

Asgari örnek:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **`renet compose` kullanın, asla `docker compose` kullanmayın.** Bu, makinedeki Rediacc ajanının komutudur; ağ yalıtımını, ana makine ağını, servis başına adresleri ve servis etiketlerini uygular.
- **`network_mode` ayarlamayın.** Ana makine ağı her servise zorlanır.
- **`renet compose` komutunun enjekte ettiği etiketleri, örneğin `rediacc.service_ip` etiketini ayarlamayın.** Elle ayarlanacak etiketler [Yönlendirme Etiketleri](/tr/docs/networking-labels) sayfasında listelenmiştir.
- **`ports:` eşlemeleri yok sayılır.** HTTP rotası için `rediacc.service_port` ekleyin (onsuz bir servis rota almaz) ve diğer bağlantı noktalarını yönlendirmek için `rediacc.tcp_ports` veya `rediacc.udp_ports` ekleyin.
- **Servisleri düz `docker run` ile başlatmayın.** Böyle bir konteyner, makine yeniden başladığında veya depo durdurulduğunda, bir birimin dışına yazdığı her şeyle birlikte kaldırılır. `up()` tarafından başlatılan Compose servisleri bir sonraki başlatmada yeniden oluşturulur.
- **Yeniden başlatma politikaları güvenlidir.** Otomatik yönetilirler ve durmuş konteynerler kurtarılır.
- **Tehlikeli ayarlar reddedilir.** `privileged: true`, `pid: host`, `ipc: host` ve sistem yollarına ana makine bind mount'ları, compose'da ve Docker API'sinde başarısız olur.

Her konteynerin içinde `SERVICE_IP` kendi adresini, `REDIACC_NETWORK_ID` ise deponun ortamının tanımlayıcısını tutar.

## Dağıtım

| Komut | Etki |
|---------|--------|
| `rdc repo up` | Gerektiğinde birimi bağlar, ardından `up()` çalıştırır |
| `rdc repo down` | `down()` çalıştırır; `--unmount` ayrıca uygulamanın Docker'ını durdurur ve birimi kilitler |
| `rdc repo fork` | Kendi GUID'i ve ortamıyla yalıtılmış bir kopya oluşturur; değişmeyen veriyi asılla paylaştığı için her boyutta saniyeler içinde hazır olur |
| `rdc repo promote <fork>` | Aslın verisinin yerine fork'unkini koyar, kimliğini korur; eski veri bir yedek fork olarak kalır ve onun üzerindeki `promote` geri alır |

Bir dağıtımdan sonra `repo up` ve `repo fork --up`, `rediacc.service_port` etiketli her servis için URL desenini yazdırır. Rotalar birkaç saniye sonra etkinleşir. Geliştirme ortamlarındaki "Proxy is not running" uyarısı bilgilendiricidir.

Test edilmiş bir fork'u yükseltmek güvenli yükseltme yoludur: fork'layın, fork'u yükseltin, doğrulayın, ardından yükseltin (promote).

## Yaygın hatalar

| Hata | Bunun yerine |
|---------|---------|
| Rediaccfile'da `docker compose` | `renet compose` |
| `privileged: true` | Gerekmez. Bir servis tek tek yetenekleri bir [etiket veya `cap_add`](/tr/docs/services-privileges#capability-labels) ile ister |
| Saklanan yapılandırmada ham IP'ler | Her fork'ta doğru çözülen servis adları |
| Başarısız bir komutu aşmak için `rdc term connect -c` | Başarısızlığı `rdc feedback report` ile bildirin |
| Eski bir silmeden sonra kalıntılar | `rdc machine prune <machine>` |

## İlgili sayfalar

- Adresler, rotalar ve depolama için [Ağ Kuralları](/tr/docs/rules-of-rediacc-networking)
- Kontrol noktası ve geri yükleme için [Canlı Taşıma Kuralları](/tr/docs/rules-of-rediacc-criu)
- Şifreleme, sandbox ve ana makine politikaları için [Güvenlik Kuralları](/tr/docs/rules-of-rediacc-security)
- [Servisler](/tr/docs/services)
- [Taşıma Rehberi](/tr/docs/migration)
