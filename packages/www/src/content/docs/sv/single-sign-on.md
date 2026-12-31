---
title: Enkel inloggning och länkade konton
description: "Logga in med Google, GitHub, Microsoft eller GitLab, via en organisations egen OpenID Connect-leverantör eller via SAML eller LDAP på en självhostad server. Tar även upp länkade konton och hur sessioner förblir bundna till en organisation."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: sv
sourceHash: "df304669e9657c77"
---

# Enkel inloggning och länkade konton

Social inloggning låter en person komma in i portalen med ett befintligt konto hos Google, GitHub, Microsoft eller GitLab. Det finns i alla planer. En leverantör visas på inloggningssidan bara när servern har den konfigurerad.

## Social inloggning

1. Välj **Fortsätt med** en leverantör på inloggningssidan.
2. Leverantören ber om samtycke och skickar dig tillbaka till Rediacc.
3. En kort bekräftelsesida på **/account/sso/continue** slutför inloggningen.

Varje leverantör måste gå i god för e-postadressen, och ett leverantörskonto som inte kan det avvisas:

- **Google.** E-postadressen måste vara verifierad.
- **GitHub.** Kontot behöver en verifierad primär e-postadress och måste vara minst 7 dagar gammalt.
- **Microsoft.** Personliga konton och arbetskonton godtas. Ett konto identifieras av sitt tenant-id och objekt-id, så samma person i två tenants räknas som två konton.
- **GitLab.** E-postadressen måste vara bekräftad på gitlab.com.

Ett konto identifieras av leverantörens stabila id och aldrig av e-postadressen, så om du byter e-postadress hos leverantören öppnas fortfarande samma Rediacc-konto.

## Länka till ett befintligt konto

När leverantörens e-postadress matchar ett befintligt Rediacc-konto länkas ingenting automatiskt. Länkningen slutförs först efter något av följande:

- Webbläsaren har redan en session för det kontot.
- En 6-siffrig kod som skickats till kontots e-postadress anges.

