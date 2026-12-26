---
title: "Adli Bilişim: Algılama"
description: "Adli bilişimin anormal trafiği nasıl işaretlediği, bir depoyu tam yakalamaya nasıl geçirdiği ve sahipleri ile yöneticileri nasıl uyardığı."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: tr
sourceHash: "1863590d94209bbb"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Adli bilişim: algılama

Tek başına yakalama, yalnızca biri baktıktan sonra neler olduğunu gösterir. Algılama kayıtlara geldikleri anda bakar; böylece veri dışarı taşımaya başlayan bir depo, olay sürerken işaretlenir. Her depo, hepsi için sabit bir eşikle değil, kendi geçmişiyle karşılaştırılır. Rediacc'ın barındırdığı hesaplarda algılama planlanıyor ve henüz kullanıma sunulmadı.

## Ani artış tetikleyicisi

Her yakalama seviyesinde bir tetikleyici, dakika başına giden baytları izler. Bir dakika, deponun kendi hareketli ortalamasının on katını ve 50 MiB'ı aştığında depo 24 saatliğine `full` yakalamaya geçer. Tetikleyicinin önce 24 saatlik gözleme ihtiyacı vardır. Tetiklenen bir dakika ortalamayı beslemez; böylece tek bir veri sızdırma, bir sonrakini yakalaması gereken taban çizgisini yükseltemez.

Tetikleyici makinede çalışır; bu yüzden çevrimdışıyken bile anında tepki verir.

## Sunucu tarafı algılayıcılar

Hesap sunucusu, gelen kayıtlar üzerinde kendi algılayıcılarını çalıştırır; böylece algılama, ele geçirilmiş bir makineden sağ çıkar. Hiçbir dil modeli tek tek kayıtları okumaz.

| Algılayıcı | Neyi arar |
|---|---|
| Haftanın saati taban çizgileri | O saat için deponun olağan ritminin dışındaki baytlar, bağlantılar, hedefler, DNS adları ve süreçler |
| Akış yeniliği | Daha önce görülen akışlara benzemeyen bir akış |
| Toplu aykırı değerler | Skoru aykırı değer çıkan bir akış toplu kaydı ve skoru yönlendiren özellikler |
| İlk görülme | Daha önce açmadığı hassas bir dosyayı açan bir süreç |

Her bulgu, onu üreten nedenleri listeler ve açıklaması bu nedenlerden oluşturulur.

## Uyarılar

Bir bulgu, sahiplere, yöneticilere ve güvenlik iletişim kişisine bir portal bildirimi ve e-posta olur. Çevrimdışı bir makinedeki bulgu, o makinenin deposunu `full` yapar ve bağlantı geri geldiğinde özgün algılama zamanıyla iletilir.

## Algılayıcı güncellemeleri

Algılayıcı parametreleri imzalı paketler olarak gelir ve imzasız ya da daha eski bir paket reddedilir. İnternete kapalı kurulumlar aynı imzalı paketi `rdc server bundle` ile alır; `--no-models` verilmedikçe.

## Sonraki adımlar

1. İşaretlenen akışları zaman çizelgesinde görmek için depoda bir soruşturma açın.
2. Kanıtı dondurmak için bir olay bildirin ([Olay müdahalesi](/tr/docs/incident-response)).

## İlgili sayfalar

- [Adli Bilişim](/tr/docs/forensics)
- [Olay müdahalesi](/tr/docs/incident-response)
