---
title: Portal Envanteri
description: "Her sunucunun sağlıklı olup olmadığını tek bakışta görün: makine başına bir durum kartı ve yedek depolama, makine ve yapay zekâ kredisi kullanımı."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: tr
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Portal Envanteri

Envanter, **/account/dashboard** adresindeki portal ana sayfasıdır. İki soruyu tek bakışta yanıtlar: planın ne kadarı kullanılıyor ve her makine sağlıklı mı.

## Kullanım şeridi

Kartların üstündeki şerit, şu sırayla üç kutucuk içerir:

- **Yedek depolama**, barındırılan yedek alanının plan kotasına göre ne kadarının kullanıldığını gösterir. Makineler son 24 saatte başarısız yedek bildirirse kutucuk sayıyı ve kaç makinenin yanıt verdiğini de ekler.
- **Makineler**, sayılan makineleri planın kapsadığı sayıya göre ve kaçının yeni olduğunu gösterir. Yeni bir makine 7 gün sonra sayılır.
- **Yapay zekâ kredisi**, kalan krediyi gösterir. Kuruluş kendi model sağlayıcısını kullanıyorsa `Kendi sağlayıcınız kullanılıyor` yazar.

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

## Bir makinenin ya da deponun sayfası

Her iki sayfa da güncel durumla başlar. Sayılar, sayfa açıldıktan birkaç saniye sonra doğrudan makineden gelir.

Altında en sık yapılan işler yer alır, örneğin kopya alma, sınamalı yedekleme ya da günlüğe bakma. Bu makine ya da depo önceden doldurulmuştur. Ardından makinenin sayfası depolarını listeler, deponun sayfası ise son çalıştırmalarını gösterir. Komutların tam listesi daha aşağıdaki bir satırdan açılır.

**Uygulaması olmayan adlar**, ayarlarda bir makine için adı geçen ama makinede bulunmayan depoları listeler. **Adı kaldır**, makineye bir kez daha bakar ve herhangi bir şeyi değiştirmeden önce sorar.

## Daha fazla iste

Her kullanım kutucuğunda kuruluş yöneticileri için bir **Daha fazla iste** düğmesi bulunur. Düğme, istenen miktarı ve isteğe bağlı bir notu soran bir pencere açar. Gönderildiğinde istek kaydedilir ve kutucuk, düğmenin yerine bekleyen miktarı gösterir. Her tür için aynı anda yalnızca bir istek açık kalır.
