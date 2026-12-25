---
title: "CLI ve sunucu ajanı"
description: "İş istasyonunda ne çalışır, sunucuda ne çalışır ve günlük işler için neden yalnızca rdc yeterlidir."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: tr
sourceHash: "fc35718b4066450d"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# CLI ve sunucu ajanı

Rediacc iki parçadan oluşur. `rdc` CLI iş istasyonunda, Rediacc ajanı ise her sunucuda çalışır. Elle kurulan tek parça `rdc`'dir. Her görev `rdc` üzerinden başlatılır.

| | rdc | Rediacc ajanı |
|---|-----|-------|
| **Çalıştığı yer** | İş istasyonu | Her sunucu |
| **Bağlantı şekli** | SSH | İşleri `rdc`'den alır |
| **Kullanan** | Herkes | `rdc` tarafından yönetilir, elle işletilecek bir şey yoktur |
| **Kurulum** | Elle kurulur | `rdc` tarafından kurulur ve güncel tutulur |

> Günlük işlerin tamamı `rdc` içinde yapılır.

## Birlikte Nasıl Çalışırlar

Her `rdc` komutu işin tamamını iş istasyonundan yürütür:

1. Yerel yapılandırmayı okur (`~/.config/rediacc/rediacc.json`)
2. Sunucuya SSH üzerinden bağlanır
3. Daha yeni bir sürüm gerekiyorsa sunucudaki Rediacc ajanını günceller
4. İşlemi sunucuda çalıştırır
5. Sonucu terminale döndürür

İş akışında elle açılan bir SSH oturumu ya da sunucu tarafında bir kurulum adımı yoktur.

## Normal İşler İçin `rdc` Kullanın

Tüm yaygın görevler iş istasyonundaki `rdc` üzerinden yürütülür:

```bash
# Yeni bir sunucu kur
rdc machine setup server-1

# Depo oluştur ve başlat
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Depoyu durdur
rdc repo down my-app

# Makine sağlığını kontrol et
rdc machine health server-1
```

Adım adım tam bir anlatım için [Hızlı Başlangıç](/tr/docs/quick-start) sayfasına bakın.

Bir sunucuda etkileşimli kabuk için `rdc term connect server-1` komutu bir kabuk açar. İş istasyonu bağlanamadığında acil kurtarma gibi doğrudan sunucu üzerinde çalışmaya yönelik küçük bir komut kümesi [Sunucu Referansı](/tr/docs/server-reference) sayfasında listelenmiştir. Bu komutlar root yetkisi (`sudo`) gerektirir.

## Deneysel: `rdc ops` (Yerel VM'ler)

`rdc ops`, iş istasyonunda yerel bir VM kümesini yönetir:

```bash
rdc ops setup              # Ön koşulları kur (KVM veya QEMU)
rdc ops up --basic         # Minimal küme başlat
rdc ops status             # VM durumunu kontrol et
rdc ops ssh --vm-id 1  # Bridge VM'ye SSH ile bağlan
rdc ops ssh --vm-id 1 -c hostname  # Bridge VM'de komut çalıştır
rdc ops down               # Kümeyi yok et
```

> Yerel adaptör üzerinden çalışır.

Bu komutlar SSH üzerinden değil, yerel olarak çalışır. Tam belgeler için [Deneysel VM'ler](/tr/docs/experimental-vms) sayfasına bakın.

## Rediaccfile Notu

Bir `Rediaccfile`, servislerini bir Rediacc ajanı komutu olan `renet compose -- ...` ile başlatır ve durdurur. Rediaccfile fonksiyonları, ajanın zaten kurulu olduğu sunucuda çalışır; böylece aynı dosya her makinede çalışır.

İş istasyonundan iş yüklerini `rdc repo up` ve `rdc repo down` ile başlatın ve durdurun.
