---
title: Single sign-on en gekoppelde accounts
description: "Inloggen met Google, GitHub, Microsoft of GitLab, via de eigen OpenID Connect-provider van een organisatie, of via SAML of LDAP op een self-hosted server. Behandelt ook gekoppelde accounts en hoe sessies aan één organisatie gebonden blijven."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: nl
sourceHash: "df304669e9657c77"
---

# Single sign-on en gekoppelde accounts

Met social login bereikt iemand het portaal met een bestaand account van Google, GitHub, Microsoft of GitLab. Dit is beschikbaar in elk abonnement. Een provider verschijnt alleen op de inlogpagina als de server ervoor is geconfigureerd.

## Social login
<!-- proof: identity-route, github-min-age -->

1. Kies op de inlogpagina **Doorgaan met** en een provider.
2. De provider vraagt om toestemming en keert terug naar Rediacc.
3. Een korte bevestigingspagina op **/account/sso/continue** rondt het inloggen af.

Elke provider moet voor het e-mailadres instaan, en een provideraccount waarvoor dat niet kan, wordt geweigerd:

- **Google.** Het e-mailadres moet geverifieerd zijn.
- **GitHub.** Het account heeft een geverifieerd primair e-mailadres nodig en moet ten minste 7 dagen oud zijn.
- **Microsoft.** Persoonlijke en werkaccounts worden geaccepteerd. Een account wordt herkend aan zijn tenant- en object-id, dus dezelfde persoon in twee tenants telt als twee accounts.
- **GitLab.** Het e-mailadres moet op gitlab.com bevestigd zijn.

Een account wordt herkend aan het vaste id van de provider en nooit aan het e-mailadres, dus als u het e-mailadres bij de provider wijzigt, opent dat nog steeds hetzelfde Rediacc-account.

## Koppelen aan een bestaand account
<!-- proof: identity-route -->

Komt het e-mailadres van de provider overeen met een bestaand Rediacc-account, dan wordt er niets automatisch gekoppeld. De koppeling wordt pas voltooid na een van deze stappen:

- De browser heeft al een sessie van dat account.
- Er wordt een code van 6 cijfers ingevoerd die naar het e-mailadres van het account is gestuurd.

