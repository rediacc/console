---
title: "Güvenlik Duyuruları: Denetimler ve Düzeltmeler"
description: "Etkilenen bir depo için maruz kalma denetimi ve ajanın sunduğu düzeltme stratejileri, her birinin veriye ne yaptığı ve prova fork'undan önce sorulan sorular."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: tr
sourceHash: "66174d75f0915d59"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Güvenlik duyuruları: denetimler ve düzeltmeler

Maruz kalma denetimi, bir deponun etkilenip etkilenmediğini söyler. Etkilendiğinde ajan uygun stratejileri, önerileni başa koyarak, kendi yanıtınız için bir alanı olan tek bir soru kartı olarak sunar. Veri kaybı her seçenekte belirtilir. Kartı bir ekip yöneticisi yanıtlar ([Güvenlik duyuruları](/en/docs/security-advisories#approvals)).

## Maruz kalma denetimi

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Denetim, duyurunun sondasını model çağırmadan konteynerler üzerinde çalıştırır. Bir sonda yalnızca izin listesindeki ikili dosyaları kullanarak bir sürümü, bir ortam değerini, bir yapılandırma eşleşmesini ya da bir konteynerin maruz kalmasını okur ve imzası önce doğrulanır. Her konteyner bir karar alır.

| Karar | Anlamı |
|---|---|
| Exposed | Etkilenmiş ve erişilebilir |
| Vulnerable, unreachable | Etkilenmiş ama erişilemez |
| Unaffected | Etkilenmemiş |
| Unknown | Okunamadı; asla güvenli sayılmaz |

Bir depo okunamadığında komut `1` koduyla çıkar.

## Stratejiler

| Strateji | Ne olur | Veri kaybı |
|---|---|---|
| Bir fork'ta prova, ardından yerinde uygulama | Düzeltme önce bir fork'ta, ardından bir anlık görüntüden sonra depoda çalışır. Önerilen | Başarıda yok. Geri almada sonraki yazmalar kaybolur |
| Anlık görüntüyle yerinde | Anlık görüntü, uygulama, doğrulama. Yama düzeyi yükseltmeler için | Geri almada sonraki yazmalar kaybolur |
| Bir fork'ta düzeltme, ardından yükseltme (promote) | Fork yükseltilir ve eski veri bir yedek fork olarak korunur | Fork ile promote arasındaki yazmalar. Kart boşluğu dakika olarak belirtir |
| Yazma dondurmasıyla promote | Yazmalar donar, son bir fork düzeltilir ve yükseltilir, ardından yazmalar sürer | Yok. Kesinti dondurma süresine eşittir |
| Yetişme birleştirmesiyle promote | Fork'tan sonraki değişiklikler promote'tan önce birleştirilir | Olası, çünkü birleştirme dosyalar üzerinde çalışır. Veritabanı birimi olan depolar için kapalı |
| Rota anahtarlamasıyla blue-green | Trafik düzeltilmiş fork'a geçer ve hemen geri dönebilir | Fork'un görmediği yazmalar |
| Canary | Trafiğin ağırlıklı bir payı önce düzeltilmiş imaja gider. Yalnızca küme depoları | Yok |
| Önce yedek | Yedekle, yerinde uygula, başarısızlıkta geri yükle | Bir geri yükleme sonraki yazmaları kaybeder |
| Yükseltmeden hafifletme | Bir yapılandırma değişikliği tetikleyiciyi kaldırır | Veri değil, erişilebilirlik |
| Atla, ertele veya riski kabul et | Vaka durumu bir gerekçeyle değişir | Yok |

## Bir prova fork'undan önce

Ajan iki soru sorar ve en dar seçenek önerilir:

1. Fork'un **ağ çıkışı**: yalnızca kayıt defteri, kayıt defteri artı listelenen ana makineler, açık internet veya hiçbiri.
2. **Veri bağlaması**: fork'un verisinin salt okunur bağlanıp bağlanmayacağı.

Ana düzeltme istemi, sohbette "Prompt from Rediacc, revision N" olarak salt okunur görünür.

## Seçim

- Depo yeniden oluşturulamayacak veri tutuyorsa provayı tercih edin.
- Hiçbir yazmanın kaybolmaması gerekiyorsa ve kısa bir kesinti kabul edilebilirse yazma dondurması kullanın.
- Henüz düzeltilmiş bir sürüm yoksa hafifletme kullanın.

## İlgili sayfalar

- [Güvenlik duyuruları](/en/docs/security-advisories)
- [Fork'lar](/en/docs/repositories)
- [Yedekleme ve geri yükleme](/en/docs/backup-restore)
