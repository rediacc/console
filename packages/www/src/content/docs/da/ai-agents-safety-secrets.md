---
title: Hemmeligheder, maskering og forks for AI-agenter
description: Hvordan forudsætningen --current, maskeringsstubbe og hemmeligheder pr. repository forhindrer en AI-agent i at læse eller udskifte adgangsoplysninger, og hvad en fork stadig arver.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: da
sourceHash: "3b6944cdcea76b02"
---

Følsomme ændringer følger reglen fra `passwd(1)`: for at ændre en hemmelighed skal man bevise, at man kender den nuværende værdi. Mennesker og agenter går gennem den samme port, og der er ingen genvej fra tastaturet. Hemmeligheder maskeres også, når de læses, så en agent kan følge en værdi uden at se den.

## Forudsætningen `--current`

1. Kalderen overdrager den nuværende værdi i klartekst med `--current -`, via stdin.
2. CLI'en hasher den og sammenligner hashen med den gemte værdis digest.
3. Ved et match gennemføres ændringen. Uden match afvises den, og det registreres i revisionsloggen.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` læser en værdi fra stdin, så den holdes ude af shellhistorikken og proceslisten. Ét kald læser én værdi. Derfor fjernes den gamle værdi først, og `--current null` angiver derefter, at der ikke er nogen værdi. For en hemmelighed pr. repository er de to kommandoer `rdc repo secret unset <repo> --key <KEY> --current -` og `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

En agent, der aldrig har haft den gamle værdi, kommer ikke gennem porten. Porten blokerer for skjult rotation, forhindrer forsøg på at gætte klartekst (svaret med digest indeholder ingen) og fanger det, hvis nogen sætter en testværdi fra en produktionsshell.

For at rotere uden den gamle værdi kører et menneske ved en interaktiv terminal `rdc config field rotate --pointer <pointer> --new -` eller angiver `--rotate-secret` til `rdc repo secret set`. Agenter og scripts uden terminal skal stadig bruge `--current`.

For at få en liste over de felter, en kalder skal behandle som følsomme, skal du køre `rdc config field list --sensitive --output json`. Den returnerer hver pointerskabelon og dens type (`secret`, `credential`, `pii` eller `identifier`).

### Forslag til næste handling

En mislykket forudsætning returnerer et `errors[].next`-objekt i JSON-konvolutten. En agent videregiver `next.options[].run` ordret til mennesket i stedet for at opfinde en kommando. Muligheden for rotation skal mennesket køre, og agenten får den nægtet. Felternes opbygning står i [JSON-output](/da/docs/ai-agents-json-output#structured-next-action-hints).

## Maskering

Læsninger som `config show`, `config field get` og `config edit --dump --redacted` returnerer stubbe for hemmelige felter:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

Endelsen på 8 tegn er et kort digest. Det skelner mellem to værdier og kan ikke regnes tilbage. `--reveal` virker kun for et menneske ved en interaktiv terminal. Agenter afvises, og hver tilladelse eller afvisning registreres i revisionsloggen.

[Chatten i webportalen](/da/docs/ai-console) maskerer også hemmeligheder i output fra værktøjer, før modellen læser det. Maskeringen kender de præcise værdier af de hemmeligheder, samtalen har åbnet (konfigurationsfelter af typen `secret` eller `credential` og registrerede repository-hemmeligheder), udvidet til deres almindelige skrivemåder. Den maskerer også værdier, der matcher kendte mønstre for hemmeligheder, for eksempel nøgle-værdi-par, kommandolinjeflag og adgangsoplysninger i URL'er. Modellen læser en pladsholder i stedet for hver værdi.

En anden kontrol gennemsøger hele den udgående prompt for kendte værdier. En værdi, der er sluppet forbi den første maskering, erstattes her, og hændelsen tælles som `secret_redacted_late`.

Den, der læser chatten, ser stadig det rigtige output. Hver maskeret værdi vises som en mærkat med teksten ”Skjult for AI: ” efterfulgt af hemmelighedens label. Et klik på mærkaten viser værdien på stedet. Værdien kommer fra den kopi af outputtet, som siden allerede har, og der sendes ingen forespørgsel for at hente den.

Chatten nævner selv begrænsningen: kendte hemmeligheder skjules for AI'en, og det er ikke et løfte om, at alle hemmeligheder bliver skjult. En hemmelighed, som maskeringen hverken har en værdi eller et mønster for, når modellen som klartekst. Hold derfor adgangsoplysninger ude af filer og kommandooutput, hvor det er muligt ([hemmeligheder pr. repository](/da/docs/repositories-secrets)). Hemmeligheder med færre end seks tegn maskeres ikke altid.

## Det, Rediacc ikke isolerer

En fork starter som en nøjagtig kopi af det overordnede repository. Kode, data og `.env`-filer er identiske i forken. En agent, der arbejder i forken, kan derfor læse en langtidsholdbar adgangsoplysning til en tredjepartstjeneste (en betalingsnøgle, en adgangsnøgle til en cloud), som ligger i repositoryet, og tredjepartstjenesten kan ikke skelne forken fra produktionen.

| Grænse | Ansvarlig |
|---|---|
| Repositoryets data, adgangsomfang, værn for agenter, revisionslog, indsættelse af hemmeligheder ved udrulning | Rediacc |
| Applikationskode, der bruger hemmeligheder, og adgangsoplysninger indbygget i et image | Repositoryets udvikler |

Den indbyggede afhjælpning er [hemmeligheder pr. repository](/da/docs/repositories-secrets). De ligger adskilt fra repositoryets disk og kopieres ikke til en fork, så en fork starter med en tom oversigt over hemmeligheder. Den samme `--current`-port beskytter dem. En compose-fil i ét repository kan ikke henvise til et andet repositorys hemmeligheder.

To vaner lukker de resterende huller:

1. Hold produktionens adgangsoplysninger ude af repositoryets egne filer. En `.env`, der er committet ind i et image, eller en adgangsoplysning, der skrives til et volumen under `up()`, kopieres til hver fork. Flyt de eksisterende til hemmeligheder pr. repository.
2. Begræns en forks udgående netværk, hvor applikationen tillader det. En ny fork får politikken `registry`: selve forken når intet udenfor, og kun dens Docker-daemon henter images. Selve forken kan stadig slå navne op via navneserverne på sin maskine, og `none` sætter også en stopper for det. `rdc repo policy set <fork> --egress` indsnævrer den til `none` eller udvider den til en liste over værter ([Udgående trafik fra forks](/da/docs/repositories-limits#fork-egress)).

## Relateret

- [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety)
- [Revisionslog](/da/docs/ai-agents-safety-audit)
- [Krypteret konfigurationslager](/da/docs/config-storage)
