---
title: Služby
description: >-
  Nasadzujte a spravujte kontajnerové služby pomocou súboru Rediaccfile:
  spustenie, zastavenie, hromadné operácie a pravidlá compose, ktorými sa riadi
  každá služba.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: sk
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Služby

Služby sú kontajnery, ktoré repozitár spúšťa. **Rediaccfile**, skript v jazyku Bash vnútri repozitára, určuje, ako sa spúšťajú a zastavujú, a `renet compose`, príkaz agenta Rediacc na stroji, ich spúšťa na vlastnom démone Docker repozitára.

## Súbor Rediaccfile

Súbor sa volá `Rediaccfile` alebo `rediaccfile` a nachádza sa v koreni repozitára alebo v podpriečinku prvej úrovne. Skryté priečinky sa preskakujú. Súbor sa načítava cez source, takže jeho funkcie zdieľajú jeden shell a vidia exportované prostredie.

| Funkcia | Spúšťa sa, keď | Pri zlyhaní |
|---|---|---|
| `up()` | sa repozitár spúšťa | Zlyhanie v koreni zastaví všetko. Zlyhanie v podpriečinku sa zapíše do protokolu a ostatné pokračujú |
| `down()` | sa repozitár zastavuje | Zastaví sa, čo sa dá: skúsi sa každý Rediaccfile |
| `health()` | beží kontrola stavu | Návratový kód `0` v poriadku, `1` varovanie, `2` chyba, `75` ešte nabieha |
| `repair()` | beží `rdc repo repair` | Opraví, čo nahlásila jeho vlastná funkcia `health()` |

Všetky funkcie sú voliteľné. Minimálny súbor:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Namiesto `docker compose` používajte `renet compose --`: nastaví sieť hostiteľa, priradí IP adresy a pridá štítky, ktoré potrebuje proxy. Obyčajný `docker compose` sa odmietne. Nepoužívajte `sudo docker`: `sudo` zahodí `DOCKER_HOST` a Rediacc to zablokuje.

### Poradie a rozloženie

`up` spustí najprv koreň a potom podpriečinky od A po Z. `down` spustí podpriečinky od Z po A a potom koreň. Nezávislé skupiny služieb majú každá vlastný podpriečinok s vlastným súborom Rediaccfile a súborom compose.

### Prostredie

| Premenná | Popis |
|---|---|
| `REDIACC_WORKING_DIR` | Cesta, kde je repozitár pripojený |
| `REDIACC_REPOSITORY` | GUID repozitára |
| `REDIACC_NETWORK_ID` | Identifikátor izolovaného prostredia repozitára |
| `DOCKER_HOST` | Vlastný démon Docker repozitára |
| `{SERVICE}_IP` | Adresa každej služby, napríklad `POSTGRES_IP` |

Kontroly stavu, opravy, časové limity a správanie pri vypínaní opisuje [Životný cyklus súboru Rediaccfile](/sk/docs/services-lifecycle).

## Spustenie a zastavenie

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` v prípade potreby pripojí repozitár, spustí jeho démona Docker, zo súborov compose vygeneruje mapu služieb a spustí `up()` v každom súbore Rediaccfile. Výstup potom vypíše trasy proxy pre každú službu a vlastné domény sa zobrazia ako hlavná URL.

| Prepínač | Platí pre | Popis |
|---|---|---|
| `--no-start` | `up` | Pripojí a pripraví bez spustenia `up()` |
| `--no-wait` | `up` | Skončí hneď po spustení kontajnerov. Kontroly stavu dobehnú na pozadí |
| `--unmount` | `down` | Zastaví aj démona Docker a odpojí repozitár |
| `--skip-router-restart` | oba | Neobnoví trasy proxy |

Po `up()` sa každá služba HTTP skúša, kým neprijíma spojenia, takže prvá požiadavka nenarazí na chybu 502 z proxy. Skúšanie sa po 15 sekundách ukončí a `--no-wait` ho preskočí.

## Hromadné operácie

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` zastaví aj forky. `up --all` spúšťa forky iba s `--include-forks` a každý, ktorý vynechá, vypíše spolu s príkazom, ktorý ho spustí.

| Prepínač | Popis |
|---|---|
| `--include-forks` | Iba `up`: spustí aj forky |
| `--dry-run` | Ukáže, čo by sa stalo |
| `--parallel` | Iba `up`: spúšťa operácie súbežne |
| `--concurrency <n>` | Iba `up`: najvyšší počet súbežných operácií (predvolene 3) |

## Tajomstvá v compose

Skutočné prihlasovacie údaje neukladajte do súborov compose ani do súborov `.env` v repozitári, pretože forky ich zdedia. [Tajomstvá repozitára](/sk/docs/repositories-secrets) sa vkladajú pri nasadení a do forkov sa nekopírujú.

## Súvisiace

- [Životný cyklus súboru Rediaccfile](/sk/docs/services-lifecycle): kontroly stavu, opravy, časové limity
- [Oprávnenia a capabilities](/sk/docs/services-privileges)
- [Sieť služieb](/sk/docs/services-networking)
- [Automatické spúšťanie pri štarte](/sk/docs/services-autostart)
- [Sieť](/sk/docs/networking) a [CLI a serverový agent](/sk/docs/cli-and-server-agent)
