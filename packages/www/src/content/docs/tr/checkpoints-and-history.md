---
title: "Kontrol noktaları ve geçmiş"
description: "Bir kontrol noktasının neyi kaydettiği, geçmişin ve değişikliklerin nasıl okunacağı, yeni bir kopyada nasıl geri dönüleceği ve her kontrol noktasının planınızda neye mal olduğu."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: tr
sourceHash: "895d77c23b59d58b"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Kontrol noktaları ve geçmiş

**Kontrol noktası**, bir deponun tamamının kaydedilmiş durumudur: uygulama, veritabanı ve dosyaları bir arada. `rdc repo commit`, depo boyutu ne olursa olsun bir kontrol noktasını bir anda alır; çünkü kontrol noktası değişmemiş tüm veriyi çalışma kopyasıyla paylaşır. Kontrol noktaları bir operatöre veya onun için çalışan bir yapay zekâ ajanına okunabilir bir geçmiş, neyin değiştiğini görmenin bir yolunu ve güvenli bir geri dönüş yolu sunar.

## Kontrol noktası nedir

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Çalışma kopyası bağlı olmalıdır ve çalışıyor olabilir. Kontrol noktası bir mesajı, bir yazarı, zamanı ve üst kontrol noktasını kaydeder; böylece kontrol noktaları bir geçmiş oluşturur. Çalışma kopyası değişmeden devam eder. Komut, kontrol noktasının GUID'ini yazdırır ve kontrol noktasının nerede bulunduğunu yerel yapılandırmaya kaydeder.

