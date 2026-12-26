---
title: "GPU'lar"
description: "Bir depoya CDI cihaz izniyle GPU erişimi verin: makinenin GPU'larını listeleyin, cihaz izni verin ve geri alın, bir kartı özel olarak ayırın ve WSL'de çalıştırın."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: tr
sourceHash: "caa11265c095095e"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# GPU'lar

Bir depo GPU'ya yalnızca bir **cihaz izni** üzerinden ulaşır. Makine GPU'larını adlandırılmış cihazlar olarak yayımlar ve bir operatör bir depoya kullanabileceği adları verir. İzni olmayan bir depo GPU alamaz ve bir [fork](/tr/docs/repositories), üst deposunun izni olsa bile izinsiz başlar.

Cihaz adları, Docker 25 ve sonrasının kullandığı Container Device Interface (CDI) biçimini izler: `<vendor>/<class>=<device>`, örneğin `nvidia.com/gpu=all`.

## Bir izin nasıl çalışır

Her depo kendi Docker daemon'unu çalıştırır ve bu daemon bir konteynere donanım bağlamanın her yolunu reddeder; bu yüzden `docker run` bayrakları bir GPU'ya ulaşamaz. İzin tek kapıdır.

- Bir izin tam olarak bir cihazı adlandırır: `nvidia.com/gpu=all`, o adı kabul eder, `nvidia.com/gpu=0`'ı kabul etmez.
- Bir sonraki Docker isteğinde, daemon yeniden başlatılmadan geçerli olur.
- Yanlış yazılmış bir ad, izin yazılırken reddedilir.
- Fork'lar ve kopyalar kendi iznine ihtiyaç duyar.

## Makineyi hazırlama

`rdc machine setup <machine>` makinenin GPU'larını algılar. Bir NVIDIA GPU varsa kurulum ayrıca NVIDIA Container Toolkit'i kurar ve cihazlarını yayımlar; sürücü değişikliklerini izlesinler diye bunları her kurulumda yeniler.

Cihaz adları:

- NVIDIA: `nvidia.com/gpu=all` ve kart başına bir ad.
- Ana makinede satıcı yazılımı olmayan herhangi bir render düğümü: `rediacc.io/dri=renderD128`.
- AMD: kart başına `rediacc.io/amd=gpu0` ya da `all`. AMD hesaplaması için konteyner imajının içinde ROCm kütüphaneleri gerekir.

## Listeleme, izin verme ve geri alma

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list`, her GPU'yu adı, sürücü sürümü, belleği ve platformuyla (yerel veya WSL), izin verilebilecek her cihaz adıyla ve her birini tutan depolarla gösterir. Tam envanter için `-o json` ekleyin. Hem `grant` hem `revoke`, farklı `--device` değerleriyle tekrarlanabilir.

Bir izinden sonra `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` o depoda çalışır. İzin olmadan reddedilir ve mesaj eksik izni adlandırır. Geri alınan bir cihaz, onu zaten tutan konteynerlerde yeniden başlayana kadar kalır.

## Özel izinler

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Özel bir izin bir cihazı tek bir depo için ayırır: başka bir depo adı tutuyorsa reddedilir ve geçerliyken o adın sonraki izinleri reddedilir. Bu bir rezervasyondur, zamanlayıcı değildir; bu yüzden izin verilen deponun içindeki konteynerler yine kartı paylaşır.

## Rediaccfile'da ana makine araçları

`up()` veya `down()` içinden çağrılan `nvidia-smi` gibi bir ana makine aracı aynı izni kullanır. İzin yoksa araç, cihaz eksik hatasıyla başarısız olur ve günlük izin komutunu adlandırır. Cihazdan fazlasına ihtiyaç duyan bir araç yol izni ister, bkz. [Ayrıcalıklar](/tr/docs/services-privileges).

## Reddedilmeye devam eden yazımlar

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, ham `/dev/dri` veya `/dev/kfd` cihazları, `/dev` altındaki bağlamalar ve cihaz cgroup kuralları, izin verilmiş olsun olmasın reddedilir. Bunun yerine CDI adını kullanın (`--device nvidia.com/gpu=all`, compose'da `devices:` ya da `rediacc.io/dri=renderD128`). `video` veya `render` ile `group_add` kabul edilir ama hiçbir şey vermez.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

WSL2'de GPU'yu Windows sürücüsü sağlar. Makine platformunu `wsl` olarak bildirir ve kurulum NVIDIA cihazlarını WSL biçiminde yayımlar. Windows'taki bir sürücü güncellemesi, `rdc machine setup` bir sonraki çalıştığında alınır. İzin verme, listeleme ve geri alma yerel bir makinedeki gibi çalışır.

## İlgili sayfalar

- [Ayrıcalıklar ve yetenekler](/tr/docs/services-privileges)
- [Servisler](/tr/docs/services)
- [Depolar](/tr/docs/repositories)
