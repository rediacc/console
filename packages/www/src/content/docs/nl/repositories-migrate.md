---
title: "Een repository migreren"
description: "Verplaats een repository met een korte onderbreking naar een andere machine, en ruim resten op na mislukte bewerkingen."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: nl
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Een repository migreren

`rdc repo migrate` verplaatst een repository van de ene machine naar de andere. De eerste kopie wordt gemaakt terwijl de app draait. Daarna stopt de app, volgen de wijzigingen van sindsdien en start de app op de nieuwe machine. De onderbreking bestaat uit het afsluiten van de app, die laatste kopie en het starten op de nieuwe machine, meestal enkele seconden tot een paar minuten.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Zo verloopt een migratie

1. **Voorkopie.** De gegevens worden overgezet terwijl de repository op de bron blijft draaien.
2. **Omschakeling.** De repository stopt op de bron, een laatste ronde synchroniseert de resterende wijzigingen, en de repository start op het doel.
3. **Overzetten.** De routering wijst naar de nieuwe machine en DNS wordt bijgewerkt, tenzij `--skip-dns` is opgegeven.

Een app verhuist samen met zijn forks. Eerst worden ze allemaal gekopieerd, terwijl ze draaien. Daarna wordt elk afzonderlijk gestopt, verplaatst en weer gestart, de app als eerste. Is de schijf versleuteld en staat er in de configuratie geen wachtwoord voor, dan wordt om het wachtwoord gevraagd voordat er iets wordt gekopieerd.

Beide machines hebben een versie van Rediacc nodig die deze verplaatsing kent. Heeft een van de twee een oudere versie, dan wordt er niets gekopieerd en noemt de opdracht de machine die u moet bijwerken: `rdc machine setup <machine>`.

## De oude schijf

De oude machine bewaart de schijf van elke app nog minstens 7 dagen na de start ervan op de nieuwe machine. De schijf blijft langer wanneer de oude machine tussendoor uitstaat, want alleen de uren waarin ze draait tellen mee. Er start niets vanaf die schijf. `rdc repo deleted list` toont haar met het tijdstip waarop ze op zijn vroegst wordt verwijderd. Met `--keep-source` blijft ze staan totdat een persoon haar verwijdert, aan een terminal: `rdc repo delete my-app@server-1 --now`.

Wilt u de app terugverplaatsen met alles wat sindsdien is geschreven, gebruik dan dezelfde opdracht in omgekeerde richting. Dat kan meteen. Zolang de oude schijf er is, gaan alleen de verschillen over:

```bash
rdc repo migrate my-app --to server-1
```

De oude schijf wordt daarvoor alleen gelezen. Het tijdstip waarop ze wordt verwijderd, verandert niet. De oude machine heeft dan dus twee schijven van de app: de schijf die in gebruik is en de oudere. `rdc repo deleted list` noemt ze allebei. Een persoon aan een terminal verwijdert de oudere met `rdc repo delete my-app@server-1 --old-disk`. Tot die tijd kan de app niet worden verwijderd of opnieuw naar een andere machine worden verplaatst.

Wilt u de oude schijf nemen zoals ze is, zonder wat er sindsdien is geschreven, verwijder dan eerst de app op de nieuwe machine, zodat er nooit twee exemplaren ervan nieuwe gegevens ontvangen, en haal daarna de oude schijf terug:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Een app die forks heeft, wordt in de verwijderopdracht met zijn tag genoemd, hier `my-app:latest@server-2`.

## Wanneer een verplaatsing wordt afgebroken

De opdracht meldt waar de app en elke fork staan: op de oude machine, op de nieuwe, of ertussenin gestopt met volledige gegevens. Bij elk staat de opdracht waarmee het verdergaat. In de meeste gevallen is dat weer dezelfde `rdc repo migrate`, die beide machines bevraagt en verdergaat waar de verplaatsing is gestopt. `rdc repo status my-app` noemt ook een verplaatsing die nog openstaat, met beide wegen vooruit: de opdracht die haar afrondt en de opdracht die haar opgeeft.

Wilt u een verplaatsing opgeven terwijl de app nog op de oude machine staat, noem dan hetzelfde doel met `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

De app blijft waar hij is, en de kopie die op het doel wacht, wordt verwijderd. De opdracht meldt ook wat er van de app en zijn forks draait. Wordt een verplaatsing afgebroken, dan blijft wat daarvoor al gestopt was, gestopt. Vlak na een onderbreking kan het zijn dat de machine de app nog aan het herstarten is: de opdracht vraagt dan om haar over een paar minuten te herhalen. Is de verplaatsing al verder, dan wordt het opgeven geweigerd, met vermelding van de opdracht die de verplaatsing afrondt. `--abandon` werkt ook voor een app die intussen op zijn oude machine is verwijderd. Alleen een mens kan zo'n verplaatsing opgeven, en alleen zolang de oude machine aantoont dat zij de hele schijf nog heeft.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Opties

| Optie | Beschrijving |
|---|---|
| `--to <place>` | Doelmachine of doelcluster |
| `--provision <provider>` | Eerst het doel inrichten via een cloudprovider, bijvoorbeeld `hetzner` of `linode` |
| `--checkpoint` | Niet geaccepteerd in deze versie. De app start vanaf zijn schijf |
| `--bwlimit <limit>` | Maximale overdrachtssnelheid, bijvoorbeeld `12.5M`, `12Mi` of `100Mbps` |
| `--skip-dns` | DNS-records niet wijzigen |
| `--keep-source` | De oude schijf bewaren totdat een persoon haar verwijdert. Zonder deze optie verdwijnt ze na minstens 7 dagen |
| `--abandon` | Een afgebroken verplaatsing opgeven, terwijl de app nog op de oude machine staat |
| `--delta-base <guid>`, `--strategy <strategy>` | Geavanceerde sturing van de delta bij de omschakeling. Zie [deltaoverdracht](/nl/docs/repo-branching-delta) |

## Push of migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Bewerking | Kopiëren | Verplaatsen |
| De bron daarna | Ongewijzigd | Gestopt, de schijf ervan blijft minstens 7 dagen bewaard, of met `--keep-source` totdat een persoon haar verwijdert |
| Downtime | Geen | Korte omschakeling |
| DNS-update | Nee | Ja, tenzij `--skip-dns` |
| Gebruikelijk gebruik | Back-up, stagingkloon | Vervanging van een machine |

## Resten opruimen

Na het verwijderen van repository's of het herstellen na mislukte bewerkingen kunnen er verweesde koppelmappen en vergrendelingsbestanden achterblijven. Bekijk eerst wat er wordt verwijderd en verwijder het dan:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Alleen resources waarvoor geen bijbehorende repository-image bestaat, worden verwijderd, en koppelmappen die niet leeg zijn, worden nooit verwijderd. Zie [Opschonen](/nl/docs/pruning) voor alle opties.

## Gerelateerd

- [Repository's](/nl/docs/repositories)
- [Tutorial over live migratie](/nl/docs/tutorial-live-migration)
- [Migratiegids](/nl/docs/migration)
