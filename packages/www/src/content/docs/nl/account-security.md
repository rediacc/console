---
title: Accountbeveiliging en API
description: Inlogmethoden, API-tokens, sessies, het rechtenmodel en CLI-authenticatie.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: nl
sourceHash: "a28aac8898e51ee2"
---

# Accountbeveiliging en API

Rediacc authenticeert mensen in het portaal, scripts en agents via API-tokens, en de CLI via een procedure met een apparaatcode. Drie rechtenlagen bepalen wat elk van hen mag.

## Inlogmethoden

![Verloop van het inloggen](/img/account-auth-flow.svg)

- **Wachtwoord.** E-mailadres en wachtwoord.
- **Inloglink.** Een link per e-mail om zonder wachtwoord in te loggen, 15 minuten geldig.
- **Tweefactorauthenticatie.** Een authenticator-app (TOTP) met back-upcodes. Met 2FA aan is voor het inloggen het wachtwoord of de inloglink nodig, plus een code van 6 cijfers.
- **Gekoppelde accounts.** Met een Google-, GitHub-, Microsoft- of GitLab-account dat in **Instellingen** is gekoppeld, logt u in zonder wachtwoord. Een sessie die zo is gestart, moet een lokale factor aantonen, zoals een authenticatorcode, voordat deze inloggegevens wijzigt. Zie [Single sign-on en gekoppelde accounts](/nl/docs/single-sign-on).

Beheer het profiel, het wachtwoord en 2FA in [Activiteit, sessies en instellingen](/nl/docs/account-security-activity).

Nadat de instelling van tweefactorauthenticatie de back-upcodes toont, legt de knop **Ik heb mijn codes bewaard** vast dat ze zijn opgeslagen. De knop **Back-upcodes bevestigen** in de accountinstellingen doet later hetzelfde. Als u de codes opnieuw genereert, vervalt de bevestiging, en de regel “Back-upcodes zijn bewaard” in de beveiligingschecklist verandert mee. Eigenaren en beheerders van een organisatie zien de status van tweefactorauthenticatie van leden in [Organisatiebeveiliging](/nl/docs/organization-security).

## API-tokens

API-tokens authenticeren bewerkingen tussen machines, zoals licentieactivering en statuscontroles.

![Levenscyclus van een API-token](/img/account-api-token-lifecycle.svg)

1. Open **Tokens** in het portaal en selecteer **+ Token aanmaken**.
2. Kies de rechten en eventueel een team.
3. Kopieer het token. De waarde wordt één keer getoond.

Een token is gebonden aan het IP-adres van het eerste verzoek, kan worden beperkt tot één team en wordt ingetrokken wanneer de maker de organisatie verlaat.

### Wanneer het IP-adres verandert

Een token wordt geweigerd vanaf elk ander adres dan het eigen adres, bijvoorbeeld nadat een internetprovider een nieuw adres heeft toegewezen.

- **Interactieve terminal met 2FA aan.** De CLI vraagt om de code van 6 cijfers, verplaatst het token naar het nieuwe adres en herhaalt de opdracht. Back-upcodes worden niet geaccepteerd voor een verplaatsing.
- **Scripts en CI.** De opdracht mislukt en noemt twee oplossingen: voer een willekeurige `rdc`-opdracht één keer uit in een interactieve terminal, zoals `rdc auth status`, en voer de code in, of voer `rdc auth login` uit.
- **2FA uit.** Het token kan niet worden verplaatst. `rdc auth login` geeft een nieuw token uit.
- **Verkeerde codes.** 5 verkeerde codes binnen 15 minuten vergrendelen de verplaatsing, eerst 5 minuten en daarna telkens twee keer zo lang, tot maximaal 1 uur. Na 4 vergrendelingen kan het token niet meer worden verplaatst tot de volgende `rdc auth login`.

Elke verplaatsing verschijnt in het activiteitenlogboek van het portaal met het oude en het nieuwe adres.

## Inloggen met de CLI

```bash
rdc auth login
```

De opdracht toont een code en een adres zoals `/account/authorize`. Als u de code in een browser goedkeurt, is het inloggen voltooid. Dit werkt ook op machines zonder scherm. Geef voor automatisering een token door met `rdc auth login --token -` of stel `REDIACC_TOKEN` in.

[Configuratieopslag](/nl/docs/config-storage) gebruikt een aparte goedkeuring die aan het ingelogde account is gebonden en na 10 minuten verloopt. Het [beveiligingsmodel](/nl/docs/security-model) legt uit wie wat kan zien.

## Sessies

| Sessie | Levensduur | Vernieuwing |
|---|---|---|
| Toegang | 15 minuten | Automatisch via de verversingssessie |
| Verversing | 7 dagen | Bij elk gebruik vervangen |
| Verhoogd | 10 minuten | Vereist opnieuw authenticeren |

Verhoogde sessies beschermen gevoelige acties: wijzigingen van wachtwoord en e-mailadres, het instellen van 2FA, overdracht van eigenaarschap en destructieve beheeracties.

## Rechtenlagen

![Controle van de rechten per laag](/img/account-permission-flow.svg)

1. **Systeemrol.** Toegang tot het systeembeheer.
2. **Organisatierol.** Eigenaar, beheerder of lid.
3. **Teamrol.** Teambeheerder of lid. Eigenaren en beheerders van de organisatie hoeven de teamcontroles niet te doorlopen.

Een verzoek voor een teamresource moet elke laag passeren die van toepassing is.

## AI-agents

`rdc` bepaalt bij elke aanroep of die van een mens of van een agent komt, op basis van signalen uit de omgeving en de proceshiërarchie. Agents krijgen een beperktere set rechten, en elke beslissing wordt geschreven naar het lokale auditlogboek van de CLI, een bestand op de machine waarop `rdc` draait. Controleer het logboek met `rdc config audit verify`. De volledige matrix staat in [Veiligheid en vangrails voor AI-agents](/nl/docs/ai-agents-safety).

## Gerelateerd

- [Accountbeheer](/nl/docs/account-management)
- [Activiteit, sessies en instellingen](/nl/docs/account-security-activity)
- [Single sign-on en gekoppelde accounts](/nl/docs/single-sign-on)
- [Beveiligingsmodel](/nl/docs/security-model)
- [Releasekanalen](/nl/docs/release-channels)
