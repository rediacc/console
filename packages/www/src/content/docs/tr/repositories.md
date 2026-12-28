---
title: "Depolar"
description: "Uzak makinelerde şifreli depoları oluşturun, bağlayın, listeleyin, fork'layın ve silin."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: tr
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Depolar

Depo, uzak bir makinede bulunan, müşterinin yapılandırmasında tutulan kendi anahtarına sahip, şifreli ve yalıtılmış bir birimdir. Bağlandığında uygulama verisi için yalıtılmış bir dosya sistemi, ana makinenin daemon'undan ayrı özel bir Docker daemon'u ve her servis için ayrı bir adres içeren özel bir ağ aralığı sağlar.

## Depo oluşturma

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` ve `--size` (örneğin `5G` veya `50G`) zorunludur. Komut deponun değerlerini üretir; bunlar arasında şunlar vardır:

- **Depo GUID'i**: makinedeki depoyu tanımlar.
- **Disk anahtarı**: deponun diskini ve yedeklerini açan parola. Müşterinin yapılandırmasında, `credential` alanında saklanır ve makinede saklanmaz.

> **Disk anahtarını güvenle saklayın.** Kaybolan bir disk anahtarı, verinin kurtarılamayacağı anlamına gelir.

## Bağlama ve bağlantıyı kesme

Bağlama dağıtımın parçasıdır: `rdc repo up` depoyu çözer ve bağlar, ardından Rediaccfile'ını çalıştırır. Ayrı bir bağlama komutu yoktur.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint` bu sürümde kabul edilmiyor. Uygulama kendi diskinden başlar. Başlatma ve durdurma için bkz. [Servisler](/tr/docs/services).

## Durumu denetleme ve listeleme

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Liste bir `Type` sütunu gösterir:

| Tür | Anlamı |
|---|---|
| `grand` | Üst düzey bir depo |
| `fork` | Başka bir deponun fork'u |
| `unknown` | CLI deponun türünü belirleyemiyor; genellikle yarıda kalan bir işlemin kalıntısı |

Bilinmeyen girdileri [`rdc machine prune --prune-unknown`](/tr/docs/pruning#delete-unknown-images-with---prune-unknown) ile temizleyin.

## Fork

Fork, kendi GUID'i ve kendi ağ aralığı olan yeni ve bağımsız bir depodur. Değişmeyen veriyi üst deposuyla paylaşır; bu yüzden boyutu ne olursa olsun saniyeler içinde hazır olur ve yalnızca değiştikçe ek disk alanı kullanır.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Bir fork, dosyalarda saklanan kimlik bilgileri dahil, üst deponun disk anahtarı ve verisiyle başlar. Bkz. [Rediacc'ın yalıtmadıkları](/tr/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Gizli değerler, GPU izinleri ve ayrıcalık izinleri kopyalanmaz. Fork onlarsız başlar. Bkz. [Gizli değerler](/tr/docs/repositories-secrets).
- `--no-wait`, konteynerler başladıktan sonra döner. İlerlemeyi `rdc machine status <machine> --containers` ile izleyin.

Fork'ları git commit'leri gibi dondurmak, adlandırmak ve birleştirmek için bkz. [Git benzeri dallanma](/tr/docs/repo-branching).

## Sahipliği düzeltme

İş istasyonundan yüklenen dosyalar yerel kullanıcının sahipliğini korur. Onları evrensel `rediacc` kullanıcısına devredin:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` farklı bir sahip ayarlar. `--root-owned`, root'a ait dosyaları o sahibe devreder; önizlemek için `--dry-run`, geri almak için `--undo` kullanılır. [Taşıma rehberi](/tr/docs/migration) bunun ne zaman kullanılacağını gösterir.

## Doğrulama ve şablon uygulama

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` dosya sistemi bütünlüğünü denetler. `template list` kullanılabilir şablonları gösterir.

## Silme

```bash
rdc repo delete my-app
```

Uygulama durdurulur ve makinesi diski en az 7 gün saklar. O zamana kadar verisi, gizli değerleri ve bulut yedekleriyle birlikte geri getirilebilir:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Bir fork hemen silinir ve verisi geri getirilemez. Bir kişi, terminalde `--now` ile bir uygulamayı da hemen silebilir. Bir yapay zekâ ajanı silemez.

Önizlemek için `--dry-run` ekleyin. `--now` ile birlikte, bulut yedeklerinin süresinin dolmasını beklemek yerine, varsayılan olarak 7 gün olan [silme gecikmesinden](/tr/docs/backup-restore-retention#delayed-destruction) sonra silinmeleri için `--purge-backups` ekleyin.

## İlgili sayfalar

- [Depolama ve boyutlandırma](/tr/docs/repositories-storage): yeniden boyutlandırma, trim ve otomatik büyüme
- [Kaynak limitleri](/tr/docs/repositories-limits): bellek, CPU, G/Ç ve RAM birimi
- [Gizli değerler](/tr/docs/repositories-secrets): dağıtım zamanı kimlik bilgileri
- [Bir depoyu taşıma](/tr/docs/repositories-migrate): taşımanın nasıl işlediği ve temizlik
- [Servisler](/tr/docs/services)
