---
title: "Kopēšana starp ierīcēm"
description: "Nosūtiet repozitoriju uz citu ierīci, ielādējiet to atpakaļ, apskatiet, kas palicis pēc nosūtīšanas, un migrējiet repozitoriju starp ierīcēm."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: lv
sourceHash: "a0edcb303573dd26"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Kopēšana starp ierīcēm

`rdc repo push` un `rdc repo pull` kopē šifrētu repozitoriju starp divām konfigurācijā jau esošām ierīcēm, izmantojot SSH. Pašā kopēšanā nepiedalās ne kontu serveris, ne mākoņkrātuve. Abām komandām vajag derīgu repozitorija licenci, un pietiek ar Free licenci ([Kas vajadzīgs katrai darbībai](/lv/docs/subscription-licensing-operations)). Ja vajadzīga vēsture ar konkrētiem laika punktiem, izmantojiet [momentuzņēmumus](/lv/docs/backup-restore-snapshots).

Katra komanda darbojas ar vienu repozitoriju, ko norāda ar atsauci (`name`, `name:tag` vai `name@machine`). Varianta, kas aptvertu visus repozitorijus, nav.

## Atzarojums citā ierīcē

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Tiek izveidots pagaidu atzarojums un nosūtīts uz `server-1`. Tad pagaidu atzarojumu noņem no pirmās ierīces un kopiju palaiž otrā ierīcē. Konfigurācijā tā ir ierakstīta kā `my-app-server-1:staging`. Bez `--up` kopija netiek palaista.

- Oriģināls turpina darboties un netiek mainīts.
- Tiek pārnesti visi lietotnes dati, arī saglabātās paroles. Tiek pārnesti arī resursu ierobežojumi.
- Ja darbība tiek pārtraukta, izpildiet to pašu komandu vēlreiz. Tā turpinās no vietas, kur apstājās.

Ja ierīcei `server-1` nav domēna, kopijai nav publiskas adreses. Lai piešķirtu adresi:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Nosūtīšana (push)

```bash
rdc repo push my-app --to server-1
```

