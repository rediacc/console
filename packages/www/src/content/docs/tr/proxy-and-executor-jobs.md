---
title: İşler, Biletler ve Yoklama
description: Makine düzlemi komutlarının iş olarak nasıl çalıştığı, istemcilerin nasıl yeniden bağlandığı ve sonraki adımlara ne olduğu
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: tr
sourceHash: "5d54f2b562339fb8"
sourceCommit: "6f53ade754bc4d862d71534073d628924fd4a04f"
---

# İşler, biletler ve yoklama

Her makine düzlemi komutu, makinede bir iş olarak çalışır. Kopan bir bağlantı işi asla durdurmaz ve her istemci işi kimliğiyle yeniden alabilir. Yürütme modeli için bkz. [Vekil ve Yürütücü](/tr/docs/proxy-and-executor).

## Bağlanma penceresi

Yürütücü bir işin olaylarını 20 saniyeye kadar akıtır ve sessizken her 10 saniyede bir kalp atışı gönderir.

- Pencere içinde biten bir iş sonucunu aynı istekte döndürür.
- Daha uzun bir iş, makineyi ve çakışan işleri adlandıran bir satırdan sonra, iş kimliğiyle `state: running` döndürür.

İstemci daha sonra gördüğü son satırdan sonraki olayları yoklar, boş yanıtlar arasında geri çekilir ve işi iptal edebilir. Her iki çağrı da onu başlatan komutla aynı politikayı uygular.

## CLI'dan işleri yönetme

Her çağrı, CLI'ın yapılandırma dizinine bir bilet yazar.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait`, işin çıkış koduyla çıkar. İş başarılı olduğu halde işi izleyen adımlardan biri başarısız olduysa veya hâlâ bekliyorsa, 1 koduyla çıkar. Bir izleme sırasında Ctrl-C, iptal etmeden ayrılır.

## Sonraki adımlar

Bir işi izleyen çalışma, örneğin bir sonucu yapılandırmaya kaydetmek veya bir liste yazdırmak, bilete ve makineye kaydedilen bir **adımdır**. Bir adım, işin bittiğini ilk gören yerde bir kez çalışır: komutun kendisi, `rdc job wait`, bir sonraki komutun yazdırdığı bildirim veya yürütücünün yoklaması.

- Başarı adımı yalnızca iş başarılı olduğunda çalışır. Geri alma gibi bir başarısızlık adımı yalnızca iş başarısız olduğunda veya iptal edildiğinde çalışır.
- Bağlanma penceresi içinde biten bir iş, istemci bağlantıyı kesmiş olsa bile adımlarını tamamlar.
- Adımlar yalnızca işi başlatan yapılandırma için çalışır. Başka herhangi bir yapılandırma `N steps pending for config <name>` gösterir.
- Bir sonraki komutun bildirimi, bekleyen adımları yalnızca etkileşimli metin çalıştırmalarında 20 saniyeye kadar çalıştırır. `-o json`, `-q` veya MCP altında hiçbir şey çalıştırmaz ve stderr'e `steps pending: rdc job wait <id>` yazdırır.
- Komutu sona erdikten sonra çalışan bir adım, hedeflediği şey o zamandan beri değişmişse hiçbir şey yapmaz. Bir şeyi kalıcı olarak silmeden önce terminaldeki bir insana sorar; yanıt verebilecek bir insan yoksa onu silmez ve çalıştırılması gereken komutu belirtir.
- Adımlar beklerken servis çalışmaya devam eder, ancak DNS adları, sertifika eşitleme, `repo up` sonrası URL listesi, bir fork'un, taşımanın veya geri yüklemenin yedek zamanlamaları ve bir sonraki push için temel kayıt gecikir. `rdc job list` `steps pending` gösterir.

## Çakışan işler

Aynı depoda veya makinede canlı bir işle çakışan bir başlatma, ona bağlanan komutla birlikte bir uyarı yazdırır. Çakışma politikası başlatmayı reddettiğinde komut 15 (`BUSY`) koduyla çıkar ve ret, çakışan işleri listeler.

## İş olmayan komutlar

Etkileşimli komutlar (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), istemci tarafı aktarımlar (`repo sync upload`, `download` ve `status`, `backup upload` ve `download`), `job` komutları, `serve`, `cluster kubeconfig` ve `machine access push` iş olarak çalışmaz. `machine provision` ve `deprovision` komutlarının yerel OpenTofu aşamaları istemcide çalışır. Diğer her makine düzlemi komutu bir iştir.

## Saklama

| İş | Saklama süresi |
|---|---|
| Biten salt okunur iş | 1 saat |
| Biten diğer her iş | 7 gün |
| Sahiplenilmemiş adımı olan iş | 7 gün |
| Çalışan iş | Asla toplanmaz |

Biriktirme alanı en fazla 2000 biten iş ve 256 MiB tutar; en eskiden başlar ve sahiplenilmemiş adımı olan işleri atlar. Toplama, bir iş başladığında, saatte en fazla bir kez çalışır.

## İlgili sayfalar

- [Vekil ve Yürütücü](/tr/docs/proxy-and-executor)
- [Web Konsolu](/tr/docs/web-console)
- [Erişim ve makine geçişleri](/tr/docs/proxy-and-executor-access)
