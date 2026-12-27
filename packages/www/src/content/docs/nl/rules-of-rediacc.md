---
title: "Regels van Rediacc"
description: "De afspraken die een applicatie moet volgen om in een Rediacc-repository te draaien: Rediaccfile, compose, deployment en veelgemaakte fouten."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: nl
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Regels van Rediacc

Elke repository draait in een geïsoleerde omgeving met een eigen Docker-daemon, een versleuteld volume en een eigen adresbereik. Een applicatie die de regels op deze pagina volgt, werkt daar ongewijzigd. Netwerken, opslag, live migratie en beveiliging hebben eigen pagina's.

## Rediaccfile

- Elke repository heeft een `Rediaccfile` nodig, een bash-script met functies voor de levenscyclus.
- `up()` start de diensten en `down()` stopt ze. `info()` is optioneel en meldt de status.
- Het bestand wordt met source ingeladen, dus het kan zowel shellvariabelen als omgevingsvariabelen gebruiken.

| Variabele | Beschrijving |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Hoofdmap van de aangekoppelde repository |
| `REDIACC_NETWORK_ID` | Identificatie van de geïsoleerde omgeving van de repository |
| `REDIACC_REPOSITORY` | GUID van de repository |
| `{SVCNAME}_IP` | Adres van een dienst, met de dienstnaam in hoofdletters |

Minimaal voorbeeld:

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

- **Gebruik `renet compose`, nooit `docker compose`.** Het is de opdracht van de Rediacc-agent op de machine en past netwerkisolatie, het hostnetwerk, adressen per dienst en dienstlabels toe.
- **Stel `network_mode` niet in.** Het hostnetwerk wordt voor elke dienst afgedwongen.
- **Stel de labels die `renet compose` toevoegt niet zelf in**, zoals `rediacc.service_ip`. De labels die u handmatig instelt, staan bij [Routeringslabels](/nl/docs/networking-labels).
- **Toewijzingen onder `ports:` worden genegeerd.** Voeg `rediacc.service_port` toe voor een HTTP-route (een dienst zonder dit label krijgt er geen), en `rediacc.tcp_ports` of `rediacc.udp_ports` om andere poorten door te sturen.
- **Start diensten niet met een gewone `docker run`.** Zo'n container wordt verwijderd wanneer de machine opnieuw start of de repository wordt gestopt, met alles wat hij buiten een Docker-volume heeft geschreven. Compose-diensten die `up()` start, worden bij de volgende start opnieuw aangemaakt.
- **Herstartbeleid is veilig.** Het wordt automatisch beheerd, en gestopte containers worden hersteld.
- **Gevaarlijke instellingen worden geweigerd.** `privileged: true`, `pid: host`, `ipc: host` en bind mounts van de host naar systeempaden mislukken, zowel in compose als via de Docker-API.

Binnen elke container bevat `SERVICE_IP` het eigen adres en `REDIACC_NETWORK_ID` de identificatie van de omgeving van de repository.

## Deployment

| Opdracht | Effect |
|---------|--------|
| `rdc repo up` | Koppelt het volume wanneer nodig en voert daarna `up()` uit |
| `rdc repo down` | Voert `down()` uit; `--unmount` stopt ook de Docker van de app en vergrendelt het volume |
| `rdc repo fork` | Maakt een geïsoleerde kopie met een eigen GUID en omgeving, bij elke grootte binnen seconden klaar omdat ze ongewijzigde gegevens met het origineel deelt |
| `rdc repo promote <fork>` | Vervangt de gegevens van het origineel door die van de fork en behoudt de identiteit; de oude gegevens blijven als back-upfork bestaan, en `promote` daarop draait het terug |

Na een deployment tonen `repo up` en `repo fork --up` het URL-patroon voor elke dienst met het label `rediacc.service_port`. De routes worden een paar seconden later actief. Een waarschuwing “Proxy is not running” in ontwikkelomgevingen is alleen informatief.

Een geteste fork promoveren is de veilige manier om te upgraden: fork, upgrade de fork, controleer en promoveer daarna.

## Veelgemaakte fouten

| Fout | In plaats daarvan |
|---------|---------|
| `docker compose` in de Rediaccfile | `renet compose` |
| `privileged: true` | Niet nodig. Een dienst vraagt afzonderlijke capabilities aan met een [label of `cap_add`](/nl/docs/services-privileges#capability-labels) |
| Kale IP-adressen in opgeslagen configuratie | Dienstnamen, die in elke fork juist worden omgezet |
| `rdc term connect -c` om een falende opdracht te omzeilen | Meld de fout met `rdc feedback report` |
| Resten na een verwijdering op de oude manier | `rdc machine prune <machine>` |

## Gerelateerd

- [Netwerkregels](/nl/docs/rules-of-rediacc-networking) voor adressen, routes en opslag
- [Regels voor live migratie](/nl/docs/rules-of-rediacc-criu) voor checkpoint en herstel
- [Beveiligingsregels](/nl/docs/rules-of-rediacc-security) voor versleuteling, sandbox en hostbeleid
- [Diensten](/nl/docs/services)
- [Migratiegids](/nl/docs/migration)
