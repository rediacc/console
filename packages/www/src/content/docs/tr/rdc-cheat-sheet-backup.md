---
title: Yedekleme Kopya Kağıdı
description: "rdc yedekleme, geri yükleme, saklama, zamanlama ve taşıma komutları için hızlı başvuru."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: tr
sourceHash: "22a622101e3c983b"
sourceCommit: "f54dc894fbcf5e4c3056cb49550bef1cf1d3ba51"
---

# Yedekleme Kopya Kağıdı

Anlık görüntüler, geri yüklemeler, saklama, zamanlamalar ve depoları makineler arasında taşıma komutları. Anlık görüntüler parça deposuna gider; bunun için bir hesap sunucusu ve lisanslı bir depo gerekir. Tüm seçenekler için herhangi bir komutu `--help` ile çalıştırın. Genel komutlar [RDC CLI Kopya Kağıdı](/tr/docs/rdc-cheat-sheet) sayfasındadır.

## Anlık görüntüler ve geri yükleme

| Komut | Açıklama |
|---------|-------------|
| `rdc backup snapshot <repo>` | Bir anlık görüntü yükler: önce tam envanter, sonra değişen veri |
| `rdc backup snapshot <repo> --dry-run` | Nelerin yükleneceğini bildirir |
| `rdc backup manifests <repo> -o json` | Saklanan anlık görüntüleri deposu ve makinesiyle listeler |
| `rdc backup browse <repo>` | Bir deponun içerdiği dosyaları listeler |
| `rdc backup verify <repo>` | Yedeği parça deposuna karşı doğrular |
| `rdc backup usage` | Kotaya karşı saklanan baytlar |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Bir anlık görüntüyü yeni bir adla geri yükler ve başlatır |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Tek bir anlık görüntüyü siler; verisini bir sonraki çöp toplama serbest bırakır |

## Saklama

| Komut | Açıklama |
|---------|-------------|
| `rdc backup retention <repo>` | Bir depo soy hattı için uygulanan politikayı gösterir |
| `rdc backup retention preview <repo>` | Bir sonraki süpürmenin neyi sileceğini gösterir |
| `rdc backup retention set <repo> --keep-daily 7` | Bir politika tanımlar; `--stream <id>` onu tek bir akışla sınırlar |
| `rdc backup retention clear <repo>` | Politikayı kaldırır; böylece her anlık görüntü saklanır |

## Stratejiler ve zamanlamalar

Bir strateji bir hedefi, bir zamanlamayı ve bir modu bağlar. `backup schedule`, bağlı stratejileri bir makineye zamanlayıcılar olarak dağıtır.

| Komut | Açıklama |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Bir strateji oluşturur veya günceller |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Stratejileri inceler veya siler |
| `rdc backup schedule -m <machine>` | Stratejileri dağıtır; `--dry-run` zamanlayıcıları önizler |
| `rdc backup run [<name>] -m <machine>` | Stratejileri hemen çalıştırır |
| `rdc backup status [<name>] -m <machine>` | Zamanlayıcı durumu, son sonuçlar ve yedeği durmuş depolar |
| `rdc backup cancel [<name>] -m <machine>` | Çalışan yedekleri iptal eder |

## Depoları makineler arasında taşıma

| Komut | Açıklama |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Başka bir makineye yedek yapıtı olarak kopyalar |
| `rdc repo pull <repo>@<machine> --from <machine>` | Başka bir makineden çeker; `--up` başlatır |
| `rdc repo migrate <repo> --to <machine>` | Bir depoyu taşır ve DNS'i günceller |
| `--checkpoint` | Push, pull veya migrate sırasında: süreç belleği durumunu korur |
| `--provision <provider>` | Hedefi bir bulut sağlayıcıda oluşturur |
| `--bwlimit <limit>` | `10M` gibi aktarım bant genişliğini sınırlar |
| `--skip-dns` | Migrate sırasında: DNS'i değiştirmez |

Gönderilen bir kopya bir yedek yapıtıdır. Onu `rdc backup restore` ile ayağa kaldırın.

## İlgili sayfalar

- [Yedekleme ve Geri Yükleme](/tr/docs/backup-restore)
- [Yedekleme Hedefleri](/tr/docs/backup-destinations)
- [RDC CLI Kopya Kağıdı](/tr/docs/rdc-cheat-sheet)
