---
title: Claude Code Kurulum Rehberi
description: Claude Code'u Rediacc altyapısını otonom olarak yönetecek şekilde yapılandırmak için adım adım rehber.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: tr
sourceHash: "3202010b720b586d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Claude Code, Rediacc ile `rdc` CLI'ı üzerinden çalışır. Bir proje dosyası ona komutları ve kuralları bir kez verir; CLI ise Claude Code'u ajan olarak tanır ve [ajan koruma önlemlerini](/tr/docs/ai-agents-safety) uygular: hassas değişiklikler `--current` ister, `rdc config edit` reddedilir ve grand depolar bir insan izin vermedikçe kapalı kalır.

## Kurulum

1. CLI'ı kurun: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. [AGENTS.md şablonunu](/tr/docs/agents-md-template) proje köküne `CLAUDE.md` olarak kopyalayın.
3. Claude Code'u proje dizininde başlatın. `CLAUDE.md` dosyasını açılışta okur ve bağlam olarak tutar.

Asgari bir `CLAUDE.md` için yaygın işlemler ve üç kural yeterlidir:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Salt okunur komutlara önceden izin verme

Claude Code, `rdc` çalıştırmadan önce izin ister. Salt okunur kontroller için bu istemi atlamak üzere Claude Code ayarlarında şu kalıplara izin verin:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

`rdc repo up` ve `rdc repo delete` komutlarını listeye eklemeyin; böylece Claude Code her seferinde sorar.

## Örnek görevler

Bir makineyi kontrol etme: `prod-1` durumunu isteyin. Claude Code `rdc machine status prod-1 -o json` çalıştırır ve makineyi, depoları, konteynerleri ve servisleri okur.

Bir depoyu dağıtma:

1. `mail` deposunu `prod-1` üzerine dağıtmasını isteyin.
2. Claude Code `rdc repo up mail@prod-1 --dry-run -o json` ile önizleme yapar.
3. Onaydan sonra `rdc repo up mail@prod-1 --yes` çalıştırır.

Sağlıksız bir konteyneri teşhis etme:

1. Claude Code, konteyner durumlarını `rdc machine status prod-1 --containers -o json --fields name,status,repository` ile listeler.
2. Son günlükleri `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50` ile okur.

Dosya eşitleme: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` önizleme yapar, aynı komut `--dry-run` olmadan aktarımı gerçekleştirir.

## İpuçları

- Claude Code terminal olmadan çalışır; bu yüzden çıktı zaten JSON'dur ve `-o json` isteğe bağlıdır.
- `rdc --help-all`, Claude Code'un tüm komutları keşfetmesini sağlar.
- Yalnızca bazı anahtarlar gerektiğinde `--fields` bağlam kullanımını düşük tutar.
- Bir ön koşul başarısız olduğunda Claude Code, hatanın `next.options[].run` alanındaki komutu kullanıcıya iletir.

## İlgili sayfalar

- [Yapay Zekâ Ajanı Güvenliği](/tr/docs/ai-agents-safety)
- [MCP sunucusu kurulumu](/tr/docs/ai-agents-mcp)
- [JSON çıktı başvurusu](/tr/docs/ai-agents-json-output)
