---
title: Yapay Zekâ Ajanı Eylemleri için Denetim Günlüğü
description: rdc üzerinden yapılan her yapılandırma değişikliğini, reddi ve açığa çıkarmayı kaydeden, kurcalamaya karşı korumalı yerel denetim günlüğünü okuyun ve doğrulayın.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: tr
sourceHash: "e4ad9668090b51c9"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

`rdc` üzerinden yapılan her yapılandırma değişikliği, her ret ve her `--reveal` izni yerel bir denetim günlüğüne tek satır yazar. Her satır kendinden önceki satırın özetini (hash) taşır; bu yüzden herhangi bir satırı düzenlemek veya silmek, sonrasındaki tüm satırlar için zinciri bozar. Günlük hiçbir zaman gizli değer tutmaz; bu da onu bir güvenlik denetçisiyle paylaşmayı veya bir hata raporuna eklemeyi güvenli kılar. Zincirin bir sınırı vardır: günlük, `rdc`'nin çalıştığı bilgisayarda bir dosyadır; dolayısıyla o bilgisayarı kontrol eden biri yine de dosyanın tamamını başka bir dosyayla değiştirebilir.

## Bir satır neyi kaydeder

Her satır; zamanı, eylemi yapanı (`human` veya onu tanımlayan sinyallerle birlikte `agent`), komutu, dokunulan yapılandırma yollarını, sonucu ve önceki satırın özetini içeren bir JSON'dur. Sonuç `ok`, `refused` (bir nedenle) veya `reveal_granted` olur.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Günlük, kullanıcının Rediacc yapılandırma dizininde durur, yalnızca o kullanıcı tarafından okunabilir ve 10 MB'ta döndürülür. Şifreli yapılandırma deposunu kullanan kuruluşlar için sunucu, kuruluş ve gün başına ikinci bir zincir tutar.

## Günlüğü okuma

1. Son kayıtları listeleyin: `rdc config audit log --since 24h`.
2. Yola göre daraltın: `rdc config audit log --path '/credentials/*'`.
3. Yalnızca ajan eylemlerini gösterin: `rdc config audit log --actor agent`.
4. Yeni kayıtları canlı izleyin: `rdc config audit tail` (Ctrl+C durdurur).

## Zinciri doğrulama

`rdc config audit verify` çalıştırın. Zincirin N kayıt boyunca sağlam olduğunu ya da dosyanın düzenlendiği veya bozulduğu ilk satırı bildirir.

## Günlüğün asla içermedikleri

- Düz metin gizli değerler, parolalar, token'lar ve SSH anahtarları.
- Başarısız bir `--current` denetiminin eski ve yeni değerleri. Yalnızca 8 karakterlik özet öneki görünür.

## İlgili sayfalar

- [Yapay Zekâ Ajanı Güvenliği](/en/docs/ai-agents-safety)
- [Gizli değerler, maskeleme ve fork'lar](/en/docs/ai-agents-safety-secrets)
- [Güvenlik modeli](/en/docs/security-model)
