---
title: Single sign-on og sammenkædede konti
description: Log ind med Google, GitHub, Microsoft eller GitLab, kæd de konti sammen med én Rediacc-konto, og se, hvordan sessioner er bundet til én organisation.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: da
sourceHash: "8e3fac202dd4dc98"
---

# Single sign-on og sammenkædede konti

Med socialt login kan du komme ind i portalen med en eksisterende konto hos Google, GitHub, Microsoft eller GitLab. Det er tilgængeligt i alle planer. En udbyder vises kun på loginsiden, når den er konfigureret på serveren.

## Socialt login

1. Vælg **Fortsæt med** en udbyder på loginsiden.
2. Udbyderen beder om dit samtykke og sender dig tilbage til Rediacc.
3. En kort bekræftelsesside på **/account/sso/continue** gennemfører login.

Hver udbyder skal stå inde for e-mailadressen, og en konto hos udbyderen, hvor det ikke er muligt, afvises:

- **Google.** E-mailadressen skal være verificeret.
- **GitHub.** Kontoen skal have en verificeret primær e-mailadresse og være mindst 7 dage gammel.
- **Microsoft.** Både personlige konti og arbejdskonti accepteres. En konto identificeres ved sin tenant og sit objekt-id, så den samme person i to tenants tæller som to konti.
- **GitLab.** E-mailadressen skal være bekræftet på gitlab.com.

En konto identificeres ved udbyderens faste id og aldrig ved e-mailadressen, så et skift af e-mailadresse hos udbyderen ændrer ikke, hvilken Rediacc-konto der åbnes.

## Sammenkædning med en eksisterende konto

Når udbyderens e-mailadresse passer til en eksisterende Rediacc-konto, sker der ingen automatisk sammenkædning. Sammenkædningen gennemføres først efter en af disse:

- Browseren har allerede en session på den konto.
- Der indtastes en 6-cifret kode, som er sendt til kontoens e-mailadresse.

Findes der ingen konto med e-mailadressen, oprettes der en, hvor tilmelding er åben, og e-mailadressen markeres som bekræftet. Der oprettes ingen konto fra et [lukket land](/da/docs/installation#closed-countries). I et land, hvor en konto kun er til erhvervsbrug, opretter et socialt login ingen konto: Den første tilmelding kræver en e-mailadresse og en bekræftelse af, at brugen er erhvervsmæssig. På en instans i virksomhedstilstand er tilmelding lukket, og socialt login er slået fra, indtil ejeren slår det til.

**Indstillinger** viser de sammenkædede konti. Fjerner du en sammenkædning, afsluttes alle sessioner, der er logget ind gennem den udbyder. Den eneste tilbageværende vej ind kan ikke fjernes, så du skal først have en adgangskode eller en anden udbyder.

## Låsen for adgangsoplysninger

En session, der er startet med en social konto, er ikke en session med adgangsoplysninger. En anmodning om at ændre adgangskode, registrere en adgangsnøgle, slå tofaktorgodkendelse til eller fra, ændre e-mailadresse, røre ved gendannelsesmateriale eller fjerne en sammenkædning afvises med 403 `LOCAL_FACTOR_REQUIRED`, indtil sessionen har bekræftet en lokal faktor. En ny kode fra en godkendelsesapp eller et tjek med adgangsnøgle i samme session ophæver låsen i 10 minutter. Et loginlink eller en adgangskode tæller ikke, og en bekræftelse i en anden session giver ingen adgang.

Sociale sessioner slutter desuden 12 timer efter login, uanset aktiviteten.

## Sessioner bundet til en organisation

Hver session tilhører én organisation, som vælges ved login. Har du flere organisationer og ikke angivet nogen af dem, bindes sessionen til den, der sidst er brugt.

- En anmodning, der angiver en anden organisation, får svaret 403 `ORG_SESSION_MISMATCH`, og portalen låser alle oplåste konfigurationslagre.
- Når du vælger en anden organisation i portalens menu for arbejdsområder, åbnes en ny session, der er bundet til den valgte organisation, og den gamle afsluttes. En social session kan ikke skifte, og en organisation, der kræver sit eget login, svarer 403 `SSO_REQUIRED` med sin login-URL.
- En session, som serveren har tilbagekaldt, får svaret 401 `SESSION_REBIND`. Sessioner, der er oprettet, før denne binding fandtes, skal logge ind én gang til.

CLI'en omsætter disse svar til almindelige meddelelser. Derefter logger du ind igen med `rdc auth login`, eller du bruger login-URL'en i meddelelsen, og gentager kommandoen.