Kontrol noktası salt okunurdur. Bağlanamaz veya başlatılamaz ve sonradan hiçbir şey onu değiştiremez; onu güvenilir bir dönüş noktası yapan da budur. Birini çalıştırmak veya düzenlemek için onu yeni bir kopyaya checkout edin (bkz. [Geri dönme](#go-back)).

## Çökme tutarlı

Çalışan bir uygulamanın kontrol noktası çökme tutarlıdır: ani bir elektrik kesintisinin diskte bırakacağı durumu içerir. Günlük veya write-ahead log kullanan veritabanları (PostgreSQL, MySQL, SQLite ve diğerlerinin çoğu), bir elektrik kesintisinden sonra olduğu gibi, bir sonraki başlatmada bu durumdan toparlanır. Henüz uygulamanın belleğinde olan yazmalar kontrol noktasında yer almaz. Tamamen durgun bir durum için commit etmeden önce uygulamayı `rdc repo down` ile durdurun.

## Geçmişi okuma

```bash
rdc repo log my-app:work
```

`log`, bir çalışma kopyasının arkasındaki kontrol noktalarını en yeniden başlayarak, her birinin mesajı, yazarı ve zamanıyla listeler. Yalnızca geçmiş kayıtlarını okur; bu yüzden hiçbir şeyin kilidini açmaz ve kaç kontrol noktası olursa olsun hızlı kalır.

## Neyin değiştiğini görme

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff`, birbiriyle ilişkili iki durum arasında (örneğin bir kontrol noktası ile çalışma kopyası ya da iki kontrol noktası) eklenen, değiştirilen, silinen veya yeniden adlandırılan dosyaları listeler. Deponun verisini okumadan çalışır; bu yüzden maliyeti deponun boyutunu değil, değişikliğin boyutunu izler. `--content <path>`, tek bir metin dosyasının satır farkını gösterir. Tüm seçenekler için [rdc repo diff](/en/docs/repo-diff) sayfasına bakın.

## Geri dönme

Geri dönmek hiçbir şeyin üzerine yazmaz. `checkout`, bir kontrol noktasını **yeni** ve yazılabilir bir kopyaya kopyalar; çalışma kopyası ve tüm kontrol noktaları olduğu gibi kalır:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

İlk argüman, çalışma kopyasındaki bir dal adı (bkz. [Dal adları](#branch-names)) veya `--from` olmadan, bir kontrol noktasının `rdc repo commit` ve `rdc repo log` tarafından yazdırılan tam GUID'idir. `<guid>@<machine>` biçiminde yazıldığında kontrol noktasını tutan makineyi de belirtir. Yeni kopyayı başlatın, kontrol edin, ardından saklayın ya da silin. Üretimin yerini alması gerektiğinde `rdc repo promote my-app:rollback-test` onu üretim deposu yapar. Promote, üretimdekinin yerine geçtiği için yıkıcıdır; bu yüzden bir grand depoyu değiştirir ve her zaman onay ister: yapılandırma [Yapılandırma Depolama](/en/docs/config-storage) içindeyse bir passkey dokunuşu.

## Birleştirme

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Birleştirme bilerek kaba tutulmuştur. `--resolve` olmadan hedef, kaynağın durumunu bütünüyle alır. `--resolve ours` veya `--resolve theirs` ile bir tarafta değişen dosyalar o taraftan gelir; her iki tarafta da değişen dosyalar ise bayrağın belirttiği taraftan bütün olarak alınır. Satır düzeyinde birleştirme ve çakışma işaretçileri yoktur. Bkz. [Birleştirme ve temizleme](/en/docs/repo-branching-merge).

## Temizleme

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Hiçbir şey otomatik olarak silinmez: saklama politikası yoktur. Bir kontrol noktası yalnızca kendisinden sonra değişen veri için disk kullanır, ancak bu birikir; bu yüzden `gc` çalışana kadar depolama her kontrol noktasıyla büyür. `gc`, hiçbir dal adının ve hiçbir `HEAD`'in ulaşmadığı kontrol noktalarını siler ve bunu yalnızca `--apply` ile yapar. Bir promote işleminin yerine yenisini koyduğu verilere, yani `pre-promote-` etiketli girdilere dokunmaz.

## Dal adları

```bash
rdc repo branch my-app:work --branch before-migration
```

Dal adı, bir çalışma kopyasının en son kontrol noktasını gösterir; böylece `checkout` GUID yerine bu adı kullanabilir. Dal adları, `HEAD` ve geçmiş konumların kaydı makinede değil, yerel CLI yapılandırmasında yaşar; bu, git'in nesneler ile referanslar arasında yaptığı ayrımın aynısıdır. Bir kontrol noktasını başka bir makineye push etmek kontrol noktasını gönderir, dal adlarını göndermez.

## Yapay zekâ ajanları için

[MCP sunucusu](/en/docs/ai-agents-mcp) aynı işlemleri araç olarak sunar: `repo_commit`, `repo_log`, `repo_diff` ve `repo_checkout`. Bir ajan riskli bir adımdan önce kontrol noktası alabilir, çalışmasının neyi değiştirdiğini okuyabilir ve üretime dokunmadan yeni bir kopyada bir kontrol noktasından yeniden başlayabilir. Bir üretim deposunu değiştirmek, bir insan buna izin vermedikçe reddedilmeye devam eder; bkz. [Yapay zekâ ajanı güvenliği](/en/docs/ai-agents-safety).

## Bir kontrol noktası neye mal olur

Her kontrol noktası kendi lisansı olan yeni bir depodur; her checkout da öyle.

- **Hesapla** (Ücretsiz hesap veya ücretli bir plan), her kontrol noktası ve her checkout, planın aylık hakkından bir sunucu kurulumu kullanır. [Plan sınırları](/en/docs/subscription-licensing) aylık kurulum sayılarını listeler. Bir kontrol noktası tam olarak bir kurulum kullanır; lisansını sonradan yenilemek hiç kurulum kullanmaz.
- **Kontrol noktaları depo sınırına sayılmaz.** Sınır yalnızca özgün depoları sayar; bu yüzden uzun bir geçmiş hiçbir planı sınırın üzerine çıkarmaz.
- **Hesap olmadan** (Ücretsiz Lisans), her kontrol noktası ve her checkout, bir makinenin aynı anda tutabileceği 3 Ücretsiz Lisanstan birini kullanır; her biri 48 saat geçerlidir.

Daha fazla kontrol noktası, ücretli bir plana geçmek için bir nedendir: daha büyük kurulum hakkı, örneğin her ajan çalıştırmasından önce bir tane olmak üzere sık alınan kontrol noktalarını karşılar.

**İlgili:** [Git benzeri dallanma](/en/docs/repo-branching), [rdc repo diff](/en/docs/repo-diff), [Dallanma eğitimi](/en/docs/tutorial-branching), [Yapay zekâ ajanı güvenliği](/en/docs/ai-agents-safety).
