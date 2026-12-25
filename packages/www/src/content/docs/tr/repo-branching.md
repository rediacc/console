---
title: "Git benzeri dallanma"
description: "Fork'ları git commit'leri gibi ele alın: bir fork'u değiştirilemez bir commit'e dondurun, dalları adlandırın, commit'leri yazılabilir fork'lara checkout edin ve geçmişte gezinin."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: tr
sourceHash: "bc3cbc366cf18cbc"
sourceCommit: "00f0d9ca6834ec1c2f44ded20bc1e8c7b8ca887a"
---

# Git benzeri dallanma

Rediacc, anlık fork'ları git benzeri bir geçmişe dönüştürür. **Commit**, bağlanmayı reddeden, bayt düzeyinde kararlı, dondurulmuş bir fork'tur. **Dal**, bir commit'e işaret eden bir addır. `rdc repo checkout` bir commit'i yeniden yazılabilir bir fork'a dönüştürür ve `rdc repo merge` iki geçmiş çizgisini birleştirir.

Commit'leri makine tutar. Dal adlarını, `HEAD`'i ve reflog'u yerel CLI yapılandırması tutar; bu, git'in nesneler ile referanslar arasında yaptığı ayrımla aynıdır.

## Ne zaman kullanılır

- Saklamaya değer bir fork'u dondurun ve adlandırın; örneğin üretimin bir fork'unda çalışan yapay zekâ ajanının sonucu.
- Riskli bir taşımadan önce değişemeyen bir geri alma noktası için commit yapın.
- Herhangi iki commit'i [`rdc repo diff`](/en/docs/repo-diff) ile karşılaştırın.
- İncelenmiş bir çalışma çizgisini [`rdc repo merge`](/en/docs/repo-branching-merge) ile geri birleştirin.

Tek kullanımlık bir kopya için düz bir `rdc repo fork` yeterlidir. Commit'ler, bir durum adlandırmaya veya göndermeye değdiğinde karşılığını verir.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Fork bağlı olmalıdır. Commit; mesajı, yazarı, zamanı ve üst öğeyi kaydeder ve çalışma fork'u değişmeden sürer. Değiştirilemez bir depoya commit yapmak reddedilir: önce onu yazılabilir bir fork'a checkout edin.

## Dal

```bash
rdc repo branch my-app:work --branch staging
```

Bu yalnızca yerel yapılandırmaya bir ad kaydeder. Fork'un en az bir commit'i olmalıdır.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

İlk biçim bir commit'i, `rdc repo commit` komutunun yazdırdığı tam GUID'iyle checkout eder. Kısaltılmış bir GUID bulunamaz. `--from` ile ilk argüman, o çalışma fork'undaki bir dal adıdır. Checkout, her depo boyutunda neredeyse anlıktır.

## Geçmişte gezinme

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log`, hiçbir şeyi bağlamadan, commit sırasında kaydedilen üst zinciri en yeniden başlayarak okur. JSON sonucunda `success`, `start` ve bir `entries` dizisi bulunur. Her girdide `guid`, `parent`, `immutable` ve ayarlıysa `message`, `author` ve `committed_at` yer alır.

## Değiştirilemez fork'lar

`rdc repo fork --immutable`, ayrı bir commit olmadan tek adımda dondurulmuş bir fork oluşturur. [Delta aktarımı](/en/docs/repo-branching-delta) için iki makinede aynı olması gereken bir taban olarak yararlıdır.

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Sınırlamalar

- Dal adları, `HEAD` ve reflog makinede değil, yerel yapılandırmada yaşar. Bir commit'i push etmek commit'i gönderir, dal adını göndermez.
- Bir commit bağlanamaz. Çalıştırmak veya düzenlemek için onu checkout edin.
- Geçmiş tek bir üst zincirdir. `log`, üst verisi sorgulanan makinede eksik olan bir commit'te durur.

## İlgili sayfalar

- [Birleştirme ve temizleme](/en/docs/repo-branching-merge)
- [Delta push ve pull](/en/docs/repo-branching-delta)
- [rdc repo diff](/en/docs/repo-diff)
- [Depolar](/en/docs/repositories)
- [Dallanma eğitimi](/en/docs/tutorial-branching)
