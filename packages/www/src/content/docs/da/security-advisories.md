---
title: Sikkerhedsvarsler
description: Sådan når sikkerhedsvarsler ud til et team, hvordan eksponeringen kontrolleres, hvem der godkender en rettelse, og hvordan du styrer, hvad du modtager.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: da
sourceHash: "07c071a3bfbb96a4"
---

# Sikkerhedsvarsler

Rediacc holder øje med offentlige kilder om sårbarheder, udvælger og bearbejder de poster, der betyder noget, og leverer dem til hvert team som en sag. En sag registrerer, om teamets containere er berørt, hvem der håndterer den, og hvilken rettelse der blev valgt og godkendt.

## Kilder og det kuraterede feed

- **Kildeposter** kommer fra OSV-databasen og CISA's liste Known Exploited Vulnerabilities. En kilde, der ikke kan nås, vises som ikke hentet siden et tidspunkt, aldrig som ren.
- **Kuraterede varsler** er Rediaccs offentliggjorte poster: berørte komponenter og versioner, en sonde til eksponering, en prompt til rettelse, en alvorlighed og et flag for kendt udnyttelse. De leveres som et signeret feed, og signaturen på hver post verificeres før brug.

Installationer uden netadgang importerer en feedfil med `rdc advisory import <file>`.

## Indstillinger

Kortet **Sikkerhedsvarsler** i indstillingerne angiver en mindste alvorlighed, komponenter, der skal springes over, og om du vil modtage udsendelser. En udsendelse går til alle teams, fordi det er ukendt, om man er berørt, indtil det er kontrolleret. Den når som standard ejeren og teamets administratorer, og hver bruger kan fravælge den. Teams med stak-labels modtager også matchende varsler ([Agentisk drift](/da/docs/agentic-operations#stack-labels)).

## Sagstavlen

`/account/advisories` viser et teams sager med alvorlighed, status, berørte repositories og vurderinger, hvem der har overtaget sagen, den fælles chat og ubesvarede spørgsmål.

| Handling | Virkning |
|---|---|
| **Tjek nu** | Kører eksponeringskontrollen |
| **Ret med AI** | Klikket med samtykke, der starter modellen hos medlemmets egen udbyder |
| **Overtag** | Markerer medlemmet som den, der arbejder på sagen; andre ser, hvem det er, og kan deltage i chatten |
| **Spring over**, **Udsæt** | Lukker sagen med en begrundelse, eller skjuler den i 1, 7 eller 30 dage |

## Eksponeringskontrol

`rdc advisory check <advisory-id> [<repo-ref>...]` kører varslets sonde mod containerne, uden kald til en model, og giver hver container en vurdering: eksponeret, sårbar, men kan ikke nås, ikke berørt eller ukendt (behandles aldrig som sikker). Se [Sikkerhedsvarsler: kontroller og rettelser](/da/docs/security-advisories-fixes#exposure-check).

## Strategier for rettelser

[Strategierne](/da/docs/security-advisories-fixes#strategies) er defineret, hver med det datatab, den medfører. Spørgsmålskortet, der tilbyder dem, er planlagt og endnu ikke koblet til.

## Godkendelser

I dag arbejder assistenten i sagens chat som i enhver anden chat: den spørger før nogle trin, og andre trin kan køre uden et spørgsmål ([Assistentchat](/da/docs/ai-console#assistant-chat)). Planlagt og endnu ikke koblet til: en teamadministrator svarer på strategien, godkendelsens omfang og hvert valg om datatab, og det første svar gælder og gemmes med navnet på den, der svarede.

Når det er koblet til, dækker én godkendelse enten et enkelt trin, alle datasikre trin i den valgte strategi på ét repository, den samme strategi på alle berørte repositories eller en stående tilladelse til varslets sikre trin på navngivne repositories. En godkendelse er bundet til planen, så en anden plan kræver sin egen, og den udløber efter 24 timer. Et trin, der kan miste data, godkendes aldrig på forhånd: det spørger, når det kører, og ingen tilladelse dækker det.

### Godkend fra en advarsel

1. Åbn advarslen, som fører til `/account/approve/` med anmodningen.
2. Læs planen, der vises, før der spørges om noget.
3. Godkend med en adgangsnøgle, der er bundet til den anmodning. Uden en adgangsnøgle bruges den indloggede session og en ekstra bekræftelse.

Samme side godkender kommandoer, der kommer fra CLI'en, med en matchkode. Godkend kun, når den svarer til den kode, der blev vist, hvor kommandoen kørte. En udløbet anmodning kan ikke godkendes.

## Kuratering (root)

`/account/admin/advisories` er redaktionssiden for root-installationen. Den viser kildeposter, redigerer kuraterede varsler, forhåndsviser dem mod testdata til sonder og udgiver dem eller trækker dem tilbage. **Udkast med AI** bruger Rediacc-kreditter. Et udsendelsesflag åbner en sag for alle teams.

## Relateret

- [Sikkerhedsvarsler: kontroller og rettelser](/da/docs/security-advisories-fixes)
- [Agentisk drift](/da/docs/agentic-operations)
- [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety)
