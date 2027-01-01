---
title: "Java4Shell: CPU Uygundu, Sunucuda Java Yoktu. Yamadan Önce Maruziyeti Doğrulayın."
description: "CVE-2026-114938 için AVX-512 VBMI destekli bir CPU ve etkilenen bir JDK gerekiyor. Her ön koşulu kontrol etmek, gece yarısı acil durumunu salt okunur bir kontrole dönüştürdü: yamalanacak da fork'lanacak da bir şey yoktu."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - java
  - docker
  - case-study
featured: true
language: tr
audience: "Kendi sunucularında konteyner çalıştıran ve kritik CVE'leri zaman baskısı altında önceliklendiren ekipler"
readerProblem: "İlk ön koşulu tutan kritik bir güvenlik bildirimi acil durum gibi görünür ve gece her şeyi yamamanın kendi riski vardır."
benefit: "Herhangi bir şeyi değiştirmeden önce her ön koşulu kontrol edin; böylece ekip yalnızca açıkta olanı yamalar ve gerisine dokunmaz."
proofSource:
  - packages/www/src/content/blog/en/java4shell-the-cpu-qualified-the-server-had-no-java.md
  - packages/www/src/content/docs/en/security-advisories.md
sourceHash: "8669c8d4cf9a06e1"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **Özet.** Kritik bir CVE yayımlandığında, tutan ilk ön koşul genellikle cevabı belirler ve ekip gecenin bir yarısı yama yaparken bulur kendini. Java4Shell için sunucumuzun CPU'su uygundu, ancak çalışan 43 konteynerin tamamında yapılan tarama hiç Java bulmadı; bu yüzden doğru tepki canlı ortamda hiçbir şeyi değiştirmemekti.
>
> - CPU kontrolü **açıkta** dedi.
> - Çalışma ortamı kontrolü **43 konteynerde 0 Java runtime'ı** buldu; bulması gerekeni bulan bir kontrol taramasıyla doğrulandı.
> - Sunucuda savunmasız bir şey olmadığı için **yamalanacak da fork'lanacak da bir şey yoktu**.

## Sorun

17 Kasım'da araştırmacılar **Java4Shell** açığını (CVE-2026-114938) yayımladı; Oracle ve OpenJDK düzeltmeleri aynı gün çıkardı. Hata, OpenJDK'nın JIT ile derlenen Base64 decoder'ında bir heap out-of-bounds write açığıdır. Hesabı olmayan uzak bir saldırgan bunu bellek bozulmasına ve uygun bir uygulamada kod çalıştırmaya dönüştürebilir.

Önceliklendirme için önemli olan ayrıntılar:

- **Etkilenenler:** düzeltme sürümlerinden önceki OpenJDK 17.0.6 ve sonrası, 21, 25 ve 27. Standart Java 8 ve Java 11 etkilenmiyor.
- **Düzeltilenler:** 17.0.21.1, 21.0.13.1, 25.0.5.1 ve 27.0.1.1. Sonunda `.1` olmadan `17.0.21` bildiren bir runtime hâlâ savunmasızdır.
- **Ön koşullar:** AVX-512 VBMI destekli bir x86-64 CPU, decoder'ı zaten derlemiş bir JIT ve güvenilmeyen girdiden Base64 çözen bir uygulama yolu. ARM etkilenmiyor.
- **Puan:** CVSS 4.0'a göre 9.2. Bir kavram kanıtı herkese açık.
- **Önlem:** JVM'i `-XX:-UseBASE64Intrinsics` ile başlatın.

Donanım ön koşulu kontrol etmesi en kolay olanıdır ve orada durmak en cazip olanıdır. CPU uygunsa içgüdü "bu gece Java olan her şeyi yamala" der; aceleyle yapılan bir gece yükseltmesinin ise kendi riski vardır.

## Ne değişir

- **Her ön koşul kontrol edilir.** Zincir, tutan ilk halkada değil, tutmayan ilk halkada kopar.
- **Boş bir sonuç bir kontrolle doğrulanır.** Hiçbir şey bulmayan bir taramaya, ancak aynı tarama bulması gereken bir şeyi bulduktan sonra güvenilir.
- **Canlı ortam yalnızca açıkta bir şey varsa değişir.** Savunmasız bileşen yoksa iş salt okunur kalır. Fork, bir değişiklikten önceki güvenlik adımıdır; değişiklik yoksa fork'lanacak bir şey de yoktur.

## Nasıl görünür

![Üç ön koşul: CPU uygun, JDK kontrolü başarısız, dolayısıyla girdi yoluna hiç ulaşılmıyor](/img/blog-java4shell-preconditions.svg)

### 1. CPU uygun mu?

```bash
rdc term connect my-server -c "lscpu | grep -o -w -E 'avx512f|avx512bw|avx512vbmi|bmi2' | sort -u"
# avx512bw avx512f avx512vbmi bmi2
```

Dört flag'in dördü de var. Yalnızca bu kontrole bakılırsa sunucu açıkta görünüyordu.

### 2. Yamalanacak herhangi bir Java var mı?

İkinci halka, etkilenen bir JDK'dır. Her deponun konteynerleri, `rdc term connect <repo>` üzerinden her seferinde bir depo olmak üzere sorgulandı:

