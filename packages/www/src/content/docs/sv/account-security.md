---
title: Kontosäkerhet och API
description: Inloggningsmetoder, API-tokens, sessioner, behörighetsmodellen och autentisering i CLI:t.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: sv
sourceHash: "a28aac8898e51ee2"
---

# Kontosäkerhet och API

Rediacc autentiserar personer i portalen, skript och agenter med API-tokens, och CLI:t med ett enhetskodflöde. Tre behörighetsnivåer avgör vad var och en av dem får göra.

## Inloggningsmetoder

![Auth Flow](/img/account-auth-flow.svg)

- **Lösenord.** E-postadress och lösenord.
- **Magisk länk.** En lösenordsfri länk via e-post, giltig i 15 minuter.
- **Tvåfaktorsautentisering.** En autentiseringsapp (TOTP) med reservkoder. När 2FA är på krävs lösenordet eller den magiska länken och en 6-siffrig kod för att logga in.
- **Länkade konton.** Ett Google-, GitHub-, Microsoft- eller GitLab-konto som är länkat under **Inställningar** loggar in utan lösenord. En session som har startats på det sättet måste bekräfta en lokal faktor, till exempel en autentiseringskod, innan den kan ändra inloggningsuppgifter. Se [Enkel inloggning och länkade konton](/sv/docs/single-sign-on).

Hantera profil, lösenord och 2FA under [Aktivitet, sessioner och inställningar](/sv/docs/account-security-activity).

När du har konfigurerat tvåfaktorsautentisering och reservkoderna visas registrerar knappen **Jag har sparat mina koder** att de är sparade. Knappen **Bekräfta reservkoder** i kontoinställningarna gör samma sak senare. Om du genererar nya koder tas bekräftelsen bort, och raden **Reservkoderna är sparade** i säkerhetschecklistan ändras också. Organisationens ägare och administratörer ser medlemmarnas tvåfaktorsstatus under [Organisationens säkerhet](/sv/docs/organization-security).

## API-tokens

API-tokens autentiserar åtgärder mellan maskiner, till exempel aktivering av licenser och statuskontroller.

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. Öppna **Tokens** i portalen och välj **+ Skapa token**.
2. Välj behörigheter (scopes) och eventuellt ett team.
3. Kopiera tokenen. Värdet visas bara en gång.

En token binds till IP-adressen för sin första begäran, kan begränsas till ett team och återkallas när den som skapade den lämnar organisationen.

### När IP-adressen ändras

En token avvisas från alla andra adresser än sin egen, till exempel när din internetleverantör har tilldelat en ny.

- **Interaktiv terminal med 2FA på.** CLI:t frågar efter den 6-siffriga koden, flyttar tokenen till den nya adressen och kör om kommandot. Reservkoder godtas inte för en flytt.
- **Skript och CI.** Kommandot misslyckas och anger två lösningar: kör valfritt `rdc`-kommando en gång i en interaktiv terminal, till exempel `rdc auth status`, och ange koden, eller kör `rdc auth login`.
- **2FA av.** Tokenen kan inte flyttas. `rdc auth login` utfärdar en ny.
- **Felaktiga koder.** 5 felaktiga koder inom 15 minuter spärrar flytten, först i 5 minuter och sedan dubbelt så länge varje gång, upp till 1 timme. Efter 4 spärrar kan tokenen inte flyttas förrän vid nästa `rdc auth login`.

Varje flytt syns i portalens aktivitetslogg med den gamla och den nya adressen.

## Logga in i CLI:t

```bash
rdc auth login
```

Kommandot skriver ut en kod och en adress, till exempel `/account/authorize`. När du godkänner koden i en webbläsare slutförs inloggningen, vilket även fungerar på maskiner utan skärm. För automatisering skickar du en token med `rdc auth login --token -` eller sätter `REDIACC_TOKEN`.

[Konfigurationslagring](/sv/docs/config-storage) använder ett separat godkännande som är bundet till det inloggade kontot och går ut efter 10 minuter. [Säkerhetsmodellen](/sv/docs/security-model) förklarar vem som kan se vad.

## Sessioner

| Session | Giltighetstid | Förnyelse |
|---|---|---|
| Access | 15 minuter | Automatiskt via refresh-sessionen |
| Refresh | 7 dagar | Byts ut vid varje användning |
| Elevated | 10 minuter | Kräver ny autentisering |

Förstärkta (Elevated) sessioner skyddar känsliga åtgärder: byte av lösenord och e-postadress, konfigurering av 2FA, överlåtelse av ägarskap och destruktiva administratörsåtgärder.

## Behörighetsnivåer

![Permission Flow](/img/account-permission-flow.svg)

1. **Systemroll.** Åtkomst till systemadministrationen.
2. **Organisationsroll.** Ägare, administratör eller medlem.
3. **Teamroll.** Teamadministratör eller medlem. Organisationens ägare och administratörer omfattas inte av teamkontrollerna.

En begäran som gäller en teamresurs måste klara alla nivåer som gäller.

## AI-agenter

`rdc` klassar varje anrop som människa eller agent utifrån signaler i miljön och processens ursprung. Agenter får färre behörigheter, och varje beslut skrivs till CLI:ts lokala granskningslogg, en fil på maskinen där `rdc` körs. Kontrollera loggen med `rdc config audit verify`. Hela matrisen finns i [Säkerhet och spärrar för AI-agenter](/sv/docs/ai-agents-safety).

## Relaterat

- [Kontohantering](/sv/docs/account-management)
- [Aktivitet, sessioner och inställningar](/sv/docs/account-security-activity)
- [Enkel inloggning och länkade konton](/sv/docs/single-sign-on)
- [Säkerhetsmodellen](/sv/docs/security-model)
- [Utgivningskanaler](/sv/docs/release-channels)
