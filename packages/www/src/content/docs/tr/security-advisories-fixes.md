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
sourceHash: "3d13867263b71051"
sourceCommit: "fbaba986ab16064d5a009ec985e70b8ca47ba65d"
---

# Güvenlik duyuruları: denetimler ve düzeltmeler

Maruz kalma denetimi, bir deponun etkilenip etkilenmediğini söyler. Aşağıdaki stratejiler, etkilenen bir depo için tanımlanmış düzeltmelerdir ve her birinin veri kaybı belirtilmiştir. Bunları ajanda sunan soru kartı ile bir düzeltmenin ekip yöneticisi onayı ([Güvenlik duyuruları](/tr/docs/security-advisories#approvals)) planlanmıştır ve henüz bağlanmamıştır: bugün bir strateji, adını andığı `rdc` komutlarıyla uygulanır.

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
| Bir fork'ta düzeltme, ardından yükseltme (promote) | Fork yükseltilir ve eski veri bir yedek fork olarak korunur | Fork ile promote arasındaki yazmalar |
| Yazma dondurmasıyla promote | Yazmalar donar, son bir fork düzeltilir ve yükseltilir, ardından yazmalar sürer | Yok. Kesinti dondurma süresine eşittir |
| Yetişme birleştirmesiyle promote | Fork'tan sonraki değişiklikler promote'tan önce birleştirilir | Olası, çünkü birleştirme dosyalar üzerinde çalışır. Veritabanı birimi olan depolar için uygun değil; bunu henüz hiçbir şey zorunlu kılmıyor |
| Rota anahtarlamasıyla blue-green | Trafik düzeltilmiş fork'a geçer ve hemen geri dönebilir | Fork'un görmediği yazmalar |
| Canary | Trafiğin ağırlıklı bir payı önce düzeltilmiş imaja gider. Yalnızca küme depoları | Yok |
| Önce yedek | Yedekle, yerinde uygula, başarısızlıkta geri yükle | Bir geri yükleme sonraki yazmaları kaybeder |
| Yükseltmeden hafifletme | Bir yapılandırma değişikliği tetikleyiciyi kaldırır | Veri değil, erişilebilirlik |
| Atla, ertele veya riski kabul et | Vaka durumu bir gerekçeyle değişir | Yok |

## Bir prova fork'undan önce

Planlanan: ajan bir prova fork'undan önce en dar seçeneği önererek iki soru soracak ve düzeltme istemini sohbette "Prompt from Rediacc, revision N" olarak salt okunur gösterecek. O zamana kadar ikisi de elle ayarlanır:

1. Fork'un **ağ çıkışı**: yeni bir fork `registry` ile gelir, yani fork'un kendisi dışarıda hiçbir şeye ulaşmaz ve yalnızca Docker daemon'u imaj indirir. Fork'un kendisi, makinesinin ad sunucuları üzerinden yine de ad çözümleyebilir; `none` bunu da sona erdirir. `rdc repo policy set <fork> --egress` komutu `none`, `registry`, `open` veya bir ana makine listesi (fork listelenen ana makinelere ulaşır) ayarlar, bkz. [Fork çıkışı](/tr/docs/repositories-limits#fork-egress).
2. **Veri bağlaması**: `rdc repo fork --read-only`, fork'un kapsayıcılarını verisinin salt okunur bir görünümü üzerinde çalıştırır.

## Seçim

- Depo yeniden oluşturulamayacak veri tutuyorsa provayı tercih edin.
- Hiçbir yazmanın kaybolmaması gerekiyorsa ve kısa bir kesinti kabul edilebilirse yazma dondurması kullanın.
- Henüz düzeltilmiş bir sürüm yoksa hafifletme kullanın.

## İlgili sayfalar

- [Güvenlik duyuruları](/tr/docs/security-advisories)
- [Fork'lar](/tr/docs/repositories)
- [Yedekleme ve geri yükleme](/tr/docs/backup-restore)
