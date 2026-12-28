---
title: "Repozitoriji"
description: "Izveidojiet, piemontējiet, uzskaitiet, atzarojiet un dzēsiet šifrētus repozitorijus attālās ierīcēs."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: lv
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Repozitoriji

Repozitorijs ir šifrēta, izolēta vienība attālā ierīcē ar savu atslēgu, kas glabājas klienta konfigurācijā. Piemontēts repozitorijs nodrošina izolētu failu sistēmu lietotnes datiem, atsevišķu no resursdatora Docker dēmonu un privātu tīkla diapazonu ar savu adresi katram pakalpojumam.

## Repozitorija izveide

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` un `--size` (piemēram, `5G` vai `50G`) ir obligāti. Komanda ģenerē repozitorija vērtības, tostarp:

- **Repozitorija GUID**: identificē repozitoriju ierīcē.
- **Diska atslēga**: paroles frāze, kas atver repozitorija disku un tā rezerves kopijas. To glabā klienta konfigurācijā, laukā `credential`, un neglabā ierīcē.

> **Glabājiet diska atslēgu drošā vietā.** Ja diska atslēga pazūd, datus nevar atgūt.

## Piemontēšana un atmontēšana

Piemontēšana ir daļa no izvietošanas: `rdc repo up` atšifrē un piemontē repozitoriju un pēc tam izpilda tā Rediaccfile. Atsevišķas piemontēšanas komandas nav.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

Opcija `--checkpoint` šajā versijā netiek pieņemta. Lietotne startē no sava diska. Par palaišanu un apturēšanu skatiet [Pakalpojumi](/lv/docs/services).

## Stāvokļa pārbaude un saraksts

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Sarakstā ir kolonna `Type`:

| Veids | Nozīme |
|---|---|
| `grand` | Pamatrepozitorijs (augstākais līmenis) |
| `fork` | Cita repozitorija atzarojums |
| `unknown` | CLI nevar klasificēt repozitoriju, parasti tā ir pārtrauktas darbības atlieka |

Nezināmos ierakstus iztīriet ar [`rdc machine prune --prune-unknown`](/lv/docs/pruning#delete-unknown-images-with---prune-unknown).

## Atzarošana

Atzarojums ir jauns, neatkarīgs repozitorijs ar savu GUID un savu tīkla diapazonu. Tas koplieto nemainītos datus ar sākotnējo repozitoriju, tāpēc ir gatavs dažās sekundēs neatkarīgi no lieluma un aizņem papildu vietu diskā tikai tik, cik mainās.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Atzarojums sākumā saņem sākotnējā repozitorija diska atslēgu un datus, tostarp failos glabātos piekļuves datus. Skatiet [Ko Rediacc neizolē](/lv/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Noslēpumi, GPU atļaujas un privilēģiju atļaujas netiek kopēti. Atzarojums sākas bez tiem. Skatiet [Noslēpumi](/lv/docs/repositories-secrets).
- `--no-wait` atgriežas, tiklīdz konteineri ir palaisti. Norisei sekojiet ar `rdc machine status <machine> --containers`.

Lai iesaldētu, nosauktu un apvienotu atzarojumus kā Git komitus, skatiet [Zarošana kā Git](/lv/docs/repo-branching).

## Failu īpašnieka labošana

No darbstacijas augšupielādētiem failiem saglabājas lokālā lietotāja īpašumtiesības. Nododiet tos universālajam lietotājam `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` iestata citu īpašnieku. `--root-owned` nodod šim īpašniekam root piederošos failus; `--dry-run` priekšskata, un `--undo` atsauc. [Migrācijas ceļvedis](/lv/docs/migration) parāda, kad to izmantot.

## Validācija un veidnes piemērošana

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` pārbauda failu sistēmas integritāti. `template list` rāda pieejamās veidnes.

## Dzēšana

```bash
rdc repo delete my-app
```

Lietotni aptur, un tās ierīce glabā disku vismaz 7 dienas. Līdz tam to var atgūt ar tās datiem, noslēpumiem un rezerves kopijām mākonī:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Atzarojumu izdzēš uzreiz, un tā datus nevar atgūt. Arī lietotni cilvēks var izdzēst uzreiz, ar `--now` pie termināļa. MI aģents to nevar.

Pievienojiet `--dry-run`, lai priekšskatītu. Kopā ar `--now` pievienojiet `--purge-backups`, lai tās rezerves kopijas mākonī dzēstu pēc [dzēšanas atlikšanas](/lv/docs/backup-restore-retention#delayed-destruction), kas pēc noklusējuma ir 7 dienas, nevis gaidītu termiņa beigas.

## Saistītās lapas

- [Krātuve un izmēri](/lv/docs/repositories-storage): izmēra maiņa, trim un automātiska palielināšana
- [Resursu ierobežojumi](/lv/docs/repositories-limits): atmiņa, CPU, I/O un RAM sējums
- [Noslēpumi](/lv/docs/repositories-secrets): piekļuves dati izvietošanas laikā
- [Repozitorija migrēšana](/lv/docs/repositories-migrate): pārcelšanas gaita un sakopšana
- [Pakalpojumi](/lv/docs/services)
