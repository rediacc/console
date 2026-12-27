---
title: "Rediaccs regler"
description: "Konventionerna som en applikation måste följa för att köras i ett Rediacc-repository: Rediaccfile, compose, driftsättning och vanliga misstag."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: sv
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Rediaccs regler

Varje repository körs i en isolerad miljö med en egen Docker-daemon, en krypterad volym och ett eget adressintervall. En applikation som följer reglerna på den här sidan fungerar där utan ändringar. Nätverk, lagring, livemigrering och säkerhet har egna sidor.

## Rediaccfile

- Varje repository behöver en `Rediaccfile`, ett bash-skript med livscykelfunktioner.
- `up()` startar tjänsterna och `down()` stoppar dem. `info()` är valfri och rapporterar status.
- Filen körs med source, så den kan använda både skalvariabler och miljövariabler.

| Variabel | Beskrivning |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Roten för det monterade repositoryt |
| `REDIACC_NETWORK_ID` | Identifierare för repositoryts isolerade miljö |
| `REDIACC_REPOSITORY` | Repositoryts GUID |
| `{SVCNAME}_IP` | En tjänsts adress, med tjänstens namn i versaler |

Minimalt exempel:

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

- **Använd `renet compose`, aldrig `docker compose`.** Det är kommandot i Rediacc-agenten på maskinen och tillämpar nätverksisolering, värdnätverk, adresser per tjänst och tjänsteetiketter.
- **Ange inte `network_mode`.** Varje tjänst använder alltid värdens nätverk.
- **Ange inte de etiketter som `renet compose` lägger till**, till exempel `rediacc.service_ip`. Etiketterna som ska anges för hand står under [Etiketter för routning](/sv/docs/networking-labels).
- **Mappningar med `ports:` ignoreras.** Lägg till `rediacc.service_port` för en HTTP-rutt (en tjänst utan den får ingen), och `rediacc.tcp_ports` eller `rediacc.udp_ports` för att vidarebefordra andra portar.
- **Starta inte tjänster med vanlig `docker run`.** En sådan container tas bort när maskinen startas om eller repositoryt stoppas, tillsammans med allt den har skrivit utanför en Docker-volym. Compose-tjänster som `up()` startar skapas på nytt vid nästa start.
- **Omstartspolicyer är säkra att använda.** De hanteras automatiskt, och stoppade containrar återställs.
- **Farliga inställningar avvisas.** `privileged: true`, `pid: host`, `ipc: host` och bind-monteringar från värden till systemsökvägar misslyckas, både i compose och via Dockers API.

I varje container innehåller `SERVICE_IP` containerns egen adress och `REDIACC_NETWORK_ID` identifieraren för repositoryts miljö.

## Driftsättning

| Kommando | Effekt |
|---------|--------|
| `rdc repo up` | Monterar volymen vid behov och kör sedan `up()` |
| `rdc repo down` | Kör `down()`; `--unmount` stoppar även appens Docker och låser volymen |
| `rdc repo fork` | Skapar en isolerad kopia med eget GUID och egen miljö, klar på några sekunder oavsett storlek eftersom den delar oförändrade data med originalet |
| `rdc repo promote <fork>` | Ersätter originalets data med forkens och behåller dess identitet; de gamla data finns kvar i en fork som säkerhetskopia, och `promote` på den gör bytet ogjort |

Efter en driftsättning skriver `repo up` och `repo fork --up` ut URL-mönstret för varje tjänst som har etiketten `rediacc.service_port`. Rutterna blir aktiva några sekunder senare. Varningen ”Proxy is not running” i utvecklingsmiljöer är bara information.

Att befordra (promote) en testad fork är det säkra sättet att uppgradera: forka, uppgradera forken, kontrollera och befordra sedan.

## Vanliga misstag

| Misstag | Gör så här i stället |
|---------|---------|
| `docker compose` i Rediaccfile | `renet compose` |
| `privileged: true` | Behövs inte. En tjänst begär enskilda capabilities med en [etikett eller `cap_add`](/sv/docs/services-privileges#capability-labels) |
| IP-adresser direkt i sparad konfiguration | Tjänstenamn, som löses upp rätt i varje fork |
| `rdc term connect -c` för att gå runt ett kommando som misslyckas | Rapportera felet med `rdc feedback report` |
| Rester efter en borttagning på det gamla sättet | `rdc machine prune <machine>` |

## Relaterat

- [Nätverksregler](/sv/docs/rules-of-rediacc-networking) för adresser, rutter och lagring
- [Regler för livemigrering](/sv/docs/rules-of-rediacc-criu) för kontrollpunkt och återställning
- [Säkerhetsregler](/sv/docs/rules-of-rediacc-security) för kryptering, sandlåda och policyer på värden
- [Tjänster](/sv/docs/services)
- [Migreringsguide](/sv/docs/migration)