Attēlu kopē ar to pašu GUID, tāpēc tā ir rezerves kopija vai migrācija, nevis atzarojums. Ja vajadzīga neatkarīga kopija, [izveidojiet atzarojumu otrā ierīcē](#a-fork-on-another-machine). Pirmā nosūtīšana pārnes visu attēlu. Nākamās nosūta tikai mainītos blokus attiecībā pret paturēto bāzes attēlu, bez karodziņiem. Galamērķī kopija ir rezerves kopijas artefakts, nevis strādājošs repozitorijs. Par repozitoriju to pārvērš ar:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Opcija | Ko dara |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Galamērķis. Krātuves nosaukumu noraida |
| `--provision <provider>` | Izveidot mērķi ar mākoņpakalpojumu sniedzēju, ja tā nav |
| `--checkpoint` | Šajā versijā netiek pieņemta. Lietotne startē no sava diska |
| `--force` | Pārrakstīt esošu rezerves kopiju |
| `--bwlimit <limit>` | Pārsūtīšanas ātruma ierobežojums, piemēram, `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Pašiem norādīt bāzes attēlu vai bloku atšķirību stratēģiju |

## Ielāde (pull)

```bash
rdc repo pull my-app --from server-1 --up
```

1. Atmontējiet repozitoriju, ja tas ir piemontēts. Ielāde atsakās aizstāt lietošanā esošu repozitoriju, arī tādu, kas glabājas direktorijā.
2. Izpildiet ielādi. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` un `--strategy` atbilst nosūtīšanas opcijām.
3. Norādiet `--up`, lai piemontētu un izvietotu ar to pašu komandu, vai pēc tam izpildiet `rdc repo up`.

## Ja kopija galamērķī var būt jaunāka

Nosūtīšana (push) vai ielāde (pull) aizstāj kopiju galamērķī tikai tad, ja šī kopija ir agrāks tā stāvoklis, kas tiek sūtīts. Katra parasta atsvaidzināšana tāda ir, un nekas netiek jautāts.

| Kopija galamērķī | Kas notiek |
|-----------------------------|--------------|
| Ir tāda, kādu to tur atstāja agrāka pārsūtīšana no šejienes | Tiek aizstāta |
| Kopš tā laika tur ir lietota, vai tās vietā ir ielikts kaut kas cits | Pārsūtīšanu noraida, pirms kaut kas tiek nosūtīts, arī ar `--force` |
| Nekas nepierāda, kura ir vecāka | Tiek nolikta malā, un pārsūtīšana turpinās |

Pārsūtīšanas rezultātā ir nosaukta malā noliktā kopija, tās izmērs un pēdējais ieraksts. Tā paliek, līdz cilvēks to izdzēš. `rdc machine health` par to ziņo, un tā ziņo arī par noraidītām pārsūtīšanām ar izejas kodu 1, līdz kāds pieņem lēmumu. Ierīcē, kurā glabājas kopija, šī komanda parāda katru šādu kopiju ar komandām, kas to atgriež vai izdzēš:

```bash
sudo renet repository put-aside --list
```

Pirmā pārsūtīšana pēc atjaunināšanas var vienu reizi nolikt kopiju malā, jo neviena agrāka nav atstājusi ierakstu. Katram repozitorijam glabā vienu šādu kopiju. Ja rodas šaubas par otru, pārsūtīšanu noraida.

Rezerves instances (standby) palaišana skaitās tās lietošana, un nākamo nosūtīšanu uz to noraida. Lai izmēģinātu rezerves instanci, atzarojiet tur esošo kopiju un palaidiet atzarojumu.

Ierakstu vērtē pēc tā laika. rdc nepamana tādu ierakstu, kas failam direktorijā glabātā repozitorijā atjauno precīzu veco laiku, kā to var izdarīt `rsync --inplace -t` vai VeraCrypt konteiners.

Ielāde iepriekš nepārbauda brīvo vietu. Ierīcē, kas ielādē, tai var vajadzēt vietu līdz repozitorija izmēram. Ja disks piepildās, ielāde neizdodas, ielādētais tiek noņemts, un tur esošā kopija paliek tāda, kāda bija.

To izlemj rdc, kas sāk pārsūtīšanu, tāpēc katrā datorā un katrā darbā, kas veic nosūtīšanu, vajadzīga aktuāla rdc.

## Kas paliek pēc nosūtīšanas

```bash
rdc repo list --machine server-1
```

Kopija redzama ar savu nosaukumu. Otra rinda, kurā ir tikai GUID, ir paturētā bāze; tā ļauj nākamajā reizē nosūtīt tikai izmaiņas. `rdc backup list --machine <machine>` nolasa tikai plānoto izpilžu mapes `hot/` un `cold/`, tāpēc nosūtītu kopiju neparāda.

## Migrēšana

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migrācija pārsūta divos posmos: lielākā daļa datu, kamēr repozitorijs darbojas, un tad īsa apturēšana izmaiņām. Tā pārvieto repozitoriju: pēc tam vecajā ierīcē nekas nedarbojas. Tā disku tur glabā vismaz 7 dienas vai ar `--keep-source`, līdz cilvēks to izdzēš. Skatiet [veco disku](/lv/docs/repositories-migrate#the-old-disk). Nosūtīšana avotu neaiztiek.

| Opcija | Ko dara |
|--------|--------|
| `--provision <provider>` | Izveidot mērķi ar pakalpojumu sniedzēju, piemēram, `hetzner` vai `linode` |
| `--checkpoint` | Šajā versijā netiek pieņemta. Lietotne startē no sava diska |
| `--skip-dns` | Neatjaunināt DNS ierakstus |
| `--bwlimit`, `--delta-base`, `--strategy` | Kā nosūtīšanai |

## Saistītās lapas

- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
- [Rezerves kopijas lejupielāde](/lv/docs/backup-download)
- [Repozitoriji](/lv/docs/repositories)
