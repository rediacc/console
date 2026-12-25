---
title: "Noteikumi migrācijai darbības laikā"
description: "Pievienojiet konteineriem etiķeti kontrolpunktiem un atjaunošanai un rakstiet lietotnes, kas pārcieš atjaunošanu."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: lv
sourceHash: "2ad4f41271fe5115"
---

# Noteikumi migrācijai darbības laikā

Kontrolpunkti un atjaunošana (CRIU) saglabā strādājošu konteineru atmiņas stāvokli, lai tie turpinātu no vietas, kur apstājās, tajā pašā vai citā ierīcē. Tas jāieslēdz katram konteineram atsevišķi, un lietotnēm jāspēj tikt galā ar savienojumu atiestatīšanu, ko izraisa atjaunošana.

## Ieslēgšana ar etiķeti

Pievienojiet `rediacc.checkpoint=true` katram konteineram, kura procesu stāvoklis jāsaglabā. Konteineri bez etiķetes, piemēram, datubāzes un kešatmiņas, sākas no jauna un atkopjas ar saviem mehānismiem (pirmsrakstīšanas žurnālu vai tikai pievienošanas failu). CRIU instalē `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Neiestatiet CRIU spējas (capabilities) ar roku. `renet compose` atzīmētam konteineram pievieno nepieciešamo minimumu: nelielu papildu spēju kopu, AppArmor ierobežojumu izslēgšanu un resursdatora lietotāju nosaukumvietu. Konteineriem bez etiķetes paliek stingrākie noklusējuma iestatījumi. Docker noklusējuma seccomp profils paliek spēkā.

## Kontrolpunktu plūsmas

| Komanda | Ietekme |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Pirms apturēšanas saglabā procesu stāvokli. Nākamā `repo up` to atjauno. Šī ir galvenā plūsma vienā ierīcē. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Saglabā atzīmēto konteineru atmiņas un diska stāvokli un pārsūta sējumu. Atjaunojiet mērķī. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Nokopē strādājošā sākotnējā repozitorija stāvokli atzarojumā. Atzarojuma `repo up` to atjauno, kamēr sākotnējais repozitorijs turpina darboties. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Pārceļ repozitoriju kopā ar procesu stāvokli. |
| `rdc repo up <repo> --skip-checkpoint` | Ignorē saglabāto stāvokli un sāk no jauna. |

`repo up` automātiski atjauno kontrolpunkta datus, ja tie ir. Atjaunošana ievēro compose `depends_on`: vispirms tiek palaistas datubāzes un pārbaudīts, ka tās darbojas pareizi, pēc tam tiek atjaunoti atzīmētie lietotņu konteineri.

Atjaunotie procesi, kas izmanto sākotnējā repozitorija adreses, tā vietā sasniedz paša atzarojuma pakalpojumus, tāpēc tie izmanto atzarojuma datus un nekad sākotnējā repozitorija datus.

## Lietotnes, kas pārcieš atjaunošanu

- **TCP savienojumi pēc atjaunošanas ir novecojuši.** Neviena atbalstītā plūsma nesaglabā izveidotos savienojumus, tāpēc katram pastāvīgam savienojumam (datubāzu pūliem, WebSocket, rindām) jāapstrādā `ECONNRESET` un jāsavienojas no jauna.
- Izmantojiet savienojumu pūlu bibliotēkas, kas savienojas atkārtoti automātiski.
- Pievienojiet papildu aizsardzību pret novecojušu ligzdu kļūdām, kas rodas bibliotēku iekšienē, piemēram, `uncaughtException` apstrādātāju Node.js.
- Restartēšanas politikas neaiztieciet. Tās tiek pārvaldītas automātiski.
- Ar citiem pakalpojumiem savienojieties pēc pakalpojuma nosaukuma, nevis Docker DNS nosaukumiem.

[Sirdspukstu veidne](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) ir paraugs, kā to īstenot.

## Saistītās lapas

- [Rediacc noteikumi](/lv/docs/rules-of-rediacc)
- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
- [Repozitoriji](/lv/docs/repositories)
- [Migrācija darbības laikā](/lv/docs/tutorial-live-migration)
