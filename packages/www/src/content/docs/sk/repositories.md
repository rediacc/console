---
title: "Repozitáre"
description: "Vytvárajte, pripájajte, vypisujte, forkujte a odstraňujte šifrované repozitáre na vzdialených strojoch."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: sk
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Repozitáre

Repozitár je šifrovaná, izolovaná jednotka na vzdialenom stroji s vlastným kľúčom, ktorý sa uchováva v konfigurácii zákazníka. Po pripojení poskytuje izolovaný súborový systém pre údaje aplikácie, vyhradený démon Docker oddelený od démona hostiteľa a súkromný sieťový rozsah s vlastnou adresou pre každú službu.

## Vytvorenie repozitára

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` a `--size` (napríklad `5G` alebo `50G`) sú povinné. Príkaz vygeneruje hodnoty repozitára vrátane:

- **GUID repozitára**: identifikuje repozitár na stroji.
- **Kľúč disku**: prístupová fráza, ktorá otvára disk repozitára a jeho zálohy. Uchováva sa v konfigurácii zákazníka, v poli `credential`, a neukladá sa na stroji.

> **Kľúč disku bezpečne uložte.** Ak kľúč disku stratíte, údaje sa nedajú obnoviť.

## Pripojenie a odpojenie

Pripojenie je súčasťou nasadenia: `rdc repo up` repozitár dešifruje a pripojí a potom spustí jeho Rediaccfile. Samostatný príkaz na pripojenie neexistuje.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint` sa v tejto verzii neprijíma. Aplikácia sa spustí zo svojho disku. O spúšťaní a zastavovaní pozrite si stránku [Služby](/sk/docs/services).

## Kontrola stavu a zoznam

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Zoznam zobrazuje stĺpec `Type`:

| Typ | Význam |
|---|---|
| `grand` | Repozitár najvyššej úrovne |
| `fork` | Fork iného repozitára |
| `unknown` | CLI repozitár nedokáže zaradiť, zvyčajne ide o pozostatok prerušenej operácie |

Neznáme položky vyčistíte cez [`rdc machine prune --prune-unknown`](/sk/docs/pruning#delete-unknown-images-with---prune-unknown).

## Fork

Fork je nový, nezávislý repozitár s vlastným GUID a vlastným sieťovým rozsahom. Nezmenené údaje zdieľa s rodičom, takže je pripravený za pár sekúnd bez ohľadu na veľkosť a ďalšie miesto na disku zaberá iba podľa toho, ako sa mení.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Fork sa začína s kľúčom disku a údajmi rodiča vrátane prihlasovacích údajov uložených v súboroch. Pozrite si časť [Čo Rediacc neizoluje](/sk/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Tajomstvá, povolenia GPU a udelené oprávnenia sa nekopírujú. Fork sa začína bez nich. Pozrite si stránku [Tajomstvá](/sk/docs/repositories-secrets).
- S `--no-wait` sa príkaz skončí hneď po spustení kontajnerov. Priebeh sledujte cez `rdc machine status <machine> --containers`.

Ako forky zmrazovať, pomenovať a zlučovať ako commity v git, opisuje [Vetvenie ako v Gite](/sk/docs/repo-branching).

## Oprava vlastníctva

Súbory nahrané z pracovnej stanice si ponechajú vlastníctvo lokálneho používateľa. Odovzdajte ich univerzálnemu používateľovi `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` nastaví iného vlastníka. `--root-owned` odovzdá tomuto vlastníkovi súbory vlastnené používateľom root, s `--dry-run` na náhľad a `--undo` na vrátenie. Kedy ho použiť, ukazuje [Návod na migráciu](/sk/docs/migration).

## Overenie a použitie šablóny

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` kontroluje integritu súborového systému. `template list` zobrazí dostupné šablóny.

## Odstránenie

```bash
rdc repo delete my-app
```

Aplikácia sa zastaví a jej stroj uchováva disk najmenej 7 dní. Dovtedy sa dá obnoviť so svojimi údajmi, tajomstvami a cloudovými zálohami:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Fork sa odstráni hneď a jeho údaje sa nedajú obnoviť. Aj aplikáciu môže človek odstrániť hneď, pomocou `--now` pri termináli. AI agent to nemôže.

Pridajte `--dry-run` na náhľad. S `--now` pridajte `--purge-backups`, ak chcete, aby sa jej cloudové zálohy vymazali po uplynutí [čakacej doby pred odstránením](/sk/docs/backup-restore-retention#delayed-destruction), predvolene 7 dní, a nečakalo sa, kým zaniknú.

## Súvisiace

- [Úložisko a veľkosť repozitára](/sk/docs/repositories-storage): zmena veľkosti, trim a automatické zväčšovanie
- [Limity zdrojov repozitára](/sk/docs/repositories-limits): pamäť, CPU, I/O a RAM zväzok
- [Tajomstvá repozitára](/sk/docs/repositories-secrets): prihlasovacie údaje pri nasadení
- [Migrácia repozitára](/sk/docs/repositories-migrate): priebeh presunu a upratanie
- [Služby](/sk/docs/services)
