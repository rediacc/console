---
title: Portal Çalıştırma Ayrıntıları
description: Tek bir çalıştırmanın durumunu, yazarını, süresini, adımlarını ve çıktısını gösteren sayfa ile Yeniden çalıştır ve Şimdi çalıştır düğmeleri.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: tr
sourceHash: "774576272a299b44"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Portal Çalıştırma Ayrıntıları

Kaydedilen her çalıştırmanın **/account/console/runs/:runId** adresinde bir sayfası vardır. Bu sayfaya [Çalıştırmalar](/tr/docs/portal-runs) listesindeki bir satırın **İş ayrıntıları** bağlantısıyla gidilir. Başlık "makinede komut" biçimindedir, altında küçük harflerle çalıştırma kimliği yer alır.

## Kilitli yapılandırma

Bir çalıştırmanın çıktısı, kuruluşun yapılandırma anahtarıyla şifrelenir. Yapılandırma kilitliyken sayfa yalnızca bir kilit ile **Bu çalıştırmayı görmek için kilidi açın** yazısını ve kilit açma istemini gösterir. Yapılandırmanın kilidi açılana kadar çalıştırmayla ilgili hiçbir şey okunmaz veya çizilmez, çünkü komut ve durum bile neyin çalıştığını ele verir.

## Bilgiler

Kilit açıldıktan sonra sayfa şunları listeler:

- **Durum**, metin ve rozet olarak.
- **Çalıştıran**, oturum açmış kullanıcı veya bir ekip arkadaşı.
- **Başlangıç**, tarayıcının yerel saatiyle.
- **Süre**, çalıştırma sürerken **Devam ediyor**.
- **Hata kodu**, başarısız olan bir çalıştırma için.

Bilgilerin altında çalıştırmanın kartı yer alır. Sohbet ve bir komutun sayfası, çalıştırmayı aynı kartla gösterir.

## Sonuç ve çıktı

Kartta iki sekme vardır:

- **Çalıştırma**, adımları, süre bildiren her adımın süresini ve sonucu gösterir. Başarısız bir çalıştırma nedenini ve geride ne bıraktığını söyler.
- **Çıktı**, metni yazdırıldığı haliyle gösterir, en fazla son 8 KB'ı. **Kopyala** metni panoya alır. Çıktı daha uzunsa düğmede **Kopyala (kısmi)** yazar.

Asistanın çalıştırdığı bir komutun kayıtlı çıktısı, **Çıktıyı göster** düğmesine bir kez basılınca açılır, çünkü asistandan gizlenen değerler içerebilir. Hiçbir şey yazdırmayan bir çalıştırma **Kaydedilmiş çıktı yok.** der. Geçerli anahtarın açamadığı çıktı için **Çıktı açılamadı.** yazar.

## Süren bir iş

Hâlâ süren ayrılmış bir çalıştırma, işini makinede izler ve adımlar geldikçe kartta görünür. Biten bir çalıştırma yürütücüye hiç sormaz, böylece işi artık tanımayan bir makine kayıtlı bir yanıtı hataya çeviremez.

## Yeniden çalıştır ve Şimdi çalıştır

**Yeniden çalıştır**, kayıtlı komut satırını asistanın metin kutusuna yazar ve hiçbir şey çalıştırmaz, bu yüzden Enter'a basıldığında olağan denetimlerin hepsi geçerlidir. Gizli bilgi maskelemesinin kaldırdığı seçenekler boş bırakılır ve **Yeniden girin** başlığı altında adlandırılır, bu sürümde artık bulunmayan seçenekler ise atlanır ve onlar da adlandırılır. Düğme çalıştırma yanıt verene kadar bekler, komut artık yoksa nedeniyle birlikte devre dışı kalır.

**Şimdi çalıştır** yalnızca çalıştırmanın yazarına görünür ve yalnızca yıkıcı olmayan, maskelenmiş bağımsız değişkeni bulunmayan bir komut için çıkar. Tek tıklama kayıtlı bağımsız değişkenleri gönderir ve yeni çalıştırmanın sayfasını açar. Asistanın başlattığı bir çalıştırmada bunun yerine **Sohbeti aç** sunulur.

## Kullanılamayan çalıştırmalar

30 gün sonra silinmiş, hiç var olmamış veya görüntüleyenin göremeyeceği bir ekibe ait olan çalıştırma tek bir tarafsız sayfa alır: **Bu çalıştırma kullanılamıyor. Çalıştırmalar 30 gün saklanır.** ve **İşlere dön** bağlantısı. Yanıt her durumda aynıdır, bu yüzden başka bir ekibin çalıştırmaları hakkında hiçbir şey ele vermez. Başka bir nedenle başarısız olan bir okuma bir cümle ve yalnızca yeniden okuyan **Yeniden yükle** düğmesini gösterir.
