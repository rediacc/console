---
title: "Bir Yapay Zekâ Ajanının ya da Bir Ekip Arkadaşının Çalışan Bir Uygulamada Neyi Değiştirdiğini Kabul Etmeden Önce Görün"
description: "rdc repo diff, bir fork'un değiştirdiği her dosyayı git status biçiminde listeler; böylece çalışan bir uygulamadaki değişiklik canlı ortama ulaşmadan önce incelenir."
author: Rediacc
publishedDate: 2026-05-28T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - ai-agents
  - code-review
  - disaster-recovery
  - cli
featured: false
language: tr
audience: "Yapay zekâ ajanlarının ya da ekip arkadaşlarının canlı ortamın kopyalarını değiştirmesine izin veren ve sonucu yayına girmeden önce incelemesi gereken ekipler"
readerProblem: "Bir ajan ya da bir meslektaş çalışan bir uygulamanın kopyası üzerinde çalıştıktan sonra, tam olarak hangi dosyaların, ayarların ya da verilerin değiştiğini kimse söyleyemez."
benefit: "Bir fork'un değiştirdiği her şeyin git tarzı bir dosya listesi; maliyeti uygulamanın boyutuna değil, değişikliğin boyutuna bağlıdır."
proofSource:
  - packages/www/src/content/docs/en/repo-diff.md
  - packages/www/src/content/docs/en/ai-agents-json-output.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
sourceHash: "fc0fb91df64386a7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **Özet.** Bir yapay zekâ ajanının ya da bir meslektaşın canlı ortamın bir kopyası üzerinde çalışmasına izin veren ekipler, sonunda hep aynı soruyla karşılaşır: tam olarak ne değişti? `rdc repo diff` bu soruyu git kullanıcılarının zaten okuduğu dosya listesiyle (A, M, D, R) cevaplar. Maliyeti değişikliğe bağlıdır; aynı düzenlemelere sahip 1 GB'lık ve 100 GB'lık bir uygulama aynı sürede karşılaştırılır.

## Sorun

Çalışan bir uygulamanın fork'u, riskli bir değişiklik için güvenli yerdir: bir yapay zekâ ajanı bir düzeltme dener, bir ekip arkadaşı bir yükseltmeyi test eder, bir geri yükleme kontrol için oraya iner. Zor kısım sonra gelir. Herhangi bir şey canlı ortama geri dönmeden önce, birinin bu çalışmanın neye dokunduğunu bilmesi gerekir.

Bir diff olmadan seçenekler zayıftır. İki kopyayı da bağlayıp her dosyayı elle karşılaştırmak, uygulama büyüdükçe daha uzun sürer. Ajanın kendi özetine güvenmek, kanıta değil bir iddiaya güvenmektir. Ya da incelemeyi atlayıp yayına almak; "küçük bir düzeltme" kimsenin görmediği değişmiş bir yapılandırmayı böyle yayına taşır.

## Ne değişir

- **Çalışan altyapı için bir inceleme adımı.** Fork dal, diff ise incelemedir. Değişiklik kümesi kabul edilmeden önce görünür.
- **Tanıdık çıktı.** Eklenen, değiştirilen, silinen ve yeniden adlandırılan dosyalar `git status --short` biçiminde; istenirse dosya başına boyutlar ve metin farkları da gelir.
- **Maliyet değişikliğe bağlıdır.** Komut, iki kopyanın paylaşmadığı kısımları karşılaştırır; böylece büyük bir uygulamadaki küçük bir değişiklik hızlı kalır.
- **Her yerde güvenle çalıştırılabilir.** Diff salt okunurdur ve iki kopyayı da barındıran makinede çalışır.

Tüm seçenekler [repo diff başvurusunda](/tr/docs/repo-diff) yer alıyor.

## Nasıl görünür

Bir ajan `orders` uygulamasını fork'ladı, fork içinde bir düzeltme uyguladı ve durdu. İnceleme tek bir komutla başlar:

```bash
rdc repo diff orders:fix-checkout
```

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

Ajanın kendisi için aynı sonuç JSON olarak da alınabilir; böylece onay istemeden önce kendi değişiklik kümesini raporlayabilir:

```bash
rdc repo diff orders:fix-checkout -o json
```

Diğer görünümler de aynı incelemeye hizmet eder:

```bash
rdc repo diff orders:fix-checkout --stat             # bytes and blocks changed per file
rdc repo diff orders:fix-checkout --name-only        # bare path list
rdc repo diff orders:fix-checkout --content hello.txt  # unified diff of one text file
rdc repo diff orders:fix-checkout --base orders:latest # compare with any related copy
```

### Ajan incelemesi

Yayına almadan önce diff'ini gösteren bir ajan, ekibin canlı ortama yaklaştırabileceği bir ajandır. Etki alanı iddia edilmez, incelenebilir. İnceleyen kişi listeyi okur, önemli olan metin farklarını açar ve fork'u onaylar ya da siler.

### Kurtarma provası

Aynı komut, canlı ortama dokunmadan bir geri yüklemeyi kontrol eder. Bir yedeği ayrı bir kopyaya geri yükleyin, sonra onu canlı uygulamayla karşılaştırın. Liste, geri yüklemenin beklenen dosya kümesini getirip getirmediğini ve yedekten bu yana neyin farklılaştığını gösterir. Bir yedeğin geri yüklenebildiğini düzenli olarak kontrol etmek için `rdc backup verify orders --restore-test` tüm döngüyü yapar ve kopyayı siler ([yedekleri doğrulama](/tr/docs/backup-restore-verify)).

## Kanıt

- **Süreyi boyut belirlemez.** Maliyet değişen blok sayısına bağlıdır; aynı düzenlemelere sahip 1 GB'lık ve 100 GB'lık bir depo aynı sürede karşılaştırılır ([repo diff başvurusu](/tr/docs/repo-diff)).
- **1 GB'lık bir depoda tek dosya.** Yukarıdaki çıktı, tek bir dosyası düzenlenmiş 1 GB'lık bir test deposunda (burada adı `orders` olarak değiştirildi) yapılan gerçek bir çalıştırmadan geliyor. Diff tam olarak o dosyayı raporladı.
- **Varsayılan olarak doğru.** Değişmiş olarak işaretlenen her dosya, iki taraftaki içeriği karşılaştırılarak doğrulanır. Hız, nadir bir yanlış pozitiften daha önemli olduğunda `--fast` bu doğrulamayı atlar.

## Sınırlar

- **Yalnızca ilişkili kopyalar.** İki tarafın ortak bir atası olmalıdır; örneğin bir fork ve onun üst deposu. Birbiriyle ilişkisiz iki depo karşılaştırılamaz; tıpkı ilişkisiz geçmişler arasındaki bir `git diff`'in pek anlam taşımaması gibi.
- **Yalnızca metin farkları.** `--content` metin dosyaları için birleşik bir fark gösterir. İkili dosyalar `Binary files differ` raporlar.
- **Yeniden adlandırmalar dosya kimliğini izler.** Silinip yeni bir adla yeniden oluşturulan bir dosya, yeniden adlandırma olarak değil, bir silme ve bir ekleme olarak görünür.
- **Yoğun değişiklik onu yavaşlatır.** Çok sayıda rastgele yazma görmüş bir dosya sistemini taramak, az bayt değişmiş olsa bile daha uzun sürer; milisaniyeler yerine saniyeler. Yine de uygulamanın boyutundan bağımsızdır.

## Sonraki adım

[repo diff başvurusunu](/tr/docs/repo-diff) izleyerek bir uygulamayı fork'layın, bir dosyayı değiştirin ve diff'i çalıştırın.
