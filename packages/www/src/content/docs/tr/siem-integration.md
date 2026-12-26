---
title: SIEM Entegrasyonu
description: Rediacc denetim olaylarını Splunk, OpenSearch, Sentinel veya OpenTelemetry uyumlu herhangi bir SIEM'e yönlendirin ve aynı olayları portalda okuyun.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: tr
sourceHash: "5dfa78d5ae8a4ca6"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# SIEM entegrasyonu

Her hesap düzeyi olay (oturum açma, yapılandırma depolama, lisanslar) ve her makine düzeyi CLI işlemi (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) hesap sunucusunun denetim günlüğünde saklanır ve ayrıca bir OpenTelemetry günlük kaydı olarak yayılır. Hesap sunucusuna yönlendirilmiş bir OpenTelemetry Collector, bu kayıtları Splunk'a, OpenSearch'e, Microsoft Sentinel'e, AWS CloudWatch'a veya başka herhangi bir SIEM'e iletir.

Collector başvuru dağıtımı, herkese açık depoda [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector) altındadır.

## Kayıt öznitelikleri

Olay türleri kapalı bir liste oluşturur ve bir tane eklemek CI tarafından kapılanan bir kod değişikliği gerektirir; bu yüzden kural yazarları sözlüğe güvenebilir.

| Öznitelik | Anlamı |
|---|---|
| `event.domain` | Her zaman `rediacc.audit`; diğer günlükleri yok saymak için buna göre filtreleyin |
| `event.name` | `cli.repo.up` gibi olay türü |
| `event.source` | `cli`, `api`, `system` vb. |
| `enduser.id` | Başlatan kullanıcı |
| `organization.id`, `team.id` | Kuruluş ve ekip kapsamı |
| `audit.data.*` | Düzleştirilmiş işlem ayrıntıları |

## Hattı kurma

1. Collector'ı dağıtın:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   `:4318` üzerinde dinler (HTTP üzerinden OTLP) ve varsayılan olarak kayıtları kendi çıktısına yazdırır; bu, önce hattı denetlemek için yararlıdır.

2. Hesap sunucusunu bir ortam değişkeniyle ona yönlendirin, ardından sunucuyu yeniden başlatın. Şirket içi bir sunucu bunu kendi süreç ortamında ayarlar.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. `config.yaml` içinde bir dışa aktarıcının yorumunu kaldırın ve `logs` hattında `debug` yerine kullanın, ardından collector'ı yeniden başlatın. Dosya OpenSearch, Splunk HEC, AWS CloudWatch Logs ve Microsoft Sentinel (Azure Monitor dışa aktarıcısı üzerinden) için örnekler taşır. Günlük kabul eden herhangi bir [contrib dışa aktarıcısı](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) de çalışır.

Parolalar, token'lar ve gizli değerler gibi hassas anahtarlar, dışa aktarımdan önce collector'da maskelenir.

## Algılama kuralları

Olaylar, `sigma-cli`'ın her SIEM için yerel sorgulara dönüştürdüğü [Sigma](https://sigmahq.io) kurallarına uygundur. Bu kural, başarısız bir depo fork'uyla eşleşir:

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## Güvenilirlik

Yayma, gönder ve unut biçimindedir. Bir collector kesintisi bir Rediacc isteğini asla engellemez veya başarısız kılmaz ve her olay yine de denetim günlüğünde saklanır. Collector'daki toplu işleme ve yeniden deneme kısa kesintileri karşılar.

## Uyumluluk

Denetim hattı, GDPR Madde 30, SOC 2 CC6.1 ve CC7.2, PCI DSS Gereksinim 10 ve NIS2 Madde 21 gibi erişim günlüğü ve izleme kontrollerine bir girdidir. Olay zaman çizelgeleri, sayaçlar ve aşamalı raporlar ayrı özelliklerdir ([Olay müdahalesi](/tr/docs/incident-response)).

## Konsol denetimi

**/account/console/audit**, sahipler ve yöneticiler için web konsolu üzerinden yapılan eylemlerin portal içi görünümüdür. Kimin neyi çalıştırdığını yanıtlar ve bir SIEM bağlamadan önce en hızlı denetimdir.

1. Kayıtları okuyun: komut çalıştırmaları, yapılandırma ve politika kayıtları, adım yükseltmeleri ve açığa çıkarmalar; zaman, tür, eylemi yapan, hedef ve ayrıntıyla birlikte, en yeniden başlayarak. Ajan ve destek aktörleri işaretlenir.
2. Olay türüne veya aktör kullanıcı kimliğine göre filtreleyin ve daha eski kayıtlar için **Daha fazla yükle** öğesini seçin.
3. Karma zincirini denetleyin. Her gün sağlam, bozuk veya henüz sıkıştırılmamış olarak görünür ve okunamayan kayıtlar sayılır.

Denetimi olmayan bir plandaki kuruluş, günlük kayıt sayılarının bir önizlemesini ve abonelik sayfasına bir bağlantı görür.

## İlgili sayfalar

- [İzleme](/tr/docs/monitoring)
- [Adli Bilişim](/tr/docs/forensics)
- [Güvenlik Modeli](/tr/docs/security-model)
