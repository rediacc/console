---
title: "rdc repo diff"
description: "İki ağacı elle gezmeden veya bağlamadan, copy-on-write fork'lanmış iki depo arasında git tarzı, dosya düzeyinde bir fark gösterin."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: tr
sourceHash: "e9e14218b4e35ca9"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# rdc repo diff

`rdc repo diff`, ilişkili iki depo arasında değişen dosyaları listeler: bir fork ile üst deposu ya da ortak bir copy-on-write atayı paylaşan herhangi iki depo. Komut salt okunurdur. Makinede çalışır ve maliyeti depo boyutuna değil, değişen blok sayısına bağlıdır; bu yüzden aynı düzenlemelere sahip 1 GB'lık ve 100 GB'lık bir depo aynı sürede biter.

## Ne zaman kullanılır

- Değişikliği geri birleştirmeden önce, üretimin bir fork'unda bir yapay zeka ajanının hangi dosyalara dokunduğunu görün.
- Bir geri yüklemeden sonra beklenen dosya kümesinin geldiğini ve başka hiçbir şeyin kaymadığını doğrulayın.
- Uzun ömürlü bir fork'un biriken sapmasını inceleyin.

Her iki tarafın da ortak bir copy-on-write atası olmalıdır; bu yüzden ilgisiz depolar karşılaştırılamaz.

## Fark çalıştırma

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Konumsal referans hedeftir (yeni taraf). `--base` eski taraftır ve varsayılan olarak yerel yapılandırmada kayıtlı üst depodur.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` eklenmiş, `M` değiştirilmiş, `D` silinmiş ve `R` yeniden adlandırılmış anlamına gelir.

## Seçenekler

| Seçenek | Açıklama |
|---|---|
| `--base <ref>` | Karşılaştırılacak depo |
| `--name-only` | Satır başına bir yol, durum harfi yok |
| `--stat` | Dosya başına bayt ve blok değişimi, bir toplamla |
| `--content [path]` | Tek bir metin dosyasının birleşik farkı. İkili dosyalar `Binary files differ` bildirir |
| `--fast` | İçerik doğrulamasını atlar. Daha hızlıdır, ancak bir dosya fazladan değiştirilmiş olarak bildirilebilir |
| `-o json` | Betikler ve ajanlar için yapılandırılmış çıktı |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON çıktısı

Sonuç, standart zarfın `data` alanındadır ([JSON çıktı başvurusu](/en/docs/ai-agents-json-output)): `added`, `modified`, `deleted` ve `renamed` sayıları, `total_bytes_changed` ve bir `entries` dizisi. İlerleme stderr'e gider; böylece stdout `jq` için temiz kalır.

| Girdi alanı | Açıklama |
|---|---|
| `status` | `A`, `M`, `D` veya `R` |
| `path`, `old_path` | Hedef taraftaki yol. `old_path` yeniden adlandırmalarda görünür |
| `type` | `file`, `dir`, `symlink` veya `other` |
| `old_size`, `size` | Her taraftaki bayt cinsinden boyut |
| `bytes_changed`, `blocks_changed` | Tam bloklara yukarı yuvarlanmış değişen veri miktarı |
| `content_changed` | Yalnızca üst veri değil, içeriğin değişip değişmediği |
| `mode_changed`, `uid_changed`, `gid_changed` | Doğru olduğunda eski ve yeni değerin yanında verilen üst veri değişiklikleri |
| `old_target`, `new_target` | Değişen sembolik bağlantılar için hedefler |

## Sınırlamalar

- Yeniden adlandırma yalnızca aynı dosya kimliğini koruduğunda algılanır. Sil ve yeniden oluştur, bir silme artı bir ekleme olarak görünür.
- `--content` yalnızca metin dosyalarını işler.
- Aşırı parçalanmış bir dosya sistemi, az bayt değişse bile çalıştırmayı uzatır.

## İlgili sayfalar

- [Git benzeri dallanma](/en/docs/repo-branching)
- [Depolar](/en/docs/repositories)
- [Şifreli disk imajları için Git diff](/en/blog/git-diff-for-encrypted-disk-images)
