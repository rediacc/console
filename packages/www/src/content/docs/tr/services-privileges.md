---
title: "Ayrıcalıklar ve yetenekler"
description: "Rediaccfile işlevlerinin neler yapabileceği, bir operatörün nasıl daha fazlasını verdiği ve konteynerlerin hangi yetenek etiketlerini isteyebileceği."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: tr
sourceHash: "cdaecf96720e54a1"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Ayrıcalıklar ve yetenekler

`up()` ve `down()`, root olarak değil, evrensel kullanıcı (`rediacc`) olarak, nerede okuyabileceklerini ve yazabileceklerini sınırlayan bir sandbox içinde çalışır. Ortam işlev için kurulur: [Servisler](/en/docs/services) sayfasında listelenen değişkenler, deponun `REDIACC_SECRET_*` değerleri ve asgari bir `PATH`. `sudo` her durumda kullanılamaz. Çekirdeğinde sandbox bulunmayan bir makine, `up()` ve `down()` işlevlerini kısıtlamasız çalıştırmak yerine reddeder.

## Nelerin başarısız olduğu ve nasıl düzeltileceği

Bir satır varsayılandan fazlasına ihtiyaç duyduğunda sandbox'ın hatasıyla başarısız olur. Günlük ve CLI, eşleşen Rediaccfile satırını izin komutuyla birlikte yazdırır.

| Bir Rediaccfile'ın yaptığı | Gördüğü | Çözüm |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | `sudo`'yu bırakın. Adım ya root gerektirmez ya da bir izin gerektirir |
| Bir konteynerin sahibi olduğu dizinde `chown` veya `rm -rf` | `Operation not permitted` | Adımı root olarak tek seferlik bir konteynerde çalıştırın: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Bağlama noktasında `.env` veya başka dosyalar yazar | Çalışır, dosyalar evrensel kullanıcıya ait olur | Yok |
| Korunan bir sistem yolunu veya bir blok aygıtını okur | `Permission denied` | Bir operatörden yol izni isteyin |
| Bir dosya gizli değerini doğrudan okur | `Permission denied` | Compose `secrets:` veya env modunda bir gizli değer kullanın |
| Aygıt izni olmadan `nvidia-smi` | Aygıt eksik | Aygıta izin verin, bkz. [GPU'lar](/en/docs/gpu) |
| `sysctl -w` | `Permission denied` | Makinede bir yönetici olarak bir kez ayarlayın |

## Daha fazla erişim verme

Erişimi yalnızca bir operatör, deponun dışından verir:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` tek bir yol ekler; `:rw` verilmedikçe salt okunurdur. Makine, başka bir depoya, veri deposuna veya Rediacc'ın kendi yapılandırmasına ulaşan bir yolu reddeder.
- `--root`, işlevleri ayrıcalık düşürmeden root olarak çalıştırır. Soğuk bir yedek böyle bir depoyu reddeder.
- Operatör, ajan başlamadan önce `REDIACC_ALLOW_GRAND_REPO` ayarlamadıkça bir ajan `--root` veremez.
- Bir fork izinsiz başlar.

## Bir Rediaccfile'ın neye ihtiyaç duyduğunu bildirme

Bir yorum satırı bir gereksinimi belirtir. Yalnızca bir istektir ve hiçbir şey vermez:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()`, bildirimi izinlerle karşılaştırır. Biri eksikse `up()` hiçbir satır çalışmadan reddedilir ve mesaj tam izin komutunu yazdırır. `down()` bunu asla denetlemez; böylece düzenlenmiş bir yorum bir operatörün `repo down` işlemini engelleyemez. `machine converge` böyle bir depoyu `needs_lifecycle_grant` olarak atlar.

## Yetenek etiketleri

Konteynerler asgari bir Linux yetenek kümesiyle başlar. Bir servis daha fazlasını bir compose etiketiyle ister:

| Etiket | Verdiği | Ne için kullanılır |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | CRIU kontrol noktası ve geri yükleme. `--checkpoint` bu sürümde kabul edilmiyor. Bkz. [Canlı Taşıma Kuralları](/tr/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` ve `/dev/net/tun` | Konteyner içinde bir WireGuard istemcisi |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Her servis ana makine ağını kullanır; bu yüzden bir WireGuard tünelinin ana makinenin yönlendirmesini değiştirmemesi için onu konteyner içi bir ağ ad alanında sınırlayın. `privileged: true`, `pid: host` ve `ipc: host` gibi seçenekler etiketler ne derse desin reddedilir ve deponun Docker daemon'u bunlara `403` ile yanıt verir.

## İlgili sayfalar

- [Servisler](/en/docs/services)
- [GPU'lar](/en/docs/gpu)
- [Yapay zekâ ajanı güvenliği](/en/docs/ai-agents-safety)
