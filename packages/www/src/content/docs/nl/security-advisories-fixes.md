---
title: "Beveiligingsadviezen: controles en oplossingen"
description: "De blootstellingscontrole en de oplossingsstrategieën die de agent biedt voor een getroffen repository, wat elk met de gegevens doet, en de vragen die vóór een testfork worden gesteld."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: nl
sourceHash: "3d13867263b71051"
---

# Beveiligingsadviezen: controles en oplossingen

De blootstellingscontrole zegt of een repository is getroffen. De strategieën hieronder zijn de oplossingen die voor een getroffen repository zijn vastgelegd, elk met het bijbehorende gegevensverlies. De vraagkaart die ze in de agent aanbiedt en de goedkeuring van een oplossing door een teambeheerder ([Beveiligingsadviezen](/nl/docs/security-advisories#approvals)) zijn gepland en nog niet aangesloten: op dit moment voert u een strategie uit met de `rdc`-opdrachten die ze noemt.

## Blootstellingscontrole

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

De controle voert de probe van het advies uit tegen de containers, zonder een model aan te roepen. Een probe leest een versie, een omgevingswaarde, een overeenkomst in de configuratie of de blootstelling van een container, gebruikt alleen binaries van een toegestane lijst, en de handtekening wordt eerst geverifieerd. Elke container krijgt één oordeel.

| Oordeel | Betekenis |
|---|---|
| Blootgesteld | Getroffen en bereikbaar |
| Kwetsbaar, onbereikbaar | Getroffen maar niet bereikbaar |
| Niet getroffen | Niet getroffen |
| Onbekend | Kon niet worden gelezen; wordt nooit als veilig beschouwd |

De opdracht eindigt met `1` wanneer een repository niet kon worden gelezen.

## Strategieën

| Strategie | Wat er gebeurt | Gegevensverlies |
|---|---|---|
| Oefenen op een fork en daarna ter plekke toepassen | De oplossing draait eerst op een fork en daarna, na een snapshot, op de repository. Aanbevolen | Geen bij succes. Bij terugdraaien gaan latere schrijfbewerkingen verloren |
| Ter plekke met een snapshot | Snapshot, toepassen, verifiëren. Voor updates op patchniveau | Bij terugdraaien gaan latere schrijfbewerkingen verloren |
| Oplossen op een fork en daarna promoveren | De fork wordt gepromoveerd en de oude gegevens blijven als back-upfork bewaard | Schrijfbewerkingen tussen de fork en de promotie |
| Promoveren met een schrijfstop | Het schrijven stopt, een laatste fork wordt gerepareerd en gepromoveerd, daarna gaat het schrijven verder | Geen. De downtime duurt even lang als de schrijfstop |
| Promoveren met bijwerken | Wijzigingen sinds de fork worden samengevoegd vóór de promotie | Mogelijk, omdat het samenvoegen op bestanden werkt. Niet voor repository's met databasevolumes; niets dwingt dit nu nog af |
| Blue-green door de route om te schakelen | Het verkeer schakelt naar de gerepareerde fork en kan direct terugschakelen | Schrijfbewerkingen die de fork niet heeft gezien |
| Canary | Eerst gaat een gewogen deel van het verkeer naar de gerepareerde image. Alleen voor clusterrepository's | Geen |
| Eerst een back-up | Een back-up maken, ter plekke toepassen, bij mislukking herstellen | Bij herstellen gaan latere schrijfbewerkingen verloren |
| Risico beperken zonder upgrade | Een wijziging in de configuratie neemt de aanleiding weg | Beschikbaarheid, geen gegevens |
| Overslaan, uitstellen of het risico accepteren | De status van het dossier verandert, met een reden | Geen |

## Vóór een testfork

Gepland: de agent stelt vóór een testfork twee vragen, waarbij hij de beperktste keuze aanbeveelt, en toont zijn prompt voor de oplossing alleen-lezen in de chat als “Prompt from Rediacc, revision N”. Tot die tijd stelt u beide handmatig in:

1. **Uitgaand netwerkverkeer** van de fork: een nieuwe fork krijgt `registry`, dus de fork zelf bereikt niets daarbuiten en alleen zijn Docker-daemon downloadt images. De fork zelf kan nog steeds namen opzoeken via de nameservers van zijn machine, en `none` maakt ook daar een einde aan. `rdc repo policy set <fork> --egress` stelt `none`, `registry`, `open` of een lijst met hosts in (de fork bereikt de vermelde hosts), zie [Uitgaand verkeer van forks](/nl/docs/repositories-limits#fork-egress).
2. **Gegevenskoppeling**: `rdc repo fork --read-only` draait de containers van de fork op een alleen-lezen weergave van de gegevens.

## Kiezen

- Geef de voorkeur aan de oefening wanneer de repository gegevens bevat die niet opnieuw kunnen worden opgebouwd.
- Gebruik een schrijfstop wanneer geen enkele schrijfbewerking verloren mag gaan en een korte downtime aanvaardbaar is.
- Gebruik een beperkende maatregel wanneer er nog geen gerepareerde versie bestaat.

## Gerelateerd

- [Beveiligingsadviezen](/nl/docs/security-advisories)
- [Forks](/nl/docs/repositories)
- [Back-up en herstel](/nl/docs/backup-restore)