Om e-postadressen inte har något konto skapas ett där registreringen är öppen, och e-postadressen markeras som verifierad. Inget konto skapas från ett [stängt land](/sv/docs/installation#closed-countries). I ett land där ett konto bara får användas i arbetet skapar en social inloggning inget konto: den första registreringen kräver en e-postadress och en bekräftelse på att kontot används i arbetet. På en instans i företagsläge är registreringen stängd och social inloggning avstängd tills ägaren aktiverar den.

**Inställningar** listar de länkade kontona. När du kopplar bort ett konto avslutas alla sessioner som loggades in genom den leverantören. Det enda återstående sättet att logga in kan inte kopplas bort, så ett lösenord eller en annan leverantör måste läggas till först.

## Låset för inloggningsuppgifter

En session som startade med ett socialt konto är inte en session med egna inloggningsuppgifter. En begäran om att byta lösenord, registrera en passkey, slå på eller av tvåfaktorsautentisering, byta e-postadress, ändra återställningsuppgifter eller koppla bort ett konto nekas med 403 `LOCAL_FACTOR_REQUIRED` tills sessionen har bekräftat en lokal faktor. En ny kod från autentiseringsappen eller en kontroll med passkey i samma session häver låset i 10 minuter. En magisk länk eller ett lösenord räknas inte, och en bekräftelse i en annan session gäller inte här.

Sessioner med social inloggning avslutas dessutom 12 timmar efter inloggningen, oavsett aktivitet.

## Sessioner bundna till en organisation

Varje session tillhör en organisation, som väljs vid inloggningen. Om du har flera organisationer och ingen anges binds sessionen till den som användes senast.

- En begäran som anger en annan organisation besvaras med 403 `ORG_SESSION_MISMATCH`, och portalen låser eventuella upplåsta konfigurationslager.
- När du väljer en annan organisation i arbetsytans meny i portalen öppnas en ny session bunden till målet, och den gamla avslutas. En session som startades med ett socialt konto byter på samma sätt. En session från en organisations enkel inloggning (SSO) kan inte byta, och en organisation som kräver sin egen inloggning svarar 403 `SSO_REQUIRED` med sin inloggningsadress.
- En session som servern har återkallat besvaras med 401 `SESSION_REBIND`. För sessioner som skapades innan den här bindningen fanns måste du logga in en gång till.

CLI:t gör om dessa svar till begripliga meddelanden. Efter ett sådant loggar du in igen med `rdc auth login`, eller med inloggningsadressen i meddelandet, och upprepar kommandot.

## Enkel inloggning för en organisation

I Rediaccs moln kan en organisation logga in sina användare via sin egen OpenID Connect-leverantör. Enkel inloggning ingår i planerna från Professional och uppåt.

1. En ägare eller administratör öppnar **Enkel inloggning** i portalen och anger leverantörens utfärdare, klient-ID och klienthemlighet.
2. Namnet i inloggnings-URL:en på samma sida bestämmer adressen där användarna loggar in, `/account/login/<name>`.

På sidan verifieras också organisationens domäner med en TXT-post. SCIM, i planerna från Business och uppåt, låter identitetsleverantören lägga till och ta bort medlemmar. Dess token skapas via API:et, eftersom portalen ännu inte har någon sida för dem.

## SAML och LDAP på en självhostad server

En [självhostad server](/sv/docs/on-premise) kan logga in personer via företagets egen SAML-leverantör eller LDAP-katalog. Rediaccs moln erbjuder ingetdera, och en självhostad server erbjuder ingen social inloggning. Enkel inloggning ingår i planerna från Professional och uppåt.

Servern läser inställningarna för båda från sina miljövariabler. Om bara några av de obligatoriska variablerna är satta startar inte servern, och loggen anger vad som saknas. Compose-filen från `rdc server install` skickar inte vidare dessa variabler, så varje variabel som används läggs till i listan `environment` för tjänsten `web`.

**SAML** kräver `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` och `PUBLIC_SITE_URL`. Inloggningssidan visar då en knapp som leder till leverantören. Leverantören ställs in med följande värden:

| Inställning hos leverantören | Värde |
|---|---|
| Entitets-ID (audience) | `https://<server>/account/api/v1/auth/saml` |
| Adress för svaret (ACS-URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Signatur | Assertion-delen är signerad, inte bara svaret |
| Name ID | Beständigt (persistent). En e-postadress eller ett tillfälligt (transient) ID avvisas. |
| Attribut | E-postadressen, som `email` eller `mail` |

**LDAP** kräver `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` och `LDAP_BASE_DN`. Anslutningen är alltid krypterad: `ldaps://`, eller `ldap://` med `LDAP_START_TLS=true`. `LDAP_CA_CERT` anger en privat certifikatutfärdare, och `LDAP_USER_FILTER` ersätter sökfiltret. Det måste innehålla `{username}`, annars startar inte servern. Inloggningen är en förfrågan, `POST /account/api/v1/auth/ldap/login` med `username` och `password`. Inloggningssidan har inget formulär för den.

Reglerna är desamma för båda:

- Endast medlemmar i serverns organisation kan logga in, så en ny person bjuds in först.
- Vid den första inloggningen matchas e-postadressen från leverantören eller katalogen mot en medlem. Personer får inte själva kunna ändra den adressen där.
- Senare inloggningar utgår från det permanenta ID:t, så ett nytt namn eller en ny e-postadress ändrar ingenting.
- Sessionen avslutas 12 timmar efter inloggningen, och [låset för inloggningsuppgifter](/sv/docs/single-sign-on#the-credential-lock) gäller.

## Identiteter tillhör en enda server

En självhostad server ger sig själv ett ID vid sin första inloggning med SAML eller LDAP, och varje identitet som länkas där bär det. En identitet från Rediaccs moln loggar aldrig in någon på en självhostad server, och inte heller tvärtom, inte ens när båda använder samma identitetsleverantör. Den som använder båda har två separata konton.
