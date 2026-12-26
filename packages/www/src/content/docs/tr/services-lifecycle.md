---
title: "Rediaccfile yaşam döngüsü"
description: "Rediaccfile işlevleri için sağlık denetimleri, onarım sınıfları, zaman aşımları ve kapanış sırası."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: tr
sourceHash: "34c86df1d8a0ed66"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Rediaccfile yaşam döngüsü

`up()` ve `down()` dışında bir Rediaccfile, deponun sağlığını bildirebilir ve onarabilir. Her işlevin bir zaman sınırı vardır ve `down()`, konteynerler durmadan önce her zaman bitirme şansı bulur. Temel bilgiler [Servisler](/tr/docs/services) sayfasındadır.

## Sağlık

`health()`, deponun kendi durumunu çıkış koduyla bildirir: `0` tamam, `1` uyarı, `2` hata, `75` hâlâ ısınıyor (bir uyarı). `rdc repo health`, `rdc machine health` ve dağıtım sağlık kapısında çalışır.

- Her Rediaccfile'ın `health()` işlevi çalışır ve en kötü düzey sayılır.
- Hiçbir Rediaccfile'ın `health()` tanımlamadığı bir depo denetim yok bildirir, asla sağlıklı bildirmez.
- Bir zaman aşımı, `rdc repo health` ve `rdc machine health` için bir hatadır. Dağıtım sağlık kapısı bunu hâlâ ısınıyor olarak okur ve yeniden dener.

## Onarım

`repair()`, `rdc repo repair` ile ve `health()` değeri tamam olmayan bir depo için `rdc machine repair` ile çalışır. Yalnızca kendi dosyasının `health()` değeri tamam olmadığında çalışır ve sonrasında `health()` yeniden çalışır. Başarısız olan veya zaman aşımına uğrayan bir `repair()` bir hatadır. Hâlâ ısınan bir depoya dokunulmamalıdır.

`repair()`, `REDIACC_HEALTH_LEVEL` (`warning` veya `error`) ve `REDIACC_HEALTH_OUTPUT` (`health()` çıktısının kuyruğu) alır. Bir yorum satırı işlevin ne kadar güvenli olduğunu bildirir:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Sınıf | Kim çalıştırır |
|---|---|
| `auto-safe` | `rdc machine repair` ve `rdc repo repair` kendiliğinden çalıştırır |
| `auto-with-backup` | Yalnızca `--with-backup` ile, başarılı bir anlık görüntüden sonra çalışır |
| `operator-only` | Asla kendiliğinden. `rdc repo repair` önce sorar veya `--yes` alır ve `rdc machine repair` asla çalıştırmaz |

Bildirimi olmayan bir `repair()`, `operator-only`'dir. `window=only`, `--window-override` verilmedikçe çalışmayı makinenin bakım penceresiyle sınırlar (bkz. [İzleme](/tr/docs/monitoring#repair)). Birden fazla satır bir sınıf bildirdiğinde en kısıtlayıcı olan sayılır.

## Zaman aşımları

`up()` ve `down()` işlevlerinin her biri 10 dakika alır. Bir Rediaccfile, bir yorum satırıyla bir limiti yükseltebilir:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Anahtar | Varsayılan | Üst sınır |
|---|---|---|
| `up` | 10 dakika | 60 dakika |
| `down` | 10 dakika | 15 dakika |
| `backup` | 30 saniye | 300 saniye |
| `health` | 30 saniye | 300 saniye |
| `repair` | 5 dakika | 30 dakika |

Bir yönerge yalnızca bir limiti yükseltir ve üst sınırına kırpılır; bu yüzden bir depo `down()` işlevini bir sonlandırmaya kısaltamaz. Bilinmeyen anahtarlar bir uyarıyla yok sayılır. Zaman aşımında işlevden durması istenir, 10 saniye sonra öldürülür.

## Kapanış sırası

Bir deponun konteynerleri, `down()` işlevi bitene kadar durmaz. Bu, `rdc repo down --unmount`, `machine converge`, deponun Docker servisinin yeniden başlatılması ve bir ana makine kapanışını kapsar ve `down()` durdurma başına bir kez çalışır.

- `down()` önce ona ihtiyaç duyan bir yolda, örneğin `repo down --unmount` sırasında zaman aşımına uğrarsa konteynerler çalışır kalır. `--force` yine de devam eder.
- `down()` bir ana makine kapanışı veya servis yeniden başlatması sırasında zaman aşımına uğrarsa öldürülür ve durdurma sürer.
- Docker daemon'unun veya ana makinenin çökmesi ya da elektrik kaybı `down()` işlevini atlar.

## İlgili sayfalar

- [Servisler](/tr/docs/services)
- [Otomatik başlatma ve kurtarma](/tr/docs/autostart-recovery)
- [İzleme](/tr/docs/monitoring)