```bash
for c in $(docker ps --format '{{.Names}}'); do
  docker exec "$c" sh -c 'command -v java && java -version 2>&1 | head -1
    find / -xdev -name libjvm.so 2>/dev/null | head -2'
done
```

`libjvm.so` araması, `PATH` üzerinde olmayan ve bir uygulama klasörünün içine gömülü gelen JVM'leri yakalar; bazı ürünler JDK'larını bu şekilde dağıtır. Sonuç, çalışan 43 konteynerin hepsinde boştu. Sunucunun kendisinde de Java yoktu ve durdurulmuş depolarda Java imajı bulunmuyordu.

### 3. Boş sonucu kanıtlayın

Aynı döngü, bazı konteynerlerde olduğu bilinen `python3` aranarak yeniden çalıştırıldı. Python'u olması gereken her yerde buldu. Tarama çalışıyor; sunucuda sadece Java yoktu.

### 4. Java çalıştıran ekipler için: pin'li ve değişken tag'ler

![Pin'li ve değişken tag: pin'lenmiş Elasticsearch imajı 2023'ten kalma bir JDK taşıdı, değişken tag'ler düzeltmeyle yeniden build edildi](/img/blog-java4shell-pinned-vs-floating.svg)

Herkese açık imajlar tag'in neden önemli olduğunu gösteriyor. Düzeltmeden üç gün sonra, değişken ana sürüm tag'lerindeki imajlar (`cassandra:5.0`, `neo4j:5-community`, `solr:9-slim`) yamalı JDK'larla yeniden build edilmişti. `elasticsearch:8.11.0` gibi tam bir pin ise Kasım 2023'te build edildiği JDK 21.0.1'i hâlâ taşıyor ve o tag'in hiçbir yeniden build'i bunu değiştirmeyecek.

Tam pin'ler, ekibin bilinçli olarak yükselttiği uygulamalar için doğru seçim olmaya devam eder, çünkü çalışan sürümü görünür kılarlar. Ancak kuralın ikinci bir yarısı olmalı: her pin, geride kaldığında onu işaretleyen bir alarma ihtiyaç duyar.

Pin'lenmiş bir ürün için düzeltilmiş bir sürüm çıkana kadar resmi önlem JVM flag'idir. Elasticsearch için bu, `ES_JAVA_OPTS` içine eklenen bir kelimeden ibarettir:

```yaml
environment:
  - "ES_JAVA_OPTS=-Xms${ES_HEAP_SIZE} -Xmx${ES_HEAP_SIZE} -XX:-UseBASE64Intrinsics"
```

![Flag neyi değiştiriyor: JIT, AVX-512 intrinsic'i yerine düz Java decoder'ını kullanmaya devam ediyor](/img/blog-java4shell-intrinsic-flag.svg)

Bir compose dosyasındaki flag, çalışan JVM onu doğrulayana kadar bir iddiadır. Bu seçeneklerle başlatılan bir node, flag'i JVM argümanları arasında listeledi:

```bash
curl -s localhost:9200/_nodes/jvm | jq '.nodes[].jvm.input_arguments | map(select(test("BASE64")))'
# ["-XX:-UseBASE64Intrinsics"]
```

## Kanıt

20 Kasım'da kendi canlı sunucumuzda ölçüldü:

| Kontrol | Sonuç |
|---|---|
| Hatanın gerektirdiği CPU flag'leri | 4'te 4 mevcut |
| Taranan çalışan konteynerler | 43 |
| Bulunan Java runtime'ları | 0 |
| `python3` için kontrol taraması | Beklenen yerlerde bulundu |
| Canlı ortamda yapılan değişiklikler | Yok |

İş, oturum başlamadan önce operatörün verdiği erişimle `rdc` üzerinden çalışan bir yapay zekâ ajanı (Claude Code) tarafından yürütüldü. Sunucudaki her adım bir okumaydı.

## Sınırlar

- **Bu sunucuda Java yoktu; başkalarında olacak.** Sonuç yalnızca taranan sunucu için geçerlidir. Java iş yükleri olan bir ekibin yamaya ya da önlem flag'ine ihtiyacı vardır.
- **Tarama yalnızca aradığını görür.** Yukarıdaki kontroller `PATH` üzerindeki `java` komutunu ve gömülü `libjvm.so` dosyalarını kapsar. Başka bir adla çalışan bir runtime kendi aramasını gerektirir.
- **Önlem geçicidir.** Üreticinin düzeltilmiş sürümü dağıtıldığında flag'i kaldırın.
- **`-XX:UseAVX=2` alternatifi daha geniş kapsamlıdır.** Tüm AVX-512 hızlandırmalarını kapatır ve bir ARM JVM'i bu ayarla başlamayı reddeder; daha dar kapsamlı flag'in daha iyi bir varsayılan olmasının nedeni budur.

## Sonraki adım

Rediacc bu tür maruziyet kontrollerini ekip ve depo bazında yürütür; bir vakanın güvenlik bildiriminden karara nasıl ilerlediğini [güvenlik bildirimleri rehberi](/tr/docs/security-advisories) gösteriyor.
