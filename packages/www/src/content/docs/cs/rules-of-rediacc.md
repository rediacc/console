---
title: "Pravidla Rediacc"
description: "Konvence, které musí aplikace dodržet, aby běžela v repozitáři Rediacc: Rediaccfile, compose, nasazení a časté chyby."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: cs
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Pravidla Rediacc

Každý repozitář běží v izolovaném prostředí s vlastním démonem Dockeru, zašifrovaným svazkem a vyhrazeným rozsahem adres. Aplikace, která dodržuje pravidla na této stránce, v něm funguje beze změn. Sítě, úložiště, živá migrace a bezpečnost mají vlastní stránky.

## Rediaccfile

- Každý repozitář potřebuje `Rediaccfile`, bashový skript s funkcemi životního cyklu.
- `up()` služby spouští a `down()` je zastavuje. `info()` je volitelná a hlásí stav.
- Soubor se načítá do shellu (source), takže může používat proměnné shellu i proměnné prostředí.

| Proměnná | Popis |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Kořenový adresář připojeného repozitáře |
| `REDIACC_NETWORK_ID` | Identifikátor izolovaného prostředí repozitáře |
| `REDIACC_REPOSITORY` | GUID repozitáře |
| `{SVCNAME}_IP` | Adresa služby, s názvem služby velkými písmeny |

Minimální příklad:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **Používejte `renet compose`, nikdy `docker compose`.** Je to příkaz agenta Rediacc na stroji a uplatňuje síťovou izolaci, síť hostitele, adresy pro jednotlivé služby a štítky služeb.
- **Nenastavujte `network_mode`.** Síť hostitele je vynucena u každé služby.
- **Nenastavujte štítky, které vkládá `renet compose`**, například `rediacc.service_ip`. Štítky, které se nastavují ručně, uvádí stránka [Směrovací štítky](/cs/docs/networking-labels).
- **Mapování `ports:` se ignoruje.** Pro HTTP trasu přidejte `rediacc.service_port` (služba bez něj žádnou nedostane) a pro přesměrování dalších portů `rediacc.tcp_ports` nebo `rediacc.udp_ports`.
- **Nespouštějte služby prostým `docker run`.** Takový kontejner se při restartu stroje nebo zastavení repozitáře odstraní spolu se vším, co zapsal mimo svazek Dockeru. Služby Compose, které spouští `up()`, se při dalším startu vytvoří znovu.
- **Zásady restartu jsou bezpečné.** Spravují se automaticky a zastavené kontejnery se obnovují.
- **Nebezpečná nastavení jsou odmítnuta.** `privileged: true`, `pid: host`, `ipc: host` a bind mounty hostitele do systémových cest selžou, v compose i přes Docker API.

Uvnitř každého kontejneru obsahuje `SERVICE_IP` jeho vlastní adresu a `REDIACC_NETWORK_ID` identifikátor prostředí repozitáře.

## Nasazení

| Příkaz | Účinek |
|---------|--------|
| `rdc repo up` | V případě potřeby připojí svazek a spustí `up()` |
| `rdc repo down` | Spustí `down()`; `--unmount` navíc zastaví Docker aplikace a svazek uzamkne |
| `rdc repo fork` | Vytvoří izolovanou kopii s vlastním GUID a prostředím, připravenou během sekund při jakékoli velikosti, protože sdílí nezměněná data s původním repozitářem |
| `rdc repo promote <fork>` | Nahradí data původního repozitáře daty forku a jeho identitu zachová; stará data zůstanou jako záložní fork a `promote` na něm změnu vrátí |

Po nasazení vypíšou `repo up` a `repo fork --up` vzor URL pro každou službu se štítkem `rediacc.service_port`. Trasy začnou fungovat o několik sekund později. Varování „Proxy is not running“ ve vývojovém prostředí je jen informativní.

Povýšení otestovaného forku je bezpečný způsob aktualizace: vytvořte fork, aktualizujte ho, ověřte a pak ho povyšte.

## Časté chyby

| Chyba | Správně |
|---------|---------|
| `docker compose` v Rediaccfile | `renet compose` |
| `privileged: true` | Není potřeba. O jednotlivé capabilities služba žádá [štítkem nebo pomocí `cap_add`](/cs/docs/services-privileges#capability-labels) |
| Holé IP adresy v uložené konfiguraci | Názvy služeb, které se správně přeloží v každém forku |
| `rdc term connect -c` jako obejití nefunkčního příkazu | Nahlaste selhání pomocí `rdc feedback report` |
| Pozůstatky po odstranění starým způsobem | `rdc machine prune <machine>` |

## Související

- [Síťová pravidla](/cs/docs/rules-of-rediacc-networking) pro adresy, trasy a úložiště
- [Pravidla živé migrace](/cs/docs/rules-of-rediacc-criu) pro checkpoint a obnovení
- [Bezpečnostní pravidla](/cs/docs/rules-of-rediacc-security) pro šifrování, sandbox a zásady hostitele
- [Služby](/cs/docs/services)
- [Průvodce migrací](/cs/docs/migration)
