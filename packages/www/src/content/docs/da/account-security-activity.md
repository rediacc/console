---
title: Aktivitet, sessioner og indstillinger
description: Gennemgå loginsessioner og kontohændelser, og administrer indstillinger for profil, adgangskode og tofaktorgodkendelse.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: da
sourceHash: "26539a11dfb215b1"
---

# Aktivitet, sessioner og indstillinger

To sider i portalen handler om personlig sikkerhed: Aktivitet viser, hvem der har gjort hvad og hvorfra, og Kontoindstillinger indeholder loginoplysningerne.

## Aktivitet og sessioner

Siden Aktivitet på **/account/activity** viser alle sessioner, der er logget ind, med IP-adresse og enhed.

- **Tilbagekald** afslutter en session.
- **Tilbagekald andre sessioner** afslutter alle undtagen den aktuelle.

Under sessionerne ligger hændelseshistorikken med et typefilter, kilde og aktør for hver hændelse og **Vis detaljer** for den fulde post.

Historikken har to visninger. Personlig viser kun medlemmets egne hændelser. Organisation viser alle medlemmers hændelser for ejere og administratorer, og en vælger indsnævrer dem til det aktuelle team eller til alle teams.

`rdc` føjer sine kommandoer på maskiner til denne historik. Sådan en hændelse indeholder navnene på maskinen og appen, kommandoen, dens resultat og, efter en fejl, en fejltekst. Den opbevares i tre måneder. På en [selvhostet kontoserver](/da/docs/on-premise) opbevares den lige så længe som serverens øvrige hændelser.

## Kontoindstillinger

Fanen Konto i indstillingsdialogen på **/account/settings** indeholder loginoplysningerne. En sikkerhedsoversigt viser antallet af aktive sessioner og den seneste sikkerhedshændelse med et link til Aktivitet.

- **Profil.** Firmanavnet og kontoens e-mailadresse. En ændring af e-mailadressen bekræftes via mail.
- **Visningsnavn.** En ændring sendes med en begrundelse og træder i kraft, når en administrator godkender den. En afventende eller afvist anmodning viser sin note.
- **Adgangskode.** Skift den aktuelle adgangskode, eller angiv en på en konto, der kun logger ind med loginlinks.
- **Tofaktorgodkendelse.** Aktivér en godkendelsesapp, eller deaktiver den ved at indtaste en bekræftelseskode.
- **Fejlrapporter og feedback.** Vælg, om fejlrapporter fra CLI'en deles med organisationens administratorer, og om konsollen skal tilbyde at sende en fejlrapport, når et problem i Rediacc forårsager en fejl.

## Relateret

- [Kontosikkerhed og API](/da/docs/account-security)
- [Kontostyring](/da/docs/account-management)
