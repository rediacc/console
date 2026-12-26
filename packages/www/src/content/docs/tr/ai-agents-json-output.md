---
title: JSON Çıktı Başvurusu
description: rdc JSON çıktı zarfı, hata alanları, sonraki eylem ipuçları ve dry-run çıktısı için başvuru.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: tr
sourceHash: "baed6a002b65c46c"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

Her `rdc` komutu sonucunu tek bir JSON zarfı olarak yazdırabilir; böylece bir betik veya yapay zekâ ajanı metin yerine sabit bir yapıyı ayrıştırır. `rdc` terminal olmadan çalıştığında (boru hattında, bir alt kabukta veya bir ajan tarafından başlatıldığında) çıktı kendiliğinden JSON'a geçer. Zorlamak için `--output json` (veya `-o json`) ekleyin.

## Zarf

```json
{
  "success": true,
  "command": "machine status",
  "data": { "name": "prod-1" },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 142 }
}
```

| Alan | Tür | Açıklama |
|-------|------|-------------|
| `success` | boolean | Komutun tamamlanıp tamamlanmadığı |
| `command` | string | `repo up` gibi tam komut yolu |
| `data` | object, array veya null | Başarıda yük, hatada `null` |
| `errors` | array veya null | Başarısızlıkta hata nesneleri, başarıda `null` |
| `warnings` | string[] | Önemli olmayan uyarılar |
| `metrics` | object | `duration_ms` gibi yürütme üst verisi |

Token kullanımını azaltmak için yükü `--fields` ile seçilen anahtarlarla sınırlayın:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Hatalar

Başarısız bir komut `success: false`, `data: null` ve bir veya daha fazla hata nesnesi döndürür.

| Alan | Tür | Açıklama |
|-------|------|-------------|
| `code` | string | `NOT_FOUND` gibi kararlı, makinece okunabilir kod |
| `message` | string | İnsanın okuyabileceği açıklama |
| `retryable` | boolean | Aynı komutun yeniden denemede başarılı olup olamayacağı |
| `guidance` | string | Serbest metin ipucu (eski; `next` tercih edilir) |
| `next` | object | Yapılandırılmış sonraki eylem ipucu; yalnızca tanımlı bir kurtarma yolu olan hatalarda bulunur |

Yalnızca `NETWORK_ERROR`, `RATE_LIMITED` ve `API_ERROR` yeniden denenebilir; barındırılan MCP sunucusunun `REDIACC_RATE_LIMITED` hatası da mesajında yazan saniye geçtikten sonra yeniden denenebilir. Kimlik doğrulama, bulunamama ve geçersiz argüman hataları önce düzeltme gerektirir.

### MCP araç çağrılarından gelen kodlar

Bir MCP araç sonucu aynı hata kodunu `structuredContent.code` içinde taşır. CLI sözleşmesindeki kodlara ek olarak MCP katmanı kendine ait beş kod üretir, barındırılan sunucu ise `REDIACC_RATE_LIMITED` kodunu ekler.

| Kod | Anlamı |
|-----|--------|
| `REDIACC_GRANT_EXPIRED` | Grant'in süresi doldu. Sonuç, yenisini almak için bir `reauthUrl` içerir. |
| `REDIACC_GRANT_REVOKED` | Grant hesapta iptal edildi. |
| `REDIACC_KEY_ROTATED` | Grant oluşturulduktan sonra yapılandırma anahtarı döndürüldü, bu yüzden grant'in yeniden yetkilendirilmesi gerekir. |
| `POLICY_DENIED` | Kullanıcının onayı ya da kuruluşun ilke üst sınırı bu aracı kabul etmiyor. |
| `NEEDS_CONFIRMATION` | Çağrının çalışmadan önce kullanıcı onayına ihtiyacı var. |
| `REDIACC_RATE_LIMITED` | Tek bir grant için dakikada 60'tan fazla çağrı veya aynı anda 5'ten fazla çağrı yapıldığında. Mesajda beklenecek saniye yazar. |

Yapılandırmayı değiştiren bir komutu çalıştıran yürütücü ayrıca `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` veya `AUDIT_UNAVAILABLE` ile yanıt verebilir. Yürütücünün kaybettiği bir oturum ise `EXECUTOR_SESSION_UNKNOWN` döndürür. Bkz. [Vekil ve Yürütücü](/tr/docs/proxy-and-executor).

### Yapılandırılmış sonraki eylem ipuçları

`PRECONDITION_MISMATCH` gibi hatalarda `next`, kullanıcıya sunulacak tam komutları listeler. Ajan `next.options[].run` değerini olduğu gibi iletir ve kendi komutunu asla uydurmaz.

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Look at the digest of the current value again, then retry with --current -, which reads the value from stdin",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

`next.summary` tek satırlık bir karardır, `next.options[]` seçenekleri tutar ve her seçenekte bir `description` ile bir `run` komutu bulunur.

### Hata ipucu ve geri bildirim

Başarısız bir komuttan sonra (kullanım hatası dışındaki her sıfır olmayan çıkış), `rdc` stderr'e `Unexpected? rdc feedback report --last` yazdırır. JSON çıktısında aynı işaretçi `next.options[]` içine eklenir. İpucu kullanım hatalarında ve başarısız olan `rdc feedback` komutlarında bulunmaz. `REDIACC_FEEDBACK_HINT=0` ayarı bunu kapatır.

`rdc feedback report`, gönderilecek olanı tam olarak yazdırır. `--yes` verilene veya bir kişi onaylayana kadar hiçbir şey gönderilmez.

## Dry run

Şu komutlar `--dry-run` kabul eder ve ne olacağını `data` içinde `"dryRun": true` ile bildirir: `repo up`, `repo down`, `repo delete`, `repo sync upload` ve `repo sync download`. Bunu kabul eden diğer komutlar `rdc <command> --help` çıktısında listelenir.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Zarfı ayrıştırma

```bash
status=$(rdc machine status prod-1 -o json | jq -r '.data.name')
```

```python
import subprocess, json

out = subprocess.run(["rdc", "machine", "status", "prod-1", "-o", "json"],
                     capture_output=True, text=True).stdout
envelope = json.loads(out)
if not envelope["success"]:
    error = envelope["errors"][0]
    print(error["message"], error["retryable"])
```

## İlgili sayfalar

- [Yapay Zekâ Ajanı Güvenliği](/en/docs/ai-agents-safety)
- [AGENTS.md şablonu](/en/docs/agents-md-template)
- [MCP sunucusu kurulumu](/en/docs/ai-agents-mcp)
- [Uzak MCP Sunucusu](/tr/docs/ai-agents-mcp-remote)
