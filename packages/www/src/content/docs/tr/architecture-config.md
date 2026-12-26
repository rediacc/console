---
title: Yapılandırma Yapısı
description: CLI yapılandırma dosyası, her bölümün neyi tuttuğu ve güvenle nasıl düzenleneceği
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: tr
sourceHash: "498de775a1d24bed"
sourceCommit: "763ba7e1c8a4eadada2d986cd1965b48af26d62d"
---

# Yapılandırma yapısı

Her yapılandırma, `~/.config/rediacc/` içinde tek bir JSON dosyasıdır. Varsayılan `rediacc.json` dosyasıdır; adlandırılmış bir yapılandırma dosya adı olarak kendi adını kullanır (`production.json`). Alanlar amaca göre gruplanır ve en üstteki `schemaVersion` (şu an `3`), CLI'ın anlamadığı dosyaları reddetmesini sağlar.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## Bölümler

| Bölüm | İçerik |
|---|---|
| `id`, `version` | Sabit bir UUID ve her değişiklikte artan bir sayaç; yapılandırma deposunda eşzamanlı düzenlemeleri algılamak için kullanılır |
| `defaults` | `machine`, `language` ve `universalUser` gibi hassas olmayan varsayılanlar |
| `credentials` | SSH anahtar çifti ve bilinen ana makineler, ayrıca DNS API token'ı |
| `resources.machines` | Makine başına SSH bağlantı ayrıntıları |
| `resources.repositories` | Her deponun GUID'i ve disk anahtarı |
| `resources.backupStrategies` | Zamanlama, mod, saklama ve hedefler |
| `infra` | Sertifika ve DNS ayarları |
| `encryption.mode` | `plaintext` (varsayılan) veya `master-password` |
| `remote` | Yalnızca yapılandırma [şifreli yapılandırma deposuyla](/en/docs/config-storage) eşitlendiğinde bulunur |

`master-password` ile her gizli değer ayrı ayrı şifrelenir ve istem yalnızca bir komut gizli değeri okuduğunda çıkar; bu yüzden `rdc machine list` hiçbir zaman parola sormaz.

## Güvenle düzenleme

Metin düzenleyici yerine CLI'ı tercih edin.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` tek bir değeri değiştirir. Hassas alanlar, eski değerin bilindiğini kanıtlayan `--current` ister.
- Gizli bir değer asla komut satırına yazılmaz. `-` onu stdin'den okur; bu da onu kabuk geçmişinden ve süreç listesinden uzak tutar. Bir çağrı tek bir değer okur; bu yüzden önce `config field unset` eski değeri kaldırır, ardından `--current null` hiç değer olmadığını belirtir. Port gibi gizli olmayan bir değer komut satırında kalabilir.
- `config edit`, insanlar için maskelenmiş bir düzenleyici açar. `--dump`, betikler ve ajanlar için güvenli, salt okunur bir kopya yazdırır.
- `config audit` her değişikliği, reddi ve açığa çıkarmayı listeler.

Dosya SSH anahtarlarını, disk anahtarlarını ve token'ları barındırır; bu yüzden `0600` izinleriyle yazılır. Asla paylaşmayın ve bir sürüm denetimi deposuna eklemeyin. Hassas alanlar [varsayılan olarak maskelenir](/tr/docs/ai-agents-safety) ve yalnızca etkileşimli bir terminalde `--reveal` ile düz metin olarak görünür.

## Eşitlenen yapılandırmalar

Eşitlenen bir yapılandırma yalnızca şifreli içerik gönderir; sunucu, eski değeri kanıtlamadan hassas bir değeri değiştirmeye ya da korunan bir alanı düşürmeye çalışan yazmayı reddeder. Bkz. [Yapılandırma Depolama Güvenliği](/en/docs/config-storage-security) ve [Güvenlik Modeli](/en/docs/security-model).

## İlgili sayfalar

- [Mimari](/en/docs/architecture)
- [Yapılandırma Depolama](/en/docs/config-storage)
- [Kayıt ve eşitleme](/en/docs/config-storage-sync)
