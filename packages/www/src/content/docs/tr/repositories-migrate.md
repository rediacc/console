---
title: "Bir depoyu taşıma"
description: "Bir depoyu en az kesintiyle başka bir makineye canlı taşıyın ve başarısız işlemlerden sonra kalıntıları temizleyin."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: tr
sourceHash: "b5faaa7a5979dccf"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Bir depoyu taşıma

`rdc repo migrate`, bir depoyu çalışmaya devam ederken bir makineden diğerine taşır. Kesinti, veri ne kadar hızlı yazıldığına bağlı olarak genellikle saniyelerden birkaç dakikaya kadar son eşitlemeyle sınırlıdır.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Bir taşıma nasıl çalışır

1. **Ön kopya.** Depo kaynakta çalışmaya devam ederken veri aktarılır.
2. **Geçiş.** Depo kaynakta durur, son bir geçiş kalan değişiklikleri eşitler ve depo hedefte başlar.
3. **Anahtarlama.** Yönlendirme yeni makineye işaret eder ve `--skip-dns` verilmedikçe DNS güncellenir.

Varsayılan olarak, taşıma başarılı olunca kaynak imajlar silinir. Onları korumak için `--keep-source` verin.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Seçenekler

| Seçenek | Açıklama |
|---|---|
| `--to <place>` | Hedef makine veya küme |
| `--provision <provider>` | Önce hedefi `hetzner` veya `linode` gibi bir bulut sağlayıcı üzerinden sağlar |
| `--checkpoint` | Süreç belleğini CRIU ile yakalar ve geri yükler |
| `--bwlimit <limit>` | `12.5M`, `12Mi` veya `100Mbps` gibi aktarım sınırı |
| `--skip-dns` | DNS kayıtlarını değiştirmez |
| `--keep-source` | Başarılı bir taşımadan sonra kaynak imajları korur |
| `--delta-base <guid>`, `--strategy <strategy>` | Geçiş deltasının gelişmiş denetimi. Bkz. [delta aktarımı](/en/docs/repo-branching-delta) |

## Push mu taşıma mı

| | `repo push` | `repo migrate` |
|---|---|---|
| İşlem | Kopyalama | Taşıma |
| Sonrasında kaynak | Değişmez | `--keep-source` olmadıkça kaldırılır |
| Kesinti | Yok | Kısa geçiş |
| DNS güncellemesi | Hayır | Evet, `--skip-dns` olmadıkça |
| Tipik kullanım | Yedek, staging klonu | Makine değişimi |

## Kalıntıları temizleme

Depoları sildikten veya başarısız işlemlerden kurtulduktan sonra yetim bağlama dizinleri ve kilit dosyaları kalabilir. Önizleyin, ardından kaldırın:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Yalnızca eşleşen depo imajı olmayan kaynaklar kaldırılır ve boş olmayan bağlama dizinleri asla kaldırılmaz. Tüm seçenekler için bkz. [Temizleme](/en/docs/pruning).

## İlgili sayfalar

- [Depolar](/en/docs/repositories)
- [Canlı taşıma eğitimi](/en/docs/tutorial-live-migration)
- [Taşıma rehberi](/en/docs/migration)
