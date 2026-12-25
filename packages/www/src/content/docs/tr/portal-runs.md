---
title: Portal Çalıştırmaları
description: Kuruluşun makinelerinde çalıştırılan tüm komutları, filtre çiplerini, adım çubuğunu ve her çalıştırmanın ayrıntılarına giden bağlantıyı içeren Çalıştırmalar sayfası.
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: tr
sourceHash: "41c233d3f61b1471"
sourceCommit: "d86b56316d33410a7b2c8044bcf09199594ab3aa"
---

# Portal Çalıştırmaları

Çalıştırmalar, **/account/console/runs** adresindeki komut geçmişidir. Kuruluşun yürütücüsünün çalıştırdığı her komut bir satır bırakır, bu yüzden sayfa için bir makine belirtmeniz gerekmez. Başarısız olan bir çalıştırma ile hemen biten bir çalıştırma da diğerleri gibi listelenir.

## Filtre çipleri

Dört çip listeyi daraltır. Aynı anda yalnızca biri etkindir ve çipi değiştirmek listeyi yeniden en yeni çalıştırmadan başlatır:

- `Benimkiler`, oturum açmış kullanıcının başlattığı çalıştırmaları listeler. Sayfa açıldığında seçili gelir.
- **Ekip**, kullanıcının ekibinin çalıştırmalarını listeler.
- **Çalışan**, hâlâ süren çalıştırmaları listeler.
- **Başarısız**, hatayla biten çalıştırmaları listeler.

Tablonun üstündeki metin kutusu, yüklenmiş satırları komuta, makineye veya depoya göre süzer.

## Çalıştırma listesi

Satırlar en yeniden eskiye doğru gelir, sayfa başına 25, 50 veya 100 satır olur ve **Önceki** ile **Sonraki** düğmeleriyle gezilir. Sayfa toplam sayıyı göstermez, çünkü kuruluşun tüm çalıştırmalarını saymak listenin değerinden pahalıya gelirdi. Geçerli sayfa birkaç saniyede bir yeniden okunur, böylece süren bir satır yeniden yükleme gerekmeden yürütücüyle birlikte ilerler.

Her satırda şunlar görünür:

- **Komut**, komut yolu, örneğin bir `repo up` çalıştırması.
- **Makine**, çalıştırmanın yapıldığı makine, makine belirtmeyen çalıştırmada boş.
- **Durum**, bir rozet olarak: Çalışıyor, Ayrıldı, Başarılı, Uyarılar, Başarısız, İptal edildi veya Kayıp. Kayıp, yürütücünün çalıştırmayı bildirmeyi bıraktığı ve sonucunun bilinmediği anlamına gelir.
- **Başlatıldı**, göreli zaman olarak.
- **Adımlar**, süreli adım bildiren bir çalıştırma için yığılmış çubuk. Çubuğu açmak adımları en yavaştan başlayarak listeler.
- **İş ayrıntıları**, [çalıştırmanın kendi sayfasına](/tr/docs/portal-run-detail) giden bağlantı.

Çip ve metne uyan çalıştırma olmadığında tablo satır göstermek yerine bunu söyler. Çalıştırmalar 30 gün saklanır ve sonra silinir, bu yüzden daha eski geçmiş listelenmez.
