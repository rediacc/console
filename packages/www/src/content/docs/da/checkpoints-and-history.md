---
title: "Checkpoints og historik"
description: "Hvad et checkpoint gemmer, hvordan du læser historik og ændringer, hvordan du går tilbage på en ny kopi, og hvad hvert checkpoint koster på din plan."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: da
sourceHash: "895d77c23b59d58b"
---

# Checkpoints og historik

Et **checkpoint** er en gemt tilstand af et helt repository: programmet, dets database og dets filer samlet. `rdc repo commit` tager et på et øjeblik uanset repositoryets størrelse, fordi et checkpoint deler alle uændrede data med arbejdskopien. Checkpoints giver en operatør, eller en AI-agent, der arbejder for en operatør, en historik at læse, en måde at se, hvad der er ændret, og en sikker vej tilbage.

## Hvad et checkpoint er

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Arbejdskopien skal være monteret, og den må gerne køre. Checkpointet registrerer en besked, en forfatter, tidspunktet og sit forældre-checkpoint, så checkpoints danner en historik. Arbejdskopien fortsætter uændret. Kommandoen udskriver checkpointets GUID og noterer i den lokale konfiguration, hvor checkpointet ligger.

Et checkpoint er skrivebeskyttet. Det kan ikke monteres eller startes, og intet kan ændre det senere. Det er det, der gør det til et pålideligt punkt at vende tilbage til. Vil du køre eller redigere et, skal du checke det ud i en ny kopi (se [Gå tilbage](#go-back)).

## Crash-konsistent

Et checkpoint af et kørende program er crash-konsistent: det indeholder det, et pludseligt strømsvigt ville efterlade på disken. Databaser med en journal eller write-ahead log (PostgreSQL, MySQL, SQLite og de fleste andre) genopretter sig fra den tilstand ved næste start, ligesom de ville efter et strømsvigt. Skrivninger, der stadig ligger i programmets hukommelse, er ikke med i checkpointet. Vil du have en helt stille tilstand, så stop programmet med `rdc repo down`, før du committer.

## Læs historikken

```bash
rdc repo log my-app:work
```

`log` viser checkpointene bag en arbejdskopi, nyeste først, med besked, forfatter og tidspunkt for hver. Den læser kun historikposterne, så den låser intet op og forbliver hurtig, uanset hvor mange checkpoints der er.

## Se, hvad der er ændret

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` viser de filer, der er tilføjet, ændret, slettet eller omdøbt mellem to beslægtede tilstande, for eksempel et checkpoint og arbejdskopien eller to checkpoints. Den virker uden at læse repositoryets data, så dens omkostning følger ændringens størrelse og ikke repositoryets. `--content <path>` viser forskellene linje for linje i én tekstfil. Se [rdc repo diff](/da/docs/repo-diff) for alle muligheder.

## Gå tilbage

At gå tilbage overskriver aldrig noget. `checkout` kopierer et checkpoint til en **ny** kopi, der kan skrives til, og arbejdskopien og alle checkpoints forbliver, som de var:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Det første argument er et branchnavn på arbejdskopien (se [Branchnavne](#branch-names)) eller, uden `--from`, hele GUID'et for et checkpoint, sådan som `rdc repo commit` og `rdc repo log` udskriver det. Skrevet som `<guid>@<machine>` angiver det også den maskine, der har checkpointet. Start den nye kopi, kontrollér den, og behold eller slet den. Når den skal erstatte produktionen, gør `rdc repo promote my-app:rollback-test` den til produktionsrepositoryet. Promote er destruktiv, fordi den erstatter det, produktionen indeholder. Den ændrer et grand-repository og beder derfor altid om godkendelse, et tryk på adgangsnøglen, når konfigurationen ligger i [konfigurationslageret](/da/docs/config-storage).

## Fletning

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Fletning er grov med vilje. Uden `--resolve` overtager målet hele kildens tilstand. Med `--resolve ours` eller `--resolve theirs` kommer filer, der er ændret på én side, fra den side, og filer, der er ændret på begge sider, tages i deres helhed fra den side, flaget angiver. Der er ingen fletning på linjeniveau og ingen konfliktmarkører. Se [Flet og ryd op](/da/docs/repo-branching-merge).

## Ryd op

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Intet fjernes automatisk: der er ingen opbevaringspolitik. Et checkpoint optager kun diskplads til de data, der er ændret efter det, men det løber op, så pladsforbruget vokser med hvert checkpoint, indtil `gc` køres. `gc` sletter de checkpoints, som intet branchnavn og intet `HEAD` når, og kun med `--apply`. Den rører ikke det, som en forfremmelse (promote) har erstattet, altså posterne med mærket `pre-promote-`.

## Branchnavne

```bash
rdc repo branch my-app:work --branch before-migration
```

Et branchnavn peger på det seneste checkpoint af en arbejdskopi, så `checkout` kan angive det i stedet for et GUID. Branchnavne, `HEAD` og registreringen af tidligere positioner ligger i den lokale CLI-konfiguration, ikke på maskinen, den samme opdeling, som git laver mellem objekter og refs. Når du pusher et checkpoint til en anden maskine, sendes checkpointet, ikke dets branchnavne.

## For AI-agenter

[MCP-serveren](/da/docs/ai-agents-mcp) tilbyder de samme handlinger som værktøjer: `repo_commit`, `repo_log`, `repo_diff` og `repo_checkout`. En agent kan tage et checkpoint før et risikabelt trin, læse, hvad dens arbejde har ændret, og starte forfra fra et checkpoint på en ny kopi uden at røre produktionen. Ændringer af et produktionsrepository afvises fortsat, medmindre et menneske udtrykkeligt tillader dem; se [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety).

## Hvad et checkpoint koster

Hvert checkpoint er et nyt repository med sin egen licens, og det samme gælder hvert checkout.

- **Med en konto** (gratis konto eller en betalt plan) bruger hvert checkpoint og hvert checkout ét serversetup af planens månedlige kvote. [Plangrænserne](/da/docs/subscription-licensing) viser antallet af setups pr. måned. Ét checkpoint bruger præcis ét setup, og en senere fornyelse af dets licens bruger ingen.
- **Checkpoints tæller ikke med i repository-grænsen.** Grænsen tæller kun de oprindelige repositories, så en lang historik bringer aldrig en plan over den.
- **Uden en konto** (den gratis licens) bruger hvert checkpoint og hvert checkout en af de 3 gratis licenser, som en maskine må have ad gangen, hver gyldig i 48 timer.

Flere checkpoints er en grund til at skifte til en betalt plan: den større kvote af setups dækker hyppige checkpoints, for eksempel et før hver kørsel af en agent.

**Relateret:** [Git-lignende branching](/da/docs/repo-branching), [rdc repo diff](/da/docs/repo-diff), [Tutorial om branching](/da/docs/tutorial-branching), [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety).
