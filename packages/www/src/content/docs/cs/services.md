---
title: Služby
description: >-
  Nasazujte a spravujte kontejnerizované služby pomocí Rediaccfile: spuštění,
  zastavení, hromadné operace a pravidla compose, kterými se řídí každá služba.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: cs
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Služby

Služby jsou kontejnery, které repozitář provozuje. **Rediaccfile**, skript v Bashi uvnitř repozitáře, určuje, jak se spouštějí a zastavují, a `renet compose`, příkaz agenta Rediacc na stroji, je provozuje na vlastním démonu Dockeru daného repozitáře.

## Rediaccfile

Rediaccfile se jmenuje `Rediaccfile` nebo `rediaccfile` a leží v kořeni repozitáře nebo v podadresáři první úrovně. Skryté adresáře se přeskakují. Soubor se načítá příkazem source, takže jeho funkce sdílejí jeden shell a vidí exportované prostředí.

| Funkce | Kdy se spouští | Při selhání |
|---|---|---|
| `up()` | Repozitář se spouští | Selhání v kořeni zastaví všechno. Selhání v podadresáři se zapíše do logu a ostatní pokračují |
| `down()` | Repozitář se zastavuje | Co půjde: zkusí se každý Rediaccfile |
| `health()` | Běží kontrola stavu | Kód ukončení `0` v pořádku, `1` varování, `2` chyba, `75` ještě nabíhá |
| `repair()` | `rdc repo repair` | Opraví to, co nahlásila jeho vlastní `health()` |

Všechny funkce jsou volitelné. Minimální soubor:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Používejte `renet compose --` místo `docker compose`: nastaví hostitelskou síť, přidělí IP adresy a přidá štítky, které potřebuje proxy, a obyčejné `docker compose` je odmítnuto. Nepoužívejte `sudo docker`: `sudo` zahodí `DOCKER_HOST` a Rediacc to blokuje.

### Pořadí a rozložení

`up` spustí nejdřív kořen a potom podadresáře od A do Z. `down` projde podadresáře od Z do A a potom kořen. Každá nezávislá skupina služeb má vlastní podadresář s vlastním Rediaccfile a souborem compose.

### Prostředí

| Proměnná | Popis |
|---|---|
| `REDIACC_WORKING_DIR` | Cesta, na které je repozitář připojen |
| `REDIACC_REPOSITORY` | GUID repozitáře |
| `REDIACC_NETWORK_ID` | Identifikátor izolovaného prostředí repozitáře |
| `DOCKER_HOST` | Vlastní démon Dockeru repozitáře |
| `{SERVICE}_IP` | Adresa každé služby, například `POSTGRES_IP` |

Kontrolu stavu, opravu, časové limity a chování při vypínání popisuje [Životní cyklus Rediaccfile](/cs/docs/services-lifecycle).

## Spuštění a zastavení

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` v případě potřeby repozitář připojí, spustí jeho démona Dockeru, vytvoří ze souborů compose mapu služeb a spustí `up()` v každém Rediaccfile. Výstup pak vypíše trasy proxy pro každou službu a vlastní domény se zobrazí jako hlavní URL. 

| Přepínač | Platí pro | Popis |
|---|---|---|
| `--no-start` | `up` | Připojí a připraví bez spuštění `up()` |
| `--no-wait` | `up` | Příkaz skončí, jakmile se kontejnery spustí. Kontroly stavu doběhnou na pozadí |
| `--unmount` | `down` | Navíc zastaví démona Dockeru a odpojí repozitář |
| `--skip-router-restart` | oba | Neobnoví trasy proxy |

Po `up()` se každá služba HTTP zkouší, dokud nepřijímá spojení, aby první požadavek nenarazil na chybu 502 od proxy. Zkoušení po 15 sekundách skončí a `--no-wait` ho přeskočí.

## Hromadné operace

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` zastaví i forky. `up --all` spouští forky jen s `--include-forks` a každý, který vynechá, vypíše spolu s příkazem, který ho spustí.

| Přepínač | Popis |
|---|---|
| `--include-forks` | Jen `up`: spustí i forky |
| `--dry-run` | Ukáže, co by se stalo |
| `--parallel` | Jen `up`: spouští operace souběžně |
| `--concurrency <n>` | Jen `up`: nejvyšší počet souběžných operací (výchozí 3) |

## Tajné údaje v compose

Skutečné přihlašovací údaje nedávejte do souborů compose ani do souborů `.env` v repozitáři, protože je forky zdědí. [Tajné údaje repozitáře](/cs/docs/repositories-secrets) se vkládají při nasazení a do forků se nekopírují.

## Související

- [Životní cyklus Rediaccfile](/cs/docs/services-lifecycle): kontrola stavu, oprava, časové limity
- [Oprávnění a capabilities](/cs/docs/services-privileges)
- [Sítě služeb](/cs/docs/services-networking)
- [Automatické spouštění při startu](/cs/docs/services-autostart)
- [Síť](/cs/docs/networking) a [CLI a serverový agent](/cs/docs/cli-and-server-agent)
