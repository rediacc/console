---
title: "Noteikumi migrācijai darbības laikā"
description: "Ko rdc šajā versijā dara ar --checkpoint un --skip-checkpoint un kas opcijai --checkpoint līdz šim bija vajadzīgs."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: lv
sourceHash: "9bf150bef905c00f"
---

# Noteikumi migrācijai darbības laikā

> Opcija `--checkpoint` šajā versijā netiek pieņemta. Lietotne startē no sava diska. Šajā lapā aprakstīts, kas kādā vēlākā versijā, iespējams, atgriezīsies.

| Komanda | Ietekme |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Šajā versijā tiek noraidīta. Lietotne startē no sava diska. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Šajā versijā tiek noraidīta. Lietotne startē no sava diska. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Šajā versijā tiek noraidīta. Lietotne startē no sava diska. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Šajā versijā tiek noraidīta. Lietotne startē no sava diska. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Šajā versijā tiek noraidīta. Lietotne startē no sava diska. |
| `rdc repo up <repo> --skip-checkpoint` | Šajā versijā nav ietekmes: lietotne vienmēr startē no sava diska. |

## Vēlākā versijā

Šī opcija kādā vēlākā versijā, iespējams, atgriezīsies. Lūk, kas tai līdz šim bija vajadzīgs.

Kontrolpunkti un atjaunošana (CRIU) saglabā strādājošu konteineru atmiņas stāvokli, lai tie turpinātu no vietas, kur apstājās, tajā pašā vai citā ierīcē. Tas jāieslēdz katram konteineram atsevišķi, un lietotnēm jāspēj tikt galā ar savienojumu atiestatīšanu, ko izraisa atjaunošana.

### Ieslēgšana ar etiķeti

Pievienojiet `rediacc.checkpoint=true` katram konteineram, kura procesu stāvoklis jāsaglabā. Konteineri bez etiķetes, piemēram, datubāzes un kešatmiņas, sākas no jauna un atkopjas ar saviem mehānismiem (pirmsrakstīšanas žurnālu vai tikai pievienošanas failu). CRIU instalē `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Neiestatiet CRIU spējas (capabilities) ar roku. `renet compose` atzīmētam konteineram pievieno nepieciešamo minimumu: nelielu papildu spēju kopu, AppArmor ierobežojumu izslēgšanu un resursdatora lietotāju nosaukumvietu. Konteineriem bez etiķetes paliek stingrākie noklusējuma iestatījumi. Docker noklusējuma seccomp profils paliek spēkā.

### Kontrolpunktu plūsmas

`repo up` automātiski atjauno kontrolpunkta datus, ja tie ir. Atmiņas attēlu atjauno tikai tad, ja kopš tā uzņemšanas diskā nekas nav darbināts. Citādi lietotne startē no sava diska, un rdc par to paziņo. Atjaunošana ievēro compose `depends_on`: vispirms tiek palaistas datubāzes un pārbaudīts, ka tās darbojas pareizi, pēc tam tiek atjaunoti atzīmētie lietotņu konteineri.

Atjaunotie procesi, kas izmanto sākotnējā repozitorija adreses, tā vietā sasniedz paša atzarojuma pakalpojumus, tāpēc tie izmanto atzarojuma datus un nekad sākotnējā repozitorija datus.

### Lietotnes, kas pārcieš atjaunošanu

- **TCP savienojumi pēc atjaunošanas ir novecojuši.** Neviena atbalstītā plūsma nesaglabā izveidotos savienojumus, tāpēc katram pastāvīgam savienojumam (datubāzu pūliem, WebSocket, rindām) jāapstrādā `ECONNRESET` un jāsavienojas no jauna.
- Izmantojiet savienojumu pūlu bibliotēkas, kas savienojas atkārtoti automātiski.
- Pievienojiet papildu aizsardzību pret novecojušu ligzdu kļūdām, kas rodas bibliotēku iekšienē, piemēram, `uncaughtException` apstrādātāju Node.js.
- Restartēšanas politikas neaiztieciet. Tās tiek pārvaldītas automātiski.
- Ar citiem pakalpojumiem savienojieties pēc pakalpojuma nosaukuma, nevis Docker DNS nosaukumiem.

[Sirdspukstu veidne](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) ir paraugs, kā to īstenot.

### Kontrolpunktu un atjaunošanas ierobežojumi

Kontrolpunktiem ir šādi ierobežojumi:

- **Kodols.** Linux 6.1 vai jaunāks abās ierīcēs.
- **Resursdatora tīkls.** Konteineriem ar pielāgotām tīkla konfigurācijām kontrolpunktu nevar izveidot.
- **Atmiņa.** Kontrolpunkts ir tik liels, cik procesa rezidentā atmiņa. Process, kas kešo 4 GB, rada 4 GB kontrolpunktu.
- **Atzarojums darbības laikā tajā pašā ierīcē.** `rdc repo fork <name> --tag <tag> --checkpoint`, kam seko `rdc repo up`, darbojas, kamēr sākotnējais repozitorijs strādā. Atjaunotos procesus pāradresē no sākotnējā repozitorija adresēm uz atzarojuma adresēm, bet atjaunota TCP savienojuma pirmā atkārtotā izmantošana joprojām neizdodas.

## Saistītās lapas

- [Rediacc noteikumi](/lv/docs/rules-of-rediacc)
- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
- [Repozitoriji](/lv/docs/repositories)
- [Migrācija darbības laikā](/lv/docs/tutorial-live-migration)