Hoort er nog geen account bij het e-mailadres, dan wordt er een aangemaakt waar registratie open is, met het e-mailadres als bewezen gemarkeerd. Vanuit een [gesloten land](/nl/docs/installation#closed-countries) wordt geen account aangemaakt. In een land waar een account alleen voor zakelijk gebruik is, maakt een social login geen account aan: voor de eerste registratie zijn een e-mailadres en een bevestiging van het zakelijke gebruik nodig. Op een instantie in bedrijfsmodus is registratie gesloten en blijft social login uit totdat de eigenaar die inschakelt.

**Instellingen** toont de gekoppelde accounts. Ontkoppelen beëindigt elke sessie die via die provider is gestart. De enige overgebleven manier om in te loggen kan niet worden ontkoppeld, dus stel eerst een wachtwoord of een andere provider in.

## De vergrendeling van inloggegevens
<!-- proof: local-factor-refusal, social-session-hours -->

Een sessie die met een social account is begonnen, is geen sessie met inloggegevens. Een verzoek om een wachtwoord te wijzigen, een passkey te registreren, tweefactorauthenticatie in te stellen of uit te schakelen, het e-mailadres te wijzigen, iets met herstelmateriaal te doen of een account te ontkoppelen, wordt geweigerd met 403 `LOCAL_FACTOR_REQUIRED` totdat de sessie een lokale factor bewijst. Een nieuwe code uit de authenticator of een passkeycontrole in dezelfde sessie heft de vergrendeling 10 minuten op. Een inloglink of een wachtwoord telt niet, en het bewijs van een andere sessie geeft geen toegang.

Sessies via een social account eindigen bovendien 12 uur na het inloggen, ongeacht de activiteit.

## Aan een organisatie gebonden sessies
<!-- proof: org-gate -->

Elke sessie hoort bij één organisatie, gekozen bij het inloggen. Hoort u bij meerdere organisaties en is er geen opgegeven, dan wordt de sessie gebonden aan de laatst gebruikte.

- Een verzoek dat een andere organisatie noemt, geeft 403 `ORG_SESSION_MISMATCH`, en het portaal vergrendelt elke ontgrendelde configuratieopslag.
- Als u in het werkruimtemenu van het portaal een andere organisatie kiest, opent dat een nieuwe sessie die aan de gekozen organisatie is gebonden en eindigt de oude. Een sessie die met een social account is begonnen, wisselt op dezelfde manier. Een sessie via de single sign-on van een organisatie kan niet wisselen, en een organisatie die een eigen manier van inloggen eist, antwoordt met 403 `SSO_REQUIRED` met haar inlog-URL.
- Een sessie die de server heeft ingetrokken, geeft 401 `SESSION_REBIND`. Sessies die zijn gemaakt voordat deze binding bestond, moeten één keer opnieuw inloggen.

De CLI zet deze antwoorden om in begrijpelijke meldingen. Log na zo'n melding opnieuw in met `rdc auth login`, of gebruik de inlog-URL in de melding, en herhaal de opdracht.

## Single sign-on van een organisatie

In de Rediacc-cloud kan een organisatie haar mensen laten inloggen via haar eigen OpenID Connect-provider. Single sign-on hoort bij de abonnementen vanaf Professional.

1. Een eigenaar of beheerder opent **Single sign-on** in het portaal en voert de uitgever, de client-ID en het clientgeheim van de provider in.
2. De naam in de inlog-URL op dezelfde pagina bepaalt het adres waar mensen inloggen, `/account/login/<name>`.

Op de pagina worden ook de domeinen van de organisatie geverifieerd met een TXT-record. SCIM, in de abonnementen vanaf Business, laat de identiteitsprovider leden toevoegen en verwijderen. De tokens ervoor worden via de API aangemaakt, omdat het portaal daar nog geen pagina voor heeft.

## SAML en LDAP op een self-hosted server

Een [self-hosted server](/nl/docs/on-premise) kan mensen laten inloggen via de eigen SAML-provider of LDAP-directory van het bedrijf. De Rediacc-cloud biedt geen van beide, en een self-hosted server biedt geen social login. Single sign-on hoort bij de abonnementen vanaf Professional.

De server leest de instellingen voor beide uit zijn omgevingsvariabelen. Is maar een deel van de vereiste variabelen ingesteld, dan start de server niet, en het logboek noemt wat ontbreekt. Het compose-bestand van `rdc server install` geeft deze variabelen niet door, dus elke gebruikte variabele wordt toegevoegd aan de lijst `environment` van de service `web`.

**SAML** vereist `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` en `PUBLIC_SITE_URL`. De inlogpagina toont dan een knop die naar de provider leidt. Bij de provider worden deze waarden ingesteld:

| Instelling bij de provider | Waarde |
|---|---|
| Entiteits-ID (audience) | `https://<server>/account/api/v1/auth/saml` |
| Adres voor het antwoord (ACS-URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Handtekening | De assertion is ondertekend, niet alleen het antwoord |
| Name ID | Persistent. Een e-mailadres of een tijdelijke (transient) ID wordt geweigerd. |
| Attribuut | Het e-mailadres, als `email` of `mail` |

**LDAP** vereist `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` en `LDAP_BASE_DN`. De verbinding is altijd versleuteld: `ldaps://`, of `ldap://` met `LDAP_START_TLS=true`. `LDAP_CA_CERT` wijst een private certificaatautoriteit aan, en `LDAP_USER_FILTER` vervangt het zoekfilter. Dat moet `{username}` bevatten, anders start de server niet. Inloggen gaat met een verzoek, `POST /account/api/v1/auth/ldap/login` met `username` en `password`. De inlogpagina heeft er geen formulier voor.

Voor beide gelden dezelfde regels:

- Alleen leden van de organisatie van de server kunnen inloggen, dus een nieuwe persoon wordt eerst uitgenodigd.
- Bij de eerste login wordt het e-mailadres van de provider of directory aan een lid gekoppeld. Mensen mogen dat adres daar niet zelf kunnen wijzigen.
- Latere logins gaan op basis van de vaste ID, dus een nieuwe naam of een nieuw e-mailadres verandert niets.
- De sessie eindigt 12 uur na het inloggen, en [de vergrendeling van inloggegevens](/nl/docs/single-sign-on#the-credential-lock) is van toepassing.

## Identiteiten horen bij één server

Een self-hosted server geeft zichzelf een ID bij de eerste login via SAML of LDAP, en elke identiteit die daar wordt gekoppeld, draagt die ID. Een identiteit uit de Rediacc-cloud logt nooit iemand in op een self-hosted server, en andersom ook niet, zelfs als beide dezelfde identiteitsprovider gebruiken. Wie beide gebruikt, heeft twee aparte accounts.
