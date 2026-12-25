---
title: Kontosikkerhed og API
description: Loginmetoder, API-tokens, sessioner, rettighedsmodellen og godkendelse i CLI'en.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: da
sourceHash: "a28aac8898e51ee2"
---

# Kontosikkerhed og API

Rediacc godkender personer i portalen, scripts og agenter via API-tokens og CLI'en via et login med enhedskode. Tre lag af rettigheder afgør, hvad hver af dem må.

## Loginmetoder

![Auth Flow](/img/account-auth-flow.svg)

- **Adgangskode.** E-mail og adgangskode.
- **Loginlink.** Et link, der logger dig ind uden adgangskode. Det sendes på e-mail og gælder i 15 minutter.
- **Tofaktorgodkendelse.** En godkendelsesapp (TOTP) med backupkoder. Når 2FA er slået til, kræver login adgangskoden eller loginlinket samt en 6-cifret kode.
- **Sammenkædede konti.** En Google-, GitHub-, Microsoft- eller GitLab-konto, der er sammenkædet under **Indstillinger**, giver login uden adgangskode. En session, der er startet på den måde, skal bekræfte en lokal faktor, for eksempel en kode fra en godkendelsesapp, før den ændrer adgangsoplysninger. Se [Single sign-on og sammenkædede konti](/da/docs/single-sign-on).

Administrer profil, adgangskode og 2FA under [Aktivitet, sessioner og indstillinger](/da/docs/account-security-activity).

Når opsætningen af tofaktorgodkendelse har vist backupkoderne, registrerer knappen **Jeg har gemt mine koder**, at de er gemt. Knappen **Bekræft backupkoder** i kontoens indstillinger gør det samme senere. Genererer du koderne på ny, fjernes bekræftelsen, og rækken Backupkoderne er gemt i sikkerhedstjeklisten ændres tilsvarende. Ejere og administratorer af organisationen kan se medlemmernes tofaktorstatus under [Organisationssikkerhed](/da/docs/organization-security).

## API-tokens

API-tokens godkender handlinger mellem maskiner, for eksempel aktivering af licenser og statustjek.

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. Åbn **Tokens** i portalen, og vælg **+ Opret token**.
2. Vælg rettigheder og eventuelt et team.
3. Kopiér tokenet. Værdien vises kun én gang.

Et token er bundet til IP-adressen for sin første anmodning, kan begrænses til ét team og tilbagekaldes, når den, der oprettede det, forlader organisationen.

### Når IP-adressen ændrer sig

Et token afvises fra enhver anden adresse end sin egen, for eksempel når en internetudbyder har tildelt en ny.

- **Interaktiv terminal med 2FA slået til.** CLI'en beder om den 6-cifrede kode, flytter tokenet til den nye adresse og gentager kommandoen. Backupkoder accepteres ikke til en flytning.
- **Scripts og CI.** Kommandoen mislykkes og nævner to løsninger: kør en vilkårlig `rdc`-kommando én gang i en interaktiv terminal, for eksempel `rdc auth status`, og indtast koden, eller kør `rdc auth login`.
- **2FA slået fra.** Tokenet kan ikke flyttes. `rdc auth login` udsteder et nyt.
- **Forkerte koder.** 5 forkerte koder inden for 15 minutter låser flytningen, først i 5 minutter og derefter dobbelt så længe hver gang, op til 1 time. Efter 4 låsninger kan tokenet ikke flyttes før næste `rdc auth login`.

Hver flytning vises i portalens aktivitetslog med den gamle og den nye adresse.

## Log ind i CLI'en

```bash
rdc auth login
```

Kommandoen udskriver en kode og en adresse som `/account/authorize`. Når du godkender koden i en browser, er du logget ind. Det virker også på maskiner uden skærm. Til automatisering kan du angive et token med `rdc auth login --token -` eller sætte `REDIACC_TOKEN`.

[Konfigurationslageret](/da/docs/config-storage) bruger en separat godkendelse, som er bundet til den konto, der er logget ind, og udløber efter 10 minutter. [Sikkerhedsmodellen](/da/docs/security-model) forklarer, hvem der kan se hvad.

## Sessioner

| Session | Levetid | Fornyelse |
|---|---|---|
| Adgang | 15 minutter | Automatisk via refresh-sessionen |
| Refresh | 7 dage | Udskiftes ved hver brug |
| Med ekstra bekræftelse | 10 minutter | Kræver ny godkendelse |

Følsomme handlinger kræver en session med ekstra bekræftelse: ændring af adgangskode og e-mail, opsætning af 2FA, overdragelse af ejerskab og destruktive administratorhandlinger.

## Rettighedslag

![Permission Flow](/img/account-permission-flow.svg)

1. **Systemrolle.** Adgang til systemadministration.
2. **Organisationsrolle.** Ejer, administrator eller medlem.
3. **Teamrolle.** Teamadministrator eller medlem. Ejere og administratorer af organisationen er undtaget fra kontrollen på teamniveau.

En anmodning om en teamressource skal komme igennem alle de lag, der gælder.

## AI-agenter

`rdc` klassificerer hvert kald som menneske eller agent ud fra signaler i miljøet og de processer, der har startet det. Agenter får færre rettigheder, og hver afgørelse skrives til CLI'ens lokale revisionslog, en fil på den maskine, hvor `rdc` kører. Kontrollér loggen med `rdc config audit verify`. Den fulde oversigt findes i [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety).

## Relateret

- [Kontostyring](/da/docs/account-management)
- [Aktivitet, sessioner og indstillinger](/da/docs/account-security-activity)
- [Single sign-on og sammenkædede konti](/da/docs/single-sign-on)
- [Sikkerhedsmodel](/da/docs/security-model)
- [Udgivelseskanaler](/da/docs/release-channels)
