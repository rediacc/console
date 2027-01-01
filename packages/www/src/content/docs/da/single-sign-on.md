---
title: Single sign-on og sammenkædede konti
description: "Log ind med Google, GitHub, Microsoft eller GitLab, via en organisations egen OpenID Connect-udbyder eller via SAML eller LDAP på en selvhostet server. Omfatter også sammenkædede konti og hvordan sessioner forbliver bundet til én organisation."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: da
sourceHash: "df304669e9657c77"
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
- Når du vælger en anden organisation i portalens menu for arbejdsområder, åbnes en ny session, der er bundet til den valgte organisation, og den gamle afsluttes. En session, der er startet med en social konto, skifter på samme måde. En session fra en organisations single sign-on kan ikke skifte, og en organisation, der kræver sit eget login, svarer 403 `SSO_REQUIRED` med sin login-URL.
- En session, som serveren har tilbagekaldt, får svaret 401 `SESSION_REBIND`. Sessioner, der er oprettet, før denne binding fandtes, skal logge ind én gang til.

CLI'en omsætter disse svar til almindelige meddelelser. Derefter logger du ind igen med `rdc auth login`, eller du bruger login-URL'en i meddelelsen, og gentager kommandoen.

## Single sign-on for en organisation

I Rediaccs cloud kan en organisation logge sine brugere ind gennem sin egen OpenID Connect-udbyder. Single sign-on er en del af planerne fra Professional og opefter.

1. En ejer eller administrator åbner **Single sign-on** i portalen og indtaster udbyderens udsteder, klient-id og klienthemmelighed.
2. Navnet i login-URL'en på samme side fastlægger den adresse, hvor brugerne logger ind, `/account/login/<name>`.

På siden verificeres også organisationens domæner med en TXT-post. SCIM, i planerne fra Business og opefter, lader identitetsudbyderen tilføje og fjerne medlemmer. Tokens til SCIM oprettes gennem API'et, da portalen endnu ikke har en side til dem.

## SAML og LDAP på en selvhostet server

En [selvhostet server](/da/docs/on-premise) kan logge personer ind gennem virksomhedens egen SAML-udbyder eller LDAP-katalog. Rediaccs cloud tilbyder ingen af delene, og en selvhostet server tilbyder ikke socialt login. Single sign-on er en del af planerne fra Professional og opefter.

Serveren læser indstillingerne for begge fra sine miljøvariabler. Hvis kun nogle af de påkrævede variabler er sat, starter serveren ikke, og loggen angiver, hvad der mangler. Compose-filen fra `rdc server install` giver ikke disse variabler videre, så hver variabel, der bruges, føjes til listen `environment` for tjenesten `web`.

**SAML** kræver `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` og `PUBLIC_SITE_URL`. Loginsiden viser derefter en knap, der fører til udbyderen. Udbyderen sættes op med disse værdier:

| Indstilling hos udbyderen | Værdi |
|---|---|
| Entitets-id (audience) | `https://<server>/account/api/v1/auth/saml` |
| Adresse til svaret (ACS-URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Signatur | Assertion-delen er signeret, ikke kun svaret |
| Name ID | Vedvarende (persistent). En e-mailadresse eller et midlertidigt (transient) id afvises. |
| Attribut | E-mailadressen, som `email` eller `mail` |

**LDAP** kræver `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` og `LDAP_BASE_DN`. Forbindelsen er altid krypteret: `ldaps://`, eller `ldap://` med `LDAP_START_TLS=true`. `LDAP_CA_CERT` angiver en privat certifikatmyndighed, og `LDAP_USER_FILTER` erstatter søgefilteret. Det skal indeholde `{username}`, ellers starter serveren ikke. Login sker med en anmodning, `POST /account/api/v1/auth/ldap/login` med `username` og `password`. Loginsiden har ingen formular til det.

Reglerne er de samme for begge:

- Kun medlemmer af serverens organisation kan logge ind, så en ny person inviteres først.
- Ved det første login matches e-mailadressen fra udbyderen eller kataloget med et medlem. Personer må ikke selv kunne ændre den adresse dér.
- Senere login sker ud fra det permanente id, så et nyt navn eller en ny e-mailadresse ændrer intet.
- Sessionen slutter 12 timer efter login, og [låsen for adgangsoplysninger](/da/docs/single-sign-on#the-credential-lock) gælder.

## Identiteter tilhører én server

En selvhostet server giver sig selv et id ved sit første SAML- eller LDAP-login, og hver identitet, der sammenkædes dér, bærer det. En identitet fra Rediaccs cloud logger aldrig nogen ind på en selvhostet server, og heller ikke omvendt, selv når begge bruger den samme identitetsudbyder. En person, der bruger begge, har to separate konti.
