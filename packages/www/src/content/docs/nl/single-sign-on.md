---
title: Single sign-on en gekoppelde accounts
description: Log in met Google, GitHub, Microsoft of GitLab, koppel die accounts aan één Rediacc-account en lees hoe sessies aan één organisatie gebonden blijven.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: nl
sourceHash: "8e3fac202dd4dc98"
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
- Als u in het werkruimtemenu van het portaal een andere organisatie kiest, opent dat een nieuwe sessie die aan de gekozen organisatie is gebonden en eindigt de oude. Een sessie via een social account kan niet wisselen, en een organisatie die een eigen manier van inloggen eist, antwoordt met 403 `SSO_REQUIRED` met haar inlog-URL.
- Een sessie die de server heeft ingetrokken, geeft 401 `SESSION_REBIND`. Sessies die zijn gemaakt voordat deze binding bestond, moeten één keer opnieuw inloggen.

De CLI zet deze antwoorden om in begrijpelijke meldingen. Log na zo'n melding opnieuw in met `rdc auth login`, of gebruik de inlog-URL in de melding, en herhaal de opdracht.
