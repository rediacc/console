---
title: Aktivitet, sessioner och inställningar
description: Granska inloggningssessioner och kontohändelser och hantera profil, lösenord och tvåfaktorsinställningar.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: sv
sourceHash: "26539a11dfb215b1"
---

# Aktivitet, sessioner och inställningar

Två sidor i portalen gäller din personliga säkerhet: Aktivitet visar vem som gjorde vad och varifrån, och Kontoinställningar innehåller inloggningsuppgifterna.

## Aktivitet och sessioner

Sidan Aktivitet på **/account/activity** visar alla inloggade sessioner med IP-adress och enhet.

- **Återkalla** avslutar en session.
- **Återkalla andra sessioner** avslutar alla utom den aktuella.

Under sessionerna finns händelsehistoriken, med ett filter för typ, källa och aktör för varje händelse och **Visa detaljer** för hela posten.

Historiken har två omfång. Personligt visar bara medlemmens egna händelser. Organisation visar alla medlemmars händelser för ägare och administratörer, och med en omfångsväljare begränsar du dem till det aktuella teamet eller till alla team.

`rdc` lägger till sina kommandon på maskiner i den här historiken. En sådan händelse innehåller namnen på maskinen och appen, kommandot, dess resultat och, efter ett misslyckande, en feltext. Den sparas i tre månader. På en [kontoserver i egen drift](/sv/docs/on-premise) sparas den lika länge som de övriga händelserna där.

## Kontoinställningar

Fliken Konto i inställningsdialogen, på **/account/settings**, innehåller inloggningsuppgifterna. En säkerhetsöversikt visar antalet aktiva sessioner och den senaste säkerhetshändelsen, med en länk till Aktivitet.

- **Profil.** Företagsnamnet och kontots e-postadress. En ändring av e-postadressen bekräftas via e-post.
- **Visningsnamn.** En ändring skickas in med en motivering och börjar gälla när en administratör godkänner den. En väntande eller avslagen begäran visar sin anteckning.
- **Lösenord.** Byt det aktuella lösenordet, eller ange ett för ett konto som bara loggar in med magiska länkar.
- **Tvåfaktorsautentisering.** Aktivera en autentiseringsapp, eller inaktivera den genom att bekräfta en verifieringskod.
- **Återkopplingsrapporter.** Välj om felrapporter från CLI:t delas med organisationens administratörer och om konsolen ska erbjuda att skicka en buggrapport när ett problem i Rediacc orsakar ett fel.

## Relaterat

- [Kontosäkerhet och API](/sv/docs/account-security)
- [Kontohantering](/sv/docs/account-management)
