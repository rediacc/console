---
title: RDC CLI Kopya Kağıdı
description: "Her dağıtımda kullanılan rdc komutları için hızlı başvuru. Tüm seçenekler için herhangi bir komuta --help ekleyin."
category: Guides
tags:
  - cli
subcategory: cli-tools
order: 3
cardGrid: true
language: tr
sourceHash: "680d4ae26532d270"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# RDC CLI Kopya Kağıdı

Her dağıtımda ortaya çıkan komutlar, göreve göre gruplanmış. Bir depo bir referansla adlandırılır: `name`, bir fork için `name:tag`, isteğe bağlı olarak `name@machine`. Yedekleme ve taşıma komutları [Yedekleme Kopya Kağıdı](/tr/docs/rdc-cheat-sheet-backup) sayfasındadır. Tüm seçenekler için herhangi bir komutu `--help` ile çalıştırın.

## Depo yaşam döngüsü

| Komut | Açıklama |
|---------|-------------|
| `rdc repo create <repo> -m <machine> --size <size>` | Bir depo oluşturur |
| `rdc repo up <repo>` | Bir depoyu bağlar ve dağıtır |
| `rdc repo down <repo>` | Bir depoyu durdurur; `--unmount` ayrıca kilitler |
| `rdc repo list [-m <machine>]` | Depoları listeler |
| `rdc repo fork <repo> --tag <tag>` | Değişmeyen verileri paylaşan, neredeyse anlık fork; `--up` başlatır |
| `rdc repo promote <repo>:<tag>` | Doğrulanmış bir fork'u üretime yükseltir |
| `rdc repo resize <repo> --size <size>` | Durdurulmuş bir depoyu yeniden boyutlandırır; `repo expand` çalışan birini büyütür |
| `rdc repo delete <repo>` | Bir depoyu siler. Bir uygulamanın diski en az 7 gün saklanır |
| `rdc repo undelete <repo>` | Silinen bir uygulamayı geri getirir |

## Yedekler için kesin dosya listeleri

`rdc backup browse --at`, saklanan bir snapshot'taki dosyaları gösterir. Sistem açılışında kendiliğinden başlamayan bir depo için bu liste canlı dosyalardan okunur ve snapshot'tan biraz farklı olabilir. Geri yüklenen dosyalar her iki durumda da doğrudur. Kesin gözatma listeyi kesin hale getirir. Varsayılan olarak kapalıdır ve makinede cryptsetup 2.7 veya daha yenisini gerektirir.

| Komut | Açıklama |
|---------|-------------|
| `rdc repo exact-browse enable <repo>` | Açar; bir sonraki bağlamada devreye girer. `--yes` soruyu atlar |
| `rdc repo exact-browse disable <repo>` | Kapatır ve anahtarı hemen kaldırır; depo yerine `-m <machine>` tüm makineyi kapsar |
| `rdc repo exact-browse status <repo>` | Ayarı gösterir; `keyActive` anahtarın bellekte olup olmadığını belirtir |

Depo bağlıyken şifreleme anahtarının ikinci bir kopyası çekirdek belleğinde kalır. Programlar onu okuyamaz ve hiçbir zaman diske yazılmaz. Makinedeki root, onu deponun başka kopyalarını açmak için kullanabilir. Çekirdeği `lockdown=confidentiality` ile çalışan bir makinede kapalı bırakılmalıdır: orada root'a, başka türlü sahip olmadığı bir yetki verir.

`disable` komutundan sonra `status`, `keyActive` değerini `no` olarak göstermelidir. Makinede `sudo keyctl search @u logon rediacc:vk:<guid>` bu durumda hiçbir anahtar bulmaz.

## Depo başına gizli değerler

Yalnızca yazılabilen dağıtım zamanı kimlik bilgileri. `get` bir özet döndürür, değeri asla. Fork'lar hiçbir gizli değer devralmaz; bu yüzden onları fork'ta açıkça ayarlayın. Bkz. [Depolar](/tr/docs/repositories-secrets).

| Komut | Açıklama |
|---------|-------------|
| `rdc repo secret set <repo> --key <KEY> --value - --current ""` | Değeri stdin'den okuyarak bir gizli değer oluşturur; `--mode env\|file` teslimatı seçer |
| `rdc repo secret unset <repo> --key <KEY> --current -` | Kanıt olarak mevcut değerini stdin'den alıp bir gizli değeri kaldırır; ardından yenisini ayarlayın. `--rotate-secret` denetimi atlar ve denetlenir |
| `rdc repo secret list <repo>` | Adlar ve teslimat modları |
| `rdc repo secret get <repo> --key <KEY>` | Özet ve mod |
| `rdc repo secret unset <repo> --key <KEY> --current -` | Bir gizli değeri siler |

## Makineler

| Komut | Açıklama |
|---------|-------------|
| `rdc machine add <machine> --ip <host> --user <user>` | Bir makineyi kaydeder |
| `rdc machine setup <machine>` | Bir makineyi hazırlar |
| `rdc machine status <machine>` | Tam durum; daraltmak için `--system`, `--containers`, `--repositories`, `--services`, `--network` veya `--block-devices` ekleyin |
| `rdc machine prune <machine>` | Yetim kaynakları kaldırır; `--dry-run` önizler |
| `rdc machine deprovision <machine>` | Bulutta sağlanmış bir makineyi yok eder |

## Terminal, konteynerler ve eşitleme

| Komut | Açıklama |
|---------|-------------|
| `rdc term connect <machine\|repo>` | Bir makinede veya bir deponun içinde kabuk |
| `rdc term connect <repo> -c "<command>"` | Tek bir komut çalıştırıp çıkar |
| `rdc repo sync upload <repo> --local <paths...>` | Dosyaları veya dizinleri yükler |
| `rdc repo sync download <repo> --local <dir>` | Bir dizini indirir |
| `rdc repo logs <repo> -c <container> --follow` | Konteyner günlüklerini akıtır |
| `rdc repo exec <repo> -c <container> -- <command>` | Bir konteynerde komut çalıştırır; kabuk için `-i` |
| `rdc repo tunnel <repo> -c <container> --port <port>` | Bir konteyner bağlantı noktasını yönlendirir |
| `rdc vscode connect <repo>` | Uzak SSH oturumu; `--browser` düzenleyiciyi bir tarayıcıda sunar |

## Yapılandırma

| Komut | Açıklama |
|---------|-------------|
| `rdc config init <name>` | Adlandırılmış bir yapılandırma oluşturur |
| `rdc config list` | Yapılandırmaları listeler; `show` ve `current` inceler |
| `rdc --config <name> <command>` | Adlandırılmış bir yapılandırmayla çalıştırır |
| `rdc doctor` | Araç zincirini ve kurulumu denetler |

## Geri bildirim

| Komut | Açıklama |
|---------|-------------|
| `rdc feedback report --last` | En yeni başarısız komuttan bir rapor önizler; `--yes` gönderir |
| `rdc feedback list` | Raporları izler |

## İlgili sayfalar

- [Yedekleme Kopya Kağıdı](/tr/docs/rdc-cheat-sheet-backup)
- [CLI Başvurusu](/tr/docs/cli-application)
- [Araçlar](/tr/docs/tools)
- [Sorun Giderme](/tr/docs/troubleshooting)
