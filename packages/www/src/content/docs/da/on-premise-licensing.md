---
title: "Licenser til on-premise"
description: "Hvordan en on-premise-server licenseres med et delegeringscertifikat, og hvordan du anvender og fornyer det og finder fejl."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: da
sourceHash: "1b2e28f4417b433d"
---

# Licenser til on-premise

En on-premise-server udsteder licenser lokalt under et delegeringscertifikat, der er signeret af den overordnede kontoserver. Certifikatet autoriserer serverens egen signeringsnøgle og holder den inden for abonnementets plangrænser. Det kryptografiske design er beskrevet i [Licenskæde og delegering](/da/docs/license-chain). Denne side handler om driften.

## Ét abonnement, én installation

Et abonnement har højst ét aktivt delegeringscertifikat. Hver installation håndhæver sine grænser mod sin egen lokale hovedbog, så et ekstra certifikat ville mangedoble kvoten uden nogen måde at afstemme det på. Adskilte miljøer som staging, katastrofegendannelse eller en anden region kræver hvert sit abonnement. Et ekstra aktivt certifikat afvises. Meddelelsen nævner det eksisterende certifikat, og du kan vælge at forny det (hvilket bevarer kæden) eller at tilbagekalde det og oprette et nyt (hvilket nulstiller den).

## Sådan får serveren certifikatet

Installationen genererer signeringsnøglerne på maskinen, og den konto, der er logget ind, udsteder et certifikat til netop den nøgle. Installationen kræver et login, der kan udstede delegeringscertifikater. Et ældre login eller et medlem uden den rettighed får besked om at køre `rdc auth login` igen som ejer eller administrator med 2FA. Certifikater kan også oprettes i portalen under **Certifikater**. For maskiner uden forbindelse til kontoserveren, se [On-premise offline og CLI](/da/docs/on-premise-offline).

## Udskift eller forny et certifikat

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Kommandoen overdrager certifikatet til den kørende server, som verificerer det og svarer. En server med udgående HTTPS til kontoserveren fornyer automatisk, når udløbet nærmer sig, ved hjælp af et token, der kun kan bruges til fornyelse, og som blev oprettet under installationen. En mislykket fornyelse beholder det aktuelle certifikat, indtil det udløber, og prøver igen senere.

## Når et certifikat afvises
<!-- proof: cert-at-boot, no-signing-without-cert, free-tier-relay -->

Serveren afviser et certifikat ved opstart, når det er forkert udformet, er udstedt til en anden nøgle eller ikke er signeret af Rediacc. Serveren lægger det så til side, kører videre og signerer ingen licenser: en anmodning om en licens besvares med 503 `DELEGATION_CERT_REFUSED`, og `rdc server status` viser `cert REFUSED (reason)`. Status viser også det gratis niveau, men i den tilstand kan serveren kun sende anmodninger om gratis licenser videre til Rediacc, hvilket kræver internetforbindelse. Kør `rdc server cert apply` med et gyldigt certifikat for at rette det.

Et udløbet certifikat forbliver indlæst, men serveren signerer ingen licenser med det. En anmodning om en licens besvares med 503 `DELEGATION_CERT_EXPIRED`. Maskinerne afviser også de licenser, der tidligere blev udstedt under det samme certifikat. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` og planlagte sikkerhedskopieringer stopper, indtil et gyldigt certifikat er anvendt, og licenserne er fornyet. `repo up`, `repo exec`, `repo down` og autostart efter en genstart virker stadig, og kørende tjenester fortsætter.

| Årsag (reason) | Forklaring |
|---|---|
| `malformed` | Filen er ikke et gyldigt certifikat |
| `bad-signature` | Ikke signeret med den konfigurerede upstream-nøgle |
| `wrong-key` | Udstedt til en anden nøgle end denne servers |
| `expired` | Gyldigheden er allerede udløbet |
| `not-newer` | Ikke nyere end det gældende certifikat |
| `other-subscription` | Hører til et andet abonnement |
| `chain-ahead`, `chain-fork` | Stemmer ikke med serverens lokale hovedbog over udstedelser |
| `no-upstream-key` | Serveren har ingen upstream-nøgle at verificere med |

## Sikkerhedsegenskaber

Delegeringsmodellen beskytter mod forfalskede licenser (serveren signerer kun inden for plangrænserne), deling af certifikater mellem udrulninger (et fornyet certifikat passer kun til kæden på den server, der anmodede om det), omgåelse af kvoten med flere installationer (ét certifikat pr. abonnement) og tilbagerulning af kæden. Fornyelsestokenet giver kun ret til fornyelse.

Den beskytter ikke mod en lækket privat on-premise-nøgle, som kan signere licenser, indtil certifikatet udløber. Tilbagekald certifikatet, udsted et nyt til en ny nøgle, og betragt licenser signeret med den gamle nøgle som mistænkelige. Den overordnede hovednøgle er grundlaget for tilliden (root of trust).

## Relateret

- [On-premise-installation](/da/docs/on-premise)
- [On-premise offline og CLI](/da/docs/on-premise-offline)
- [Licenskæde og delegering](/da/docs/license-chain)
- [Abonnement og licenser](/da/docs/subscription-licensing)
