---
title: "Oprydning med prune"
description: "Fjern forældreløse artefakter i datastoren, ukendte repository-images og rester i den lokale konfiguration for at frigøre diskplads og holde tilstanden sammenhængende."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: da
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Oprydning med prune

Prune fjerner tilstand, der ikke længere svarer til en eksisterende ressource. To kommandoer dækker hver sit område, og begge kan køres uden den anden. Begge udfører ændringerne som standard, så kør `--dry-run` først. En prøvekørsel skriver intet, hverken på maskinen eller i konfigurationen.

| Kommando | Rydder op i |
|---|---|
| `rdc machine prune <machine>` | Artefakter i datastoren på maskinen og, hvis du vælger det, forældreløse eller ukendte repository-images |
| `rdc config prune` | Rester i den lokale konfiguration: certifikatcache, udløbne arkiver og henvisninger til noget, der ikke findes |

Snapshots i chunklageret fjernes ikke her. Serveren fjerner dem efter en [opbevaringspolitik](/da/docs/backup-restore-retention). Brug [`rdc repo trim`](/da/docs/repositories-storage#reclaim-space-with-trim) for at frigøre plads inde i repositories, der er i brug.

## Machine prune

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Grundkørslen rydder op efter slettede repositories: tomme monteringsmapper, forældede låsefiler, snapshots fra afbrudte sikkerhedskopikørsler, forældreløse VS Code-sandboxe, forældreløse firewallkæder og forældreløse linjer i SSH-filen `authorized_keys` for repositories, der ikke længere er aktive. Nogle kategorier afslører andre, så en kørsel nummer to fanger følgevirkningen. En ren datastore afslutter prøvekørslen med `No orphaned resources found. Datastore is clean.`

### Slet repository-images

To flag, der skal vælges til, sletter også repository-images. Begge kontrollerer først: et repository, der er monteret eller kører på maskinen, meldes og springes over, og `--force-delete-mounted` tilsidesætter det.

- `--orphaned-repos` er grov. Den sletter alle images, som ingen konfigurationsfil i `~/.config/rediacc/` nævner, herunder forks lavet af andre værktøjer.
- `--prune-unknown` er målrettet og det rigtige valg til rutineoprydning. Den sletter kun images, der ikke findes i nogen af de konfigurationsfiler og ikke har nogen forkmarkering i maskinens tilstandsspejl.

Et image, som en konfiguration nævner, slettes aldrig, og det gør det image, som en konfigureret fork stammer fra, heller ikke. Vil du fjerne sådan et overordnet image, så slet først dets forks: kørslen nævner dem. Imaget fra et slettet repository fjernes kun på den maskine, hvor det blev slettet. På en anden maskine bliver det liggende, uanset hvad `--force` eller `--grace-days` siger, og kørslen nævner kommandoen, der sletter det dér: `rdc repo admin orphan delete <guid>@<machine>`. Det samme gælder, når den arkiverede post ikke oplyser, hvor repository'et blev slettet. `--force` afslutter kun fristen for arkiverede images. Flaget springer ingen spørgsmål over. For en konfiguration, der er gemt på kontoserveren, læses både serverens kopi og den lokale fil, så en lokal ændring, der endnu ikke er uploadet, tæller også. En konfiguration, der ikke kan læses, gør, at kørslen afvises, også med `--force`, og kommandoen afslutter med en kode, der ikke er nul.

Lige før hver sletning læses maskinen og alle konfigurationer igen. Et image, der i mellemtiden er blevet monteret, gendannet eller registreret, springes over, og kørslen siger hvorfor. Kan en konfiguration ikke længere læses undervejs, stopper kørslen, rapporterer, hvad den har slettet, og hvad den har ladet ligge, også i JSON, og afslutter med kode 1.

I webkonsollen og gennem `rdc serve` læser en kørsel kun én konfiguration. Den viser de images, som den konfiguration selv har arkiveret, og sletter ingen. Kør kommandoen med `rdc` på en computer for at slette dem.

### Slet ukendte images med `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Repositories, der er oprettet, før tilstandsspejlet fandtes, og som ikke er monteret siden, vises som `unknown` i `rdc repo list -m`, uanset hvad de er. Gennemgå prøvekørslen, før du sletter.

Når en fork startes med `rdc repo up`, registreres det, at den er en fork, og `--prune-unknown` sletter aldrig en registreret fork. Kun et repository, som en konfiguration nævner, kan startes på denne måde. Et originalt repository er kun beskyttet af en konfiguration, som denne computer kan læse. Når et image på listen hører til en konfiguration på en anden computer, må du ikke køre kommandoen her uden `--dry-run`: kørslen kan slette det image.

Kørslen viser GUID, størrelse og alder for hvert image og de konfigurationer, den har læst. Konfigurationer på andre computere er ikke blandt dem, så et image, som en af dem bruger, kan stå på listen.

### Fjern det, som push har gemt

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Et push til en anden maskine gemmer en kopi af imaget på begge maskiner, så næste push kun sender forskellen. `--push-bases` viser disse kopier og fjerner intet andet. Kun en kopi, der med sikkerhed er sådan en, fjernes: Maskinen eller en konfiguration har registreret det pågældende push. En kopi, som nogen har åbnet som app, bliver liggende, og det samme gør alt, som kørslen ikke er sikker på. Den viser først, hvor meget plads der kan frigøres, og spørger. Næste push af disse apps sender hele imaget én gang. En AI og en kørsel i webkonsollen får kun listen. Et slettet repository tager sine kopier med sig på begge maskiner og siger, hvilke en maskine har beholdt. Dem fjerner `--push-bases` senere.

## Config prune

`rdc config prune` arbejder kun på den lokale konfigurationsfil, uden SSH. Den rydder op i tre grupper:

1. **Poster i certifikatcachen**, hvis repository, maskine eller GUID ikke længere findes i konfigurationen.
2. **Udløbne arkiverede repositories**, der blev slettet for mere end 90 dage siden, når en anden post i konfigurationen har den samme disknøgle. En post, der har den eneste kopi af en disknøgle, bliver, uanset hvor gammel den er, og kommandoen nævner den. Yngre poster meldes med antal dage tilbage.
3. **Henvisninger til noget, der ikke findes**: en maskine knyttet til en strategi, der ikke længere findes, og strategifiltre, der nævner et repository, der ikke længere findes. Et repository i `--include`-listen i en backupstrategi tages kun ud, når det er blevet slettet, eller efter et spørgsmål, fordi en app, der har fået nyt navn, ellers ville miste sin sikkerhedskopiering. Når det nye navn er sikkert, følger listen med. Det sidste navn i en liste bliver altid stående, da en tom liste betyder alle originaler.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Flag | Virkning |
|------|--------|
| `--purge-archived` | Sletter alle arkiverede repositories med deres disknøgle uanset alder. Sikkerhedskopierne af disse repositories kan derefter ikke længere åbnes. Kommandoen viser hvert af dem, markerer de eneste kopier af en nøgle og beder en person om at indtaste antallet af poster. Agenter afvises |
| `--orphan-repos` | Flytter repository-poster, der ikke er placeret på nogen maskine, til arkivet. Hver beholder sin disknøgle og repositoryets hemmeligheder. En AI gør kun dette med en persons godkendelse. Kør `rdc config reconcile` først |
| `--gone-machine-repos` | Arkiverer poster, der er placeret på en maskine, som ikke længere findes i konfigurationen. Behandler kun denne gruppe |

Aktive ressourcer, adgangsoplysninger, kontoblokken og kendte værter røres aldrig.

## Sikkerhed

- **Flere konfigurationer.** Begge flag læser alle konfigurationsfiler på computeren, så et repository i `production.json` overlever en prune mod `staging.json`. En forældet konfiguration mister den beskyttelse.
- **Arkiverede poster.** Et repository, der er fjernet med `--archive-config`, kan gendannes med `rdc repo admin archive restore <guid>`. Efter 90 dage sletter begge prune-kommandoer posten, medmindre den har den eneste kopi af sin disknøgle. En sådan post forsvinder kun, når en person sletter den permanent med `rdc repo admin archive purge <guid>`.
- **Frist for images.** Begge flag lader et arkiveret repositorys image ligge på den maskine, hvor det blev slettet, i 7 dage, medmindre `--force` er angivet. `--grace-days` går forud for `defaults.pruneGraceDays`, som går forud for 7. Sæt standarden med `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Det forkorter ikke de 90 dage. Når urene på computeren og maskinen ikke viser det samme, tæller den tidligste tid.
- **Hele maskiner og datastores.** `rdc machine deprovision` og `rdc datastore delete` afvises, så længe de indeholder et image, som den aktuelle konfiguration ikke nævner, så længe en slettet app stadig gemmes der, eller når der ikke kan hentes en liste over images. `--force` ændrer ikke på det. En maskine, der er væk eller ikke længere svarer, fjerner du fra konfigurationen med `rdc machine remove`, som ikke ødelægger noget.

## Relateret

- [Opbevaring og lagerplads](/da/docs/backup-restore-retention)
- [Repositories](/da/docs/repositories)
- [Download af sikkerhedskopier](/da/docs/backup-download)
