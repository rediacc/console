---
title: Saniyeler İçinde Ayağa Kalkan Geliştirme Ortamları
description: Bir üretim deposunu, aynı veri ve servislerle saniyeler içinde yalıtılmış, tek kullanımlık bir geliştirme ortamına fork'layın.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: tr
sourceHash: "18f994c9e44e7db7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Saniyeler içinde ayağa kalkan geliştirme ortamları

Staging ortamları elle yapılan değişiklikler, uyumsuz sürümler ve eski verilerle üretimden sapar. [Fork](/en/docs/repositories) bunu önler: değişmeyen verileri kaynağıyla paylaşan bir depo kopyasıdır; bu yüzden ortam saniyeler içinde gerçek veriden ve gerçek servis tanımlarından başlar ve ayrışana kadar neredeyse hiç ek disk kaplamaz.

> Bu sayfa bir kullanım senaryosunu anlatır, bir müşteri vaka çalışmasını değil.

## Bir fork geliştiriciye ne sağlar

- **Üretimle denklik.** Fork, fork'lama anındaki üst deponun dosyalarına, veritabanlarına ve compose tanımlarına sahiptir.
- **Hız.** Fork'lama 1 GB'lık ve 100 GB'lık bir depo için yaklaşık aynı sürer. `--up` aynı adımda bağlar ve servisleri başlatır.
- **Yalıtım.** Fork'un kendi Docker daemon'u ve kendi özel adresleri vardır. İçindeki çalışma üst depoya dokunamaz.
- **Düşük maliyet.** Ortak bloklar bir kez saklanır; bu yüzden yalnızca değişiklikler yer kaplar.
- **Güvenli kimlik bilgileri.** [Depo gizli değerleri](/en/docs/repositories-secrets) fork'lara kopyalanmaz; böylece bir geliştirme kopyası dış servislere karşı üretim kimliği olarak davranamaz.

Deponun içindeki dosyalara yazılan kimlik bilgileri verilerle birlikte kopyalanır. Bkz. [Rediacc'ın yalıtmadıkları](/en/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Ortam oluşturma ve atma

1. Depoyu fork'layın ve başlatın:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Çıktıdaki vekil sunucu rotalarını okuyun ya da `rdc machine status server-1 --containers` çalıştırın. Fork rotaları üst deponun alt alan adı altındadır, örneğin `api-fork-feature-x.my-app.server-1.example.com`.
3. Fork'ta çalışın. `rdc repo diff my-app:feature-x` hangi dosyaların değiştiğini gösterir.
4. İşiniz bitince kaldırın:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

`rdc` bir komut satırı aracı olduğundan aynı komutlar bir betikten veya CI işinden çalışır. Sonraki adım servislerin hazır olmasını gerektirmiyorsa `--up` ile birlikte `--no-wait` ekleyin.

## Saklamaya değer bir durumu koruma

Yararlı çıkan bir fork, adlandırılmış bir commit'e dondurulabilir ve sonra yeniden checkout edilebilir. Bkz. [Git benzeri dallanma](/en/docs/repo-branching).

## İlgili sayfalar

- [Depolar](/en/docs/repositories)
- [Git benzeri dallanma](/en/docs/repo-branching)
- [rdc repo diff](/en/docs/repo-diff)
- [Zamanda yolculukla kurtarma](/en/docs/time-travel-recovery)
- [Riski olmayan yükseltmeler](/en/docs/risk-free-upgrades)
