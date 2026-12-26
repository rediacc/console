---
title: "Sikkerhedsmodel: godkendelser, nøgleskift og gendannelse"
description: "Adgangsnøglernes roller, hvordan farlige kommandoer godkendes, hvad der sker, når organisationsnøglen skiftes, og hvad der kan gendannes."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: da
sourceHash: "ed66a23f2d519ccb"
---

# Sikkerhedsmodel: godkendelser, nøgleskift og gendannelse

Denne side handler om de adgangsnøgler, der låser op og godkender, godkendelsestilstandene for farlige kommandoer, nøgleskiftet og gendannelsen. Den bredere model står i [Sikkerhedsmodel](/da/docs/security-model).

## Adgangsnøglernes roller

| Rolle | Adgangsnøgle | Formål |
|---|---|---|
| Oplåsningsnøgle | En adgangsnøgle med PRF: en sikkerhedsnøgle, en telefon, iCloud-nøglering, Google Adgangskodeadministrator, 1Password | Åbner konfigurationen |
| Godkendelsesnøgle | En hvilken som helst adgangsnøgle, også Bitwarden | Signerer godkendelser; åbner aldrig konfigurationen |

Én adgangsnøgle klarer som standard begge dele, når den kan låse op. Et medlem eller organisationen kan kræve en separat godkendelsesnøgle. Hvert medlem gemmer gendannelseskoden og en ekstra oplåsningsnøgle.

## Godkendelser

- **Sikker tilstand (standard).** Ét tryk pr. farlig kommando. Hver godkendelse signerer præcis den kommando og gælder én gang.
- **Tillad med risiko.** Organisationen slår det til (slået fra som standard). Et medlem kan aktivere det i 15 minutter til 8 timer, et banner vises, mens det er slået til, og det slutter, når konfigurationen låses.
- **Ikke omfattet.** Grand-repositories og sletning af hele repositories kræver også godkendelse, mens Tillad med risiko er slået til, og Tillad med risiko dækker ikke kommandoer, som en AI foreslår. AI'en spørger medlemmet før nogle trin, og andre trin kan køre uden et spørgsmål.
- **Planlagte rutiner.** Sikkerhedstjek, sikkerhedskopieringer og sundhedstjek anvender kun de typer af rettelser, som en administrator har forhåndsgodkendt, på de godkendte maskiner og repositories. Alt andet venter på en medarbejder.

## Hvilke kommandoer beder om en adgangsnøgle

I webkonsollen beder disse kommandoer om en adgangsnøgle. Alle andre kommandoer kører uden. En forhåndsvisning (`--dry-run` eller en kommando, der kun viser en forhåndsvisning, indtil `--apply` angives) ændrer intet og kræver ingen adgangsnøgle.

| Område | Kommandoer |
|---|---|
| Repositories | `repo delete`, `repo down`, `repo gc`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete` |
| Sikkerhedskopier | `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup strategy remove`, `backup toc-key sync` |
| Maskiner | `machine access push`, `machine access remove`, `machine deprovision`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `plan machines remove`, `plan retire` |
| Klynger og datastores | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfiguration og boks | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Andet | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Nogle kommandoer beder kun om den i bestemte tilfælde:

- **På et originalt repository, ikke på en kopi:** `repo merge` og `repo pull`.
- **Med en indstilling, der køber en maskine:** `repo push --provision` og `repo migrate --provision`.
- **Med en indstilling, der kasserer data:** `ops up --discard-snapshots` og `ops up --discard-disks`.
- **Med en adgangskode til det første login på en maskine:** `machine add --password`.

Listen fortæller, hvordan en kommando bekræftes, og ikke at alle kommandoer kan køre i webkonsollen.

## Nøgleskift

Et skift af organisationsnøglen har fire virkninger:

1. Hvert nuværende medlem, hvis kode administratoren har sammenlignet, modtager den nye nøgle.
2. Alle konfigurationer og deres historik får ny nøgle.
3. Serverens egen hemmelighed udskiftes.
4. Fjernede medlemmer modtager intet.

To koder sammenlignes under et opkald eller ansigt til ansigt: administratoren indtaster hvert medlems kode, og hvert medlem indtaster bokskoden, før den nye nøgle bruges. Serveren viser ingen af koderne. En organisation kan i stedet invitere alle medlemmer igen efter et nøgleskift.

## Hvad der kan gendannes

![Veje til oplåsning og gendannelse](/img/security-unlock-recovery.svg)

| Situation | Gendannelse |
|---|---|
| Mistet enhed | Lås op med den ekstra oplåsningsnøgle, og tilføj derefter en erstatning |
| Mistede oplåsningsnøgler | Lås op med gendannelsessættet, og tilmeld derefter en ny oplåsningsnøgle |
| Mistet sæt | Generer det igen fra en oplåsningsnøgle, der virker; den gamle udskrift holder op med at virke |
| Alt er mistet | En ejer eller administrator tilføjer medlemmet igen |
| Den sidste nøgleholder mister alt | Kan ikke gendannes, og derfor bedes der om en ekstra oplåsningsnøgle og en ekstra nøgleholder |
| Medlem fjernet | Vedkommendes nøgler og tokens forsvinder med det samme |

Serveren afviser en sletning af en oplåsningsnøgle, en fjernelse af et medlem eller en udmelding, der ville efterlade færre end to nøgleholdere og ingen gendannelseskode.

## Relateret

- [Sikkerhedsmodel](/da/docs/security-model)
- [Sikkerhedsvarsler](/da/docs/security-advisories#approvals)
- [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety)
