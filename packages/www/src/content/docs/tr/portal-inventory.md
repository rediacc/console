---
title: Portal Envanteri
description: Yedek depolama, makine yuvaları ve yapay zeka kredisi için kullanım şeridini ve her makine için bir durum kartını içeren Envanter ana sayfası.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: tr
sourceHash: "a3db929d1bd05adc"
sourceCommit: "603cfcbf513eacf735cd0511bb0ffe910b28a252"
---

# Portal Envanteri

Envanter, **/account/dashboard** adresindeki portal ana sayfasıdır. İki soruyu tek bakışta yanıtlar: planın ne kadarı kullanılıyor ve her makine sağlıklı mı.

## Kullanım şeridi

Kartların üstündeki şerit, şu sırayla üç kutucuk içerir:

- **Yedek depolama**, barındırılan yedek alanının plan kotasına göre ne kadarının kullanıldığını gösterir. Makineler son 24 saatte başarısız yedek bildirirse kutucuk sayıyı ve kaç makinenin yanıt verdiğini de ekler.
- **Makine yuvaları**, aboneliğin toplamına göre kullanımdaki yuvaları gösterir. Bir makine, üzerinde bir lisans düzenlenirken veya yenilenirken ve sonrasındaki 5 saat boyunca bir yuva tutar.
- **Yapay zeka kredisi**, kalan krediyi gösterir. Kuruluş kendi model sağlayıcısını kullanıyorsa `Kendi sağlayıcınız kullanılıyor` yazar.

Her kutucuk kendi yanıtı geldiğinde dolar, bu yüzden yavaş bir yanıt diğerlerini hiçbir zaman engellemez.

## Makine kartları

Şeridin altında, kilidi açılmış yapılandırmadaki her makine için bir kart bulunur. Çevrimiçi bir kart şunları gösterir:

- **Datastore**, **Bellek** ve **Konteynerler** göstergeleri.
- İşletim sistemi, vCPU sayısı ve çalışma süresi.
- Duruma göre gruplanmış depolar: çalışan, bağlı veya durdurulmuş.
- **Yedekler**: yedeklenmiş ve doğrulanmış depo sayısı, son çalıştırmanın üzerinden geçen süre ve çalışan bir deponun yedeği yoksa bir uyarı.
- Sertifikalar ve bir sonraki sona erme tarihi, son depolama scrub'ı ve geçerli lisanslar için çipler.

Yanıt vermeyen bir makine, açık ve erişilebilir olup olmadığının kontrol edilmesini öneren bir ipucuyla "Çevrimdışı" kartı olarak görünür. Bir kartın yenile düğmesi yalnızca o makineyi yeniden okur. **Makineyi görüntüle** makinenin kendi sayfasını açar.

Kartlar için yapılandırmanın kilidinin açık olması gerekir. Kilitliyken sayfa, kartların yerine kilit bildirimini gösterir. Plan web konsolunu içermiyorsa sayfa plana giden bir bağlantı gösterir, kilidi açılan yapılandırmada makine yoksa bunu belirtir.

## Daha fazla iste

Her kullanım kutucuğunda kuruluş yöneticileri için bir **Daha fazla iste** düğmesi bulunur. Düğme, istenen miktarı ve isteğe bağlı bir notu soran bir pencere açar. Gönderildiğinde istek kaydedilir ve kutucuk, düğmenin yerine bekleyen miktarı gösterir. Her tür için aynı anda yalnızca bir istek açık kalır.
