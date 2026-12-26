---
title: "Back-upsnapshots"
description: "Hoe snapshots in chunkopslag werken, wat ze van het quotum kosten en wat ze niet beloven."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: nl
sourceHash: "0d7c86a79b40bf93"
---

# Back-upsnapshots

Een snapshot is een volledige, versleutelde kopie van een repository op een bepaald moment. Gegevens die de back-upopslag al heeft, worden nooit twee keer geüpload. Daaruit volgen de eigenschappen hieronder.

## Eigenschappen

- **Alleen wijzigingen kosten iets.** De eerste uitvoering uploadt alle geschreven gegevens. Latere uitvoeringen uploaden alleen gegevens die zijn veranderd en die de opslag nog niet heeft.
- **Identieke gegevens worden één keer opgeslagen.** Snapshots delen hun ongewijzigde gegevens, en dat doen een repository en haar [forks](/nl/docs/tutorial-forking) ook.
- **Herstellen wordt niet trager naarmate snapshots ouder worden.** Elke snapshot wordt rechtstreeks hersteld, zonder een keten van incrementele back-ups opnieuw af te spelen. Ruimte die nooit is beschreven, blijft leeg, dus een herstel neemt alleen de schijfruimte in die de gegevens nodig hebben.
- **Elke snapshot staat op zichzelf.** Er hoeft geen volledige back-up te worden bewaard, en een beschadigd increment kan latere snapshots niet ongeldig maken.
- **De verificatie controleert elk opgeslagen stuk aan de hand van zijn checksum.** Zie [Verifiëren en repareren](/nl/docs/backup-restore-verify).
- **Een onderbroken uitvoering gaat verder.** Gegevens die al zijn aangekomen, worden niet opnieuw verzonden.

## Opdrachten

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Optie | Effect |
|--------|--------|
| `--dry-run` | Alleen plannen. Heeft nog steeds de licentie en een accountserver nodig |
| `--cold` | Containers stoppen rond het bevriezen. Zie [Koude snapshots](/nl/docs/backup-restore-cold). Niet te combineren met `--dry-run` |
| `--reseed` | Het lokale anker niet vertrouwen en de volledige inventaris uploaden. Telt opnieuw mee voor het quotum |
| `--accept-identity-change` | De image als nieuwe uitgangssituatie nemen nadat de versleutelingsidentiteit van de repository is veranderd of de repository is gekrompen. Een geplande uitvoering geeft deze optie nooit mee |
| `--bwlimit <rate>` | Limiet voor uploaden, standaard onbeperkt |
| `--read-bwlimit <rate>` | Limiet voor het lezen van de image van de schijf (standaard `50M`, `0` = onbeperkt) |
| `--parallelism <n>` | Aantal chunks dat tegelijk wordt geüpload (standaard 4) |
| `--hash-parallelism <n>` | Aantal workers voor het hashen (standaard 1, `0` = één per CPU, maximaal 16) |
| `--cpu-limit <percent>` | CPU-plafond, 1-100 (standaard 50) |

## Kosten

Het quotum telt de fysiek unieke opgeslagen bytes na deduplicatie, dus dertig snapshots van een repository die langzaam verandert, kosten ongeveer evenveel als één. `rdc backup usage` toont de opgeslagen bytes ten opzichte van het quotum. De ruimte per abonnement staat op de [prijzenpagina](/nl/pricing). Een machine met een gratis licentie heeft geen gehoste back-up, en de back-upopdrachten weigeren die met een melding om te upgraden.

## Wat een snapshot niet belooft

- **Eén repository tegelijk.** Twee repository's die van elkaar afhangen, worden niet als gecoördineerd paar vastgelegd.
- **Geen continue replicatie.** Wat sinds de laatste snapshot is geschreven, kan verloren gaan.
- **Niet gecertificeerd als WORM.** Cellen worden alleen als nieuw geschreven, de toegang van een machine staat verwijderen niet toe, en verwijderen gebeurt aan de serverkant volgens het bewaarbeleid. Dat voorkomt dat een gecompromitteerde machine haar back-ups vernietigt, maar het is geen certificering voor naleving.

## Gerelateerd

- [Back-up en herstel](/nl/docs/backup-restore)
- [Back-upbestemmingen](/nl/docs/backup-destinations)
- [Bewaarbeleid en opslag](/nl/docs/backup-restore-retention)
