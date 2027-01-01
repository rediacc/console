---
title: "Prečisťovanie"
description: "Odstránenie osirelých artefaktov dátového úložiska, neznámych obrazov repozitárov a zvyškov v lokálnej konfigurácii, aby sa uvoľnilo miesto na disku a stav zostal konzistentný."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: sk
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Prečisťovanie

Prečisťovanie odstraňuje stav, ktorý už nezodpovedá žiadnemu existujúcemu zdroju. Dva príkazy pokrývajú dva rozsahy a každý funguje bez druhého. Oba predvolene zmeny vykonajú, preto najprv spustite `--dry-run`. Skúšobné spustenie nezapíše nič, ani na stroji, ani v konfigurácii.

| Príkaz | Čo čistí |
|---|---|
| `rdc machine prune <machine>` | Artefakty dátového úložiska na stroji a voliteľne osirelé alebo neznáme obrazy repozitárov |
| `rdc config prune` | Zvyšky v lokálnej konfigurácii: cache certifikátov, archívy po lehote, neplatné odkazy |

Snímky v úložisku blokov sa tu neprečisťujú. Server ich prečisťuje podľa [pravidiel uchovávania](/sk/docs/backup-restore-retention). Miesto vnútri existujúcich repozitárov uvoľníte príkazom [`rdc repo trim`](/sk/docs/repositories-storage#reclaim-space-with-trim).

## Prečistenie stroja

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Základné spustenie upratuje to, čo po sebe zanechali odstránené repozitáre: prázdne priečinky pripojenia, staré súbory zámkov, snímky po prerušených zálohovaniach, osirelé sandboxy VS Code, osirelé reťazce firewallu a osirelé záznamy SSH `authorized_keys` repozitárov, ktoré už nie sú aktívne. Niektoré kategórie odhalia ďalšie, preto druhé spustenie zachytí nadväzujúce zvyšky. Pri čistom dátovom úložisku sa skúšobné spustenie skončí správou `No orphaned resources found. Datastore is clean.`

### Odstránenie obrazov repozitárov

Dva voliteľné prepínače odstraňujú aj obrazy repozitárov. Oba najprv kontrolujú: repozitár, ktorý je na stroji pripojený alebo beží, sa nahlási a preskočí a `--force-delete-mounted` túto ochranu vypne.

- `--orphaned-repos` je hrubý nástroj. Odstráni každý obraz, ktorý neuvádza žiadny konfiguračný súbor v `~/.config/rediacc/`, vrátane forkov vytvorených inými nástrojmi.
- `--prune-unknown` je presný a je vhodný na bežné upratovanie. Odstraňuje iba obrazy, ktoré nie sú v žiadnom z týchto konfiguračných súborov a nemajú značku forku v zrkadle stavu stroja.

Obraz, ktorý uvádza niektorá konfigurácia, sa nikdy neodstráni, a rovnako ani obraz, z ktorého pochádza fork zapísaný v konfigurácii. Ak chcete takýto rodičovský obraz odstrániť, najprv odstráňte jeho forky: príkaz ich vymenuje. Obraz odstráneného repozitára sa maže len na stroji, kde bol repozitár odstránený. Na inom stroji zostane, nech `--force` alebo `--grace-days` hovoria čokoľvek, a príkaz uvedie, ktorým príkazom ho tam odstránite: `rdc repo admin orphan delete <guid>@<machine>`. To isté platí, keď archivovaný záznam neuvádza, kde bol repozitár odstránený. `--force` iba ukončí dodatočnú lehotu archivovaných obrazov. Žiadnu otázku nepreskočí. Pri konfigurácii uloženej na serveri účtov sa číta kópia na serveri aj lokálny súbor, takže sa počíta aj lokálna úprava, ktorá ešte nie je nahraná. Ak sa niektorá konfigurácia nedá prečítať, príkaz sa odmietne, aj s `--force`, a skončí s nenulovým kódom.

Tesne pred každým odstránením sa stroj aj všetky konfigurácie prečítajú znova. Obraz, ktorý bol medzitým pripojený, obnovený alebo zaregistrovaný, sa preskočí a príkaz uvedie dôvod. Ak sa v priebehu niektorá konfigurácia už nedá prečítať, príkaz sa zastaví, oznámi, čo odstránil a čo ponechal, aj vo formáte JSON, a skončí s kódom 1.

Vo webovej konzole a cez `rdc serve` príkaz číta iba jednu konfiguráciu. Vypíše obrazy, ktoré táto konfigurácia sama archivovala, a neodstráni žiadny. Ak ich chcete odstrániť, spustite ho cez `rdc` na počítači.

### Odstránenie neznámych obrazov pomocou `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Repozitáre vytvorené pred zavedením zrkadla stavu, ktoré odvtedy neboli znova pripojené, sa v `rdc repo list -m` zobrazujú ako `unknown`, nech sú čímkoľvek. Pred odstránením si pozrite skúšobné spustenie.

Spustením forku cez `rdc repo up` sa zaznamená, že ide o fork, a `--prune-unknown` zaznamenaný fork nikdy neodstráni. Takto sa dá spustiť iba repozitár, ktorý uvádza niektorá konfigurácia. Pôvodný repozitár chráni len konfigurácia, ktorú tento počítač dokáže prečítať. Ak niektorý obraz v zozname patrí ku konfigurácii na inom počítači, nespúšťajte tu príkaz bez `--dry-run`: spustenie môže tento obraz odstrániť.

Príkaz vypíše GUID, veľkosť a vek každého obrazu a konfigurácie, ktoré prečítal. Konfigurácie na iných počítačoch medzi nimi nie sú, takže v zozname môže byť aj obraz, ktorý niektorá z nich používa.

### Odstránenie toho, čo po sebe nechali operácie push

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Push na iný stroj ponechá kópiu obrazu na oboch strojoch, takže ďalší push pošle len rozdiel. `--push-bases` tieto kópie vypíše a nič iné neodstráni. Odstráni sa len kópia, ktorá ňou určite je: stroj alebo niektorá konfigurácia má o danom push záznam. Kópia, ktorú niekto otvoril ako aplikáciu, zostane, rovnako ako všetko, čím si príkaz nie je istý. Najprv vypíše, koľko miesta sa uvoľní, a opýta sa. Ďalší push týchto aplikácií pošle raz celý obraz. AI a spustenie vo webovej konzole dostanú iba zoznam. Odstránený repozitár si vezme so sebou svoje kópie na oboch strojoch a povie, ktoré si niektorý stroj ponechal. Tie neskôr odstráni `--push-bases`.

## Prečistenie konfigurácie

`rdc config prune` pracuje iba s lokálnym konfiguračným súborom, bez SSH. Čistí tri skupiny:

1. **Záznamy v cache certifikátov**, ktorých repozitár, stroj alebo GUID už v konfigurácii nie je.
2. **Archivované repozitáre po lehote**, odstránené pred viac ako 90 dňami, ak má iný záznam v konfigurácii rovnaký kľúč disku. Záznam, ktorý uchováva jedinú kópiu kľúča disku, zostáva bez ohľadu na svoj vek a príkaz uvedie jeho názov. Mladšie záznamy sa vypíšu so zostávajúcimi dňami.
3. **Neplatné odkazy**: stroj naviazaný na stratégiu, ktorá už neexistuje, a filtre stratégií s názvom repozitára, ktorý už neexistuje. Repozitár v zozname `--include` stratégie zálohovania sa z neho vyradí, iba ak bol odstránený, alebo po otázke, pretože premenovaná aplikácia by prišla o zálohu. Keď je jej nový názov istý, zoznam ho prevezme. Posledný názov v zozname vždy zostáva, pretože prázdny zoznam znamená všetky originály.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Prepínač | Účinok |
|------|--------|
| `--purge-archived` | Odstráni každý archivovaný repozitár aj s kľúčom disku bez ohľadu na vek. Zálohy týchto repozitárov sa potom už nedajú otvoriť. Príkaz vypíše každý z nich, označí jediné kópie kľúča a vyžiada od človeka, aby napísal počet záznamov. Agentov odmietne |
| `--orphan-repos` | Presunie do archívu záznamy repozitárov, ktoré nie sú umiestnené na žiadnom stroji. Každý si ponechá kľúč disku a tajomstvá repozitára. AI to urobí iba so schválením človeka. Najprv spustite `rdc config reconcile` |
| `--gone-machine-repos` | Archivuje záznamy umiestnené na stroji, ktorý už v konfigurácii nie je. Vyberá iba túto skupinu |

Aktívnych zdrojov, prihlasovacích údajov, bloku účtu a známych hostiteľov sa príkaz nikdy nedotkne.

## Bezpečnosť

- **Viac konfigurácií.** Oba prepínače čítajú všetky konfiguračné súbory v počítači, takže repozitár v `production.json` prežije prečistenie voči `staging.json`. Zastaraná konfigurácia túto ochranu stráca.
- **Archivované záznamy.** Repozitár odstránený s `--archive-config` sa dá obnoviť príkazom `rdc repo admin archive restore <guid>`. Po 90 dňoch oba prečisťovacie príkazy záznam odstránia, ak neuchováva jedinú kópiu svojho kľúča disku. Takýto záznam zmizne, iba keď ho človek natrvalo odstráni príkazom `rdc repo admin archive purge <guid>`.
- **Dodatočná lehota pre obrazy.** Oba prepínače ponechajú obraz archivovaného repozitára na stroji, kde bol odstránený, 7 dní, pokiaľ nezadáte `--force`. `--grace-days` má prednosť pred `defaults.pruneGraceDays` a tá má prednosť pred hodnotou 7. Predvolenú hodnotu nastavíte príkazom `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. 90 dní to neskracuje. Ak sa hodiny počítača a stroja líšia, platí skorší čas.
- **Celé stroje a dátové úložiská.** `rdc machine deprovision` a `rdc datastore delete` sa odmietnu, kým je vnútri obraz, ktorý aktuálna konfigurácia neuvádza, kým sa tam ešte uchováva odstránená aplikácia, alebo keď sa obrazy nedajú vypísať. `--force` na tom nič nemení. Stroj, ktorý už neexistuje alebo už neodpovedá, sa z konfigurácie odstráni príkazom `rdc machine remove`, ktorý nič neničí.

## Súvisiace

- [Uchovávanie záloh a úložisko](/sk/docs/backup-restore-retention)
- [Repozitáre](/sk/docs/repositories)
- [Stiahnutie zálohy](/sk/docs/backup-download)
