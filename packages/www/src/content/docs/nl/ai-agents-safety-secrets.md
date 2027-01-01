---
title: Geheimen, maskering en forks voor AI-agents
description: Hoe de voorwaarde --current, plaatshouders en geheimen per repository voorkomen dat een AI-agent inloggegevens leest of vervangt, en wat een fork nog steeds overneemt.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: nl
sourceHash: "3b6944cdcea76b02"
---

Gevoelige wijzigingen volgen de regel van `passwd(1)`: om een geheim te wijzigen, moet u bewijzen dat u de huidige waarde kent. Mensen en agents gaan door dezelfde poort, zonder omweg via het toetsenbord. Geheimen worden ook bij het lezen geredigeerd, zodat een agent een waarde kan volgen zonder die te zien.

## De voorwaarde `--current`

1. De aanroeper geeft de huidige waarde als leesbare tekst door met `--current -`, via stdin.
2. De CLI hasht die en vergelijkt de hash met de digest van de opgeslagen waarde.
3. Bij een overeenkomst wordt de wijziging geschreven. Bij een verschil wordt ze geweigerd en in het auditlogboek vastgelegd.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` leest een waarde van stdin, zodat die niet in de shellgeschiedenis en de processenlijst terechtkomt. Eén aanroep leest één waarde. Daarom wordt eerst de oude waarde verwijderd, en `--current null` geeft daarna aan dat er geen waarde is. Voor een geheim per repository zijn de twee opdrachten `rdc repo secret unset <repo> --key <KEY> --current -` en `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Een agent die de oude waarde nooit heeft gehad, komt niet door de poort. De poort blokkeert stilzwijgend roteren, blokkeert het raden van de leesbare tekst (het digestantwoord bevat die niet) en voorkomt dat vanuit een productieshell een testwaarde wordt ingesteld.

Om te roteren zonder de oude waarde voert een mens in een interactieve terminal `rdc config field rotate --pointer <pointer> --new -` uit, of geeft `--rotate-secret` mee aan `rdc repo secret set`. Agents en scripts zonder terminal hebben `--current` nog steeds nodig.

Voer `rdc config field list --sensitive --output json` uit om de velden te tonen die een aanroeper als gevoelig moet behandelen. De opdracht geeft elk pointersjabloon en het soort terug (`secret`, `credential`, `pii` of `identifier`).

### Hints voor de volgende stap

Een mislukte voorwaarde geeft een object `errors[].next` terug in de JSON-envelop. Een agent geeft `next.options[].run` letterlijk door aan de mens, in plaats van zelf een opdracht te bedenken. De rotatieoptie voert de mens zelf uit; aan de agent wordt ze geweigerd. De opbouw van de velden staat in [JSON-uitvoer](/nl/docs/ai-agents-json-output#structured-next-action-hints).

## Maskering

Leesacties zoals `config show`, `config field get` en `config edit --dump --redacted` geven plaatshouders terug voor geheime velden:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

Het achtervoegsel van 8 tekens is een korte digest. Het onderscheidt twee waarden en kan niet worden teruggerekend. `--reveal` werkt alleen voor een mens in een interactieve terminal. Agents worden geweigerd, en elke toekenning of weigering wordt in het auditlogboek vastgelegd.

De [chat in het webportaal](/nl/docs/ai-console) maskeert ook geheimen in de uitvoer van tools voordat het model die leest. De maskering kent de exacte waarden van de geheimen die het gesprek heeft geopend (configuratievelden van het soort `secret` of `credential` en geregistreerde repositorygeheimen), uitgebreid met hun gebruikelijke schrijfwijzen. Ze maskeert ook waarden die overeenkomen met bekende patronen van geheimen, zoals sleutel-waardeparen, opties op de opdrachtregel en inloggegevens in URL's. Het model leest een plaatshouder in plaats van elke waarde.

Een tweede controle doorzoekt de hele uitgaande prompt op bekende waarden. Een waarde die aan de eerste maskering is ontsnapt, wordt daar vervangen, en de gebeurtenis wordt geteld als `secret_redacted_late`.

De persoon die de chat leest, ziet nog steeds de echte uitvoer. Elke gemaskeerde waarde wordt getekend als een label met de tekst “Verborgen voor AI: ” gevolgd door de naam van het geheim. Als u op het label klikt, verschijnt de waarde op die plek. De waarde komt uit de kopie van de uitvoer die de pagina al heeft, en er wordt geen verzoek gedaan om die op te halen.

De chat noemt de grens zelf: bekende geheimen worden voor de AI verborgen, en dat is geen belofte dat elk geheim verborgen wordt. Een geheim waarvoor de maskering geen waarde of patroon heeft, bereikt het model als leesbare tekst. Houd inloggegevens daarom waar mogelijk uit bestanden en uit de uitvoer van opdrachten ([geheimen per repository](/nl/docs/repositories-secrets)). Geheimen met minder dan zes tekens worden niet altijd gemaskeerd.

## Wat Rediacc niet isoleert

Een fork begint als een exacte kopie van de bovenliggende repository. Code, gegevens en `.env`-bestanden zijn in de fork identiek. Langdurig geldige inloggegevens voor een dienst van een derde partij (een betaalsleutel, een toegangssleutel voor de cloud) in de repository kunnen daarom worden gelezen door een agent die in de fork werkt, en de dienst van de derde partij kan de fork niet van productie onderscheiden.

| Grens | Verantwoordelijke |
|---|---|
| Repositorygegevens, toegangsbereik, beveiligingen voor agents, auditlogboek, injecteren van geheimen bij deployment | Rediacc |
| Applicatiecode die geheimen gebruikt, en inloggegevens die in een image zijn ingebakken | Ontwikkelaar van de repository |

De ingebouwde maatregel is [geheimen per repository](/nl/docs/repositories-secrets). Ze staan los van de schijf van de repository en worden niet naar een fork gekopieerd, dus een fork start met een lege lijst van geheimen. Dezelfde poort `--current` beschermt ze. Een compose-bestand in de ene repository kan niet naar de geheimen van een andere repository verwijzen.

Twee werkwijzen dichten de resterende gaten:

1. Houd inloggegevens van productie uit de eigen bestanden van de repository. Een `.env` die in de image is opgenomen, of inloggegevens die tijdens `up()` naar een volume zijn geschreven, worden naar elke fork gekopieerd. Verplaats bestaande inloggegevens naar geheimen per repository.
2. Beperk het uitgaande netwerkverkeer van een fork waar de applicatie dat toelaat. Een nieuwe fork krijgt het beleid `registry`: de fork zelf bereikt niets daarbuiten, en alleen zijn Docker-daemon downloadt images. De fork zelf kan nog steeds namen opzoeken via de nameservers van zijn machine, en `none` maakt ook daar een einde aan. `rdc repo policy set <fork> --egress` beperkt dat tot `none` of verruimt het tot een lijst met hosts ([Uitgaand verkeer van forks](/nl/docs/repositories-limits#fork-egress)).

## Gerelateerd

- [Veiligheid van AI-agents](/nl/docs/ai-agents-safety)
- [Auditlogboek](/nl/docs/ai-agents-safety-audit)
- [Versleutelde configuratieopslag](/nl/docs/config-storage)
