---
title: "Problemen oplossen"
description: "Oplossingen voor veelvoorkomende problemen met SSH, installatie, repository's, diensten, Docker en de terminal, en hoe u contact opneemt met de ondersteuning."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: nl
sourceHash: "872f870150eec9b2"
---

# Problemen oplossen

De meeste problemen komen op een van deze plaatsen naar boven: de SSH-verbinding, de inrichting van de machine, de diensten van een repository of de Docker-daemon ervan. Begin met `rdc doctor`. Die controleert de CLI, de Rediacc-agent, Docker en de actieve configuratie en eindigt met `0`, `1` (waarschuwingen) of `2` (fouten).

## SSH-verbinding mislukt

1. Test de verbinding met `rdc term connect server-1 -c "hostname"`. Dit controleert in één stap DNS, de SSH-poort en de authenticatie met de sleutel.
2. Controleer het adres, de gebruiker en de poort met `rdc machine list`.
3. Maak handmatig verbinding met `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` om een probleem in de CLI te onderscheiden van een netwerkprobleem.
4. Vernieuw de hostsleutels met `rdc machine scan-keys server-1`.

## Hostsleutel komt niet overeen

Een opnieuw geïnstalleerde server of gewijzigde SSH-sleutels geven de fout “host key verification failed”. Haal de nieuwe sleutels op; dit werkt de configuratie bij:

```bash
rdc machine scan-keys server-1
```

## Inrichten van de machine mislukt

- De SSH-gebruiker heeft `sudo` zonder wachtwoord nodig.
- De server heeft vrije schijfruimte nodig.
- Voer de opdracht opnieuw uit met `--debug` voor uitgebreide uitvoer: `rdc machine setup server-1 --debug`.

Oorzaken die per distributie verschillen (SELinux, AppArmor, pakketbeheerders, een ontbrekende kernelmodule) staan in [Problemen oplossen: distributies](/nl/docs/troubleshooting-distributions).

## Aanmaken van een repository mislukt

- Controleer of de inrichting van de machine is voltooid, zodat de datastore bestaat.
- Controleer de vrije schijfruimte.
- Voer de inrichting opnieuw uit om de Rediacc-agent opnieuw te installeren als die ontbreekt.

## Diensten starten niet

1. Controleer of de Rediaccfile geldige Bash is.
2. Controleer of hij `renet compose --` aanroept en niet `docker compose` ([Diensten](/nl/docs/services)).
3. Controleer of de images kunnen worden opgehaald, bijvoorbeeld met `renet compose -- pull` in `up()`.
4. Lees de containerlogs:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Toegang geweigerd

- Repositorybewerkingen draaien op de server via `sudo`, dus de SSH-gebruiker moet dit mogen gebruiken.
- Controleer de rechten op de datastoremap.

## Problemen met Docker

Containers in de Docker van de host in plaats van die van de repository, geen netwerk binnen `docker run` en een daemon die na een upgrade van de Rediacc-agent niet meer start, komen aan bod in [Problemen oplossen: Docker](/nl/docs/troubleshooting-docker).

## Rechtenfouten in VS Code

Een fout zoals `scp: ... Permission denied` bij `rdc vscode connect` komt door bestanden die een sessie met een oudere versie van de Rediacc-agent heeft achtergelaten. Huidige versies herstellen het eigenaarschap bij het verbinden. Blijft de fout bestaan, [herstart dan de daemon van de repository](/nl/docs/troubleshooting-docker) en maak opnieuw verbinding.

## Terminal opent niet

- Voer opdrachten direct uit met `rdc term connect server-1 -c "ls -la"`.
- Voeg `--external` toe om een apart terminalvenster af te dwingen.
- Installeer op Linux `gnome-terminal`, `xterm` of een andere terminalemulator.

## Contact opnemen met de ondersteuning

Als deze oplossingen niet helpen, stuurt u via de pagina Ondersteuning in het portaal (`/account/support`) een bericht aan het Rediacc-team. U kunt binnen 48 uur een antwoord verwachten.

1. Voer `rdc doctor` uit en bewaar de uitvoer.
2. Kies een onderwerp: Algemene vraag, Technische ondersteuning, Partnerschap, Disaster recovery of Overig.
3. Beschrijf het probleem met de opdracht, de fouttekst en de betrokken machine.
4. Selecteer **Bericht verzenden**.

## Gerelateerd

- [Monitoring](/nl/docs/monitoring)
- [Problemen oplossen: Docker](/nl/docs/troubleshooting-docker)
- [Diensten](/nl/docs/services)
- [Vereisten](/nl/docs/requirements)
