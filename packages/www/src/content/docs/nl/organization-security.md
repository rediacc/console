---
title: Organisatiebeveiliging
description: Zie welke leden tweefactorauthenticatie hebben, verplicht die voor de hele organisatie en herstel de toegang van een geschorst lid.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: nl
sourceHash: "72a446ccf3fef951"
---

# Organisatiebeveiliging

De pagina Organisatiebeveiliging van het portaal stelt beschermingen in die voor elk lid van een organisatie gelden. Deze pagina behandelt de tweefactorstatus van leden, de verplichting van tweefactorauthenticatie voor de hele organisatie, de limieten voor portaalsessies, tokens, agentmachtigingen en tijdvensters zonder toezicht, de uitnodigingsdomeinen, de verplichte beveiligingsmails, de drie beveiligingsniveaus, de checklist, vastgehouden wijzigingen en de compliance-export.

## Tweefactorstatus van leden
<!-- proof: member-two-factor -->

Eigenaren en beheerders zien op de pagina Leden een kolom 2FA. Elk lid toont TOTP, passkey of Geen, en het filter Zonder 2FA toont alleen de leden die geen van beide hebben. Een lid dat geen eigenaar of beheerder is, ziet de kolom niet, en het verzoek om de leden bevat het veld niet.

Een passkey die aan een willekeurige configuratie-identiteit van het lid is gekoppeld, telt als tweefactor, net als een authenticator-app.

## Back-upcodes
<!-- proof: member-two-factor -->

Nadat bij het instellen van tweefactorauthenticatie de back-upcodes zijn getoond, legt de knop **Ik heb mijn codes bewaard** vast dat het lid ze heeft opgeslagen. De bevestiging wordt gewist wanneer de codes opnieuw worden gemaakt. De beveiligingschecklist heeft een regel “Back-upcodes zijn bewaard” die de bevestiging volgt. Zie [Accountbeveiliging en API](/nl/docs/account-security).

## Tweefactorauthenticatie verplichten
<!-- proof: require-route -->

Een eigenaar of beheerder zet op de pagina Organisatiebeveiliging Tweefactorauthenticatie verplichten aan, of bevestigt dit met een passkey op een kaart in de [chat met de assistent](/nl/docs/ai-console#portal-settings-in-the-chat). Voor de wijziging zijn drie dingen nodig:

- Degene die de wijziging doet, heeft zelf tweefactorauthenticatie ingeschakeld. Anders wordt het verzoek geweigerd.
- Een verhoogde sessie.
- Een respijtperiode van 1 tot 30 dagen, standaard 14. Een latere wijziging van de respijtperiode verschuift een lopende deadline niet.

Bij het inschakelen wordt de deadline gelijk aan het moment van inschakelen plus de respijtperiode, en de pagina toont die datum voordat de wijziging wordt bevestigd. Een organisatie die de instelling nooit heeft gewijzigd, heeft de verplichting uit staan.

Elke wijziging schrijft een gebeurtenis `org.security.setting_changed` met de oude en de nieuwe waarde. De verplichting aanzetten of de respijtperiode verkorten geldt meteen; die uitzetten of de respijtperiode verlengen versoepelt de organisatie, dus de wijziging wordt vastgehouden voor goedkeuring (zie [Vastgehouden wijzigingen](#held-changes)).

## Respijtperiode en schorsing
<!-- proof: grace-state -->

Zolang de verplichting geldt, bevindt elk lid zich in een van drie toestanden:

| Toestand | Betekenis |
|---|---|
| Conform | Heeft TOTP of een passkey, of is eigenaar. |
| Respijt | Heeft geen van beide, en de deadline is niet verstreken. |
| Geschorst | Heeft geen van beide, en de deadline is verstreken. |

Een lid dat toetreedt nadat de verplichting is ingeschakeld, krijgt de volledige respijtperiode vanaf de dag van toetreden. Eigenaren worden nooit geschorst.

De schorsing geldt alleen voor die ene organisatie. Lidmaatschap, teams en gegevens blijven behouden, en dezelfde persoon houdt volledige toegang in organisaties die geen tweefactorauthenticatie vereisen. Een geschorst lid wordt bij elk verzoek voor de organisatie geweigerd met `ORG_TWO_FACTOR_REQUIRED`: portaalpagina's, configuraties, API-tokens en agentmachtigingen. Inloggen, accountinstellingen, het instellen van tweefactorauthenticatie, de lijst met organisaties, van organisatie wisselen en de organisatie verlaten blijven beschikbaar.

In het portaal ziet een geschorst lid een instelscherm met een link naar de accountinstellingen. In de CLI stopt de opdracht met een regel die de organisatie en de URL voor het instellen noemt.

## Herinneringsmails
<!-- proof: reminder-stage -->

Leden zonder tweefactorauthenticatie ontvangen een mail wanneer de verplichting wordt ingeschakeld en opnieuw 7, 3 en 1 dagen vóór de deadline. Bij een respijtperiode van 7 dagen of minder vervallen de mail bij het inschakelen en de herinneringen die daarvóór zouden vallen: de eerste mail is die voor het venster waarin het inschakelen valt, de herinnering van 7 dagen bij een respijtperiode van 4 tot 7 dagen, de herinnering van 3 dagen bij 2 tot 3 dagen en de herinnering van 1 dag bij 1 dag. Na de deadline volgt één bericht over de schorsing. Eigenaren en beheerders ontvangen op de deadline één samenvatting met de namen van de geschorste leden. Elke mail wordt één keer verzonden.

## Toegang herstellen
<!-- proof: enforce-suspension -->

Een geschorst lid schakelt TOTP in of voegt in de accountinstellingen een passkey toe. De toegang keert terug bij het volgende verzoek, zonder opnieuw in te loggen. Tokens en agentmachtigingen van dat lid werken op hetzelfde moment weer.

Een eigenaar van een organisatie die tweefactorauthenticatie vereist, kan die van zichzelf niet uitschakelen. Zet eerst de verplichting uit.

Het uitzetten van de verplichting wist de deadline.

## Limieten voor sessies
<!-- proof: session-policy, session-expiry -->

De kaart Limieten voor portaalsessies begrenst hoe lang een portaalsessie bestaat:

- **Time-out bij inactiviteit.** 15 tot 10.080 minuten zonder toetsaanslag of muisbeweging. Het op de achtergrond verversen van een open tabblad telt niet als activiteit.
- **Levensduur van een sessie.** 1 tot 8.760 uur na het inloggen, actief of niet.

Beide limieten staan standaard uit, en een leeg veld schakelt de bijbehorende limiet uit. Een lid van meerdere organisaties is gebonden aan de strengste limiet van allemaal.

Het portaal vernieuwt zijn sessie met tussenpozen van hoogstens 15 minuten, en bij elke vernieuwing worden beide limieten gecontroleerd. Een sessie die een limiet overschrijdt, eindigt, de inlogpagina noemt de reden (inactiviteit of levensduur) en er wordt een gebeurtenis `auth.session.expired` geschreven. Logins via de CLI zijn API-tokens, dus daarvoor geldt in plaats daarvan de tokenlimiet hieronder.

## Limieten voor tokens, machtigingen en gebruik zonder toezicht
<!-- proof: token-floor, token-shorten, grant-shorten, unattended-floor -->

De kaart Limieten voor tokens, machtigingen en gebruik zonder toezicht stelt in hoe lang elk soort toegang in de organisatie hoogstens geldig mag zijn:

| Limiet | Bereik | Standaard |
|---|---|---|
| Maximum voor API-tokens | 1 tot 365 dagen | 365 dagen |
| Elk API-token moet verlopen | aan of uit | uit |
| Maximum voor agentmachtigingen | 1 tot 30 dagen | 30 dagen |
| Maximum voor tijdvenster zonder toezicht | 0 tot 24 uur, 0 is uit | 24 uur |

Een verzoek boven een limiet wordt geweigerd met `ORG_TTL_FLOOR`, dat het maximum noemt: een API-token dat te lang geldig is, een token zonder vervaldatum terwijl die verplicht is, een agentmachtiging die te lang geldig is of een tijdvenster zonder toezicht dat langer is dan het maximum. Een nieuwe agentmachtiging is 7 dagen geldig, of het maximum als dat korter is. Een maximum van 0 uur weigert elk tijdvenster zonder toezicht. Een token van een CLI-login eindigt uiterlijk bij het maximum voor API-tokens.

Een limiet verlagen verkort ook wat al is uitgegeven. Elk langer geldig API-token en elke langere agentmachtiging eindigt bij het nieuwe maximum, gerekend vanaf nu, en een open tijdvenster zonder toezicht eindigt bij zijn begin plus het nieuwe maximum. Het verplichten van een vervaldatum geeft elk token zonder vervaldatum een einde bij het maximum, gerekend vanaf nu. Niets wordt ooit verlengd.

## Uitnodigingsdomeinen
<!-- proof: invite-domains -->

De kaart Uitnodigingsdomeinen beperkt wie kan toetreden. Als er een lijst is ingesteld, wordt een uitnodiging aan een adres daarbuiten geweigerd, en ook het accepteren van een uitnodiging met zo'n adres, beide met `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` laat alleen adressen op example.com toe.
- `*.example.com` laat subdomeinen toe zoals `eu.example.com`, maar niet example.com zelf en ook geen domein dat erop lijkt, zoals `example.com.evil.io`.
- De vergelijking negeert hoofdletters.

Een lege lijst laat elk domein toe, en dat is de standaard. Bestaande leden buiten de lijst blijven lid, en uitnodigingen voor partners worden niet gecontroleerd.

## Verplichte beveiligingsmails
<!-- proof: mandatory-mails -->

Vijf beveiligingsmails zijn voor elke gebruiker optioneel: inloggen op een nieuw apparaat, apparaatcode goedgekeurd, API-token aangemaakt, blokkering na mislukte logins en sessie ingetrokken. Een organisatie kan elk ervan verplicht maken. Een lid dat zich had afgemeld, ontvangt een verplichte mail toch, en de pagina Meldingen toont de schakelaar vergrendeld met de naam van de organisatie die de mail vereist. Een gebruiker die niet in zo'n organisatie zit, houdt de eigen keuze.

## Beveiligingsniveaus
<!-- proof: levels-registry -->

De kaart Beveiligingsniveau biedt drie voorinstellingen. Standaard is wat een organisatie heeft voordat ze iets wijzigt, behalve de respijtperiode voor tweefactor, die begint bij 14 dagen. Versterkt en Streng leggen elk een strengere ondergrens vast voor de instellingen hieronder. De waarden staan zoals de compliance-export ze schrijft: `off` is geen limiet, `none` is een lege lijst en `≤ 60` is een maximum in minuten.

| Instelling | Exportsleutel | Standaard | Versterkt | Streng |
|---|---|---|---|---|
| Tweefactor verplichten | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Respijtperiode tweefactor (dagen) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Time-out sessie bij inactiviteit (minuten) | `session.idleMinutes` | `off` | `720` | `60` |
| Levensduur van een sessie (uren) | `session.absoluteHours` | `off` | `168` | `24` |
| Maximum voor API-tokens (dagen) | `token.apiMaxDays` | `365` | `90` | `30` |
| API-tokens moeten verlopen | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Maximum voor agentmachtigingen (dagen) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Maximum voor tijdvenster zonder toezicht (uren) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Verplichte beveiligingsmails | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Maximum voor opslagvergrendeling bij inactiviteit (minuten) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Maximum voor goedkeuringsvenster (minuten) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Gevaarlijk toestaan | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Opnieuw uitnodigen na sleutelwijziging | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Minimum voor extra verificatie | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Uitgeschakelde AI-modi | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| SSH-passen vooraf uitgegeven (dagen) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Overname van een repository door een andere organisatie | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

De instelling voor overname van een repository bepaalt hoe een andere betalende organisatie een repository kan overnemen die aan deze organisatie is gekoppeld: met een bewijs van de repositorysleutel en daarna 7 of 30 dagen om bezwaar te maken, of alleen met goedkeuring van een eigenaar of support. Overnemen met een bewijs is nog niet beschikbaar, dus op dit moment is voor een overdracht op elk niveau die goedkeuring nodig.

De niveaus Versterkt en Streng maken ook enkele beveiligingsmails verplicht. De instellingen van de configuratieopslag gelden alleen voor een organisatie die er een heeft. Een voorinstelling raakt nooit de beschermingen van de checklist, zoals de passkey-eis of het beveiligingscontact.

## Aangepast en voldoet aan
<!-- proof: posture -->

De kaart toont het huidige label en waaraan de organisatie voldoet. Voldoet aan is het hoogste niveau waarvan de huidige waarden elke ondergrens halen. Het label is het toegepaste niveau zolang elke ondergrens daarvan wordt gehaald. Een instelling die wordt gewijzigd naar een soepelere waarde dan de ondergrens van het toegepaste niveau, verandert het label in Aangepast, en een instelling strenger maken dan een niveau behoudt het label. Bij Aangepast kan elke instelling afzonderlijk worden gewijzigd.

Een organisatie die nooit een niveau heeft toegepast, krijgt één keer het niveau waaraan ze voldoet; niets van wat ze heeft ingesteld, verandert.

## Voorbeeld en toepassen
<!-- proof: plan-level, level-apply -->

Als u een niveau kiest, ziet u een voorbeeld voordat er iets verandert: elke instelling die verandert, met de oude en de nieuwe waarde, en de gevolgen:

- leden zonder tweefactorauthenticatie en de respijtperiode die zij krijgen;
- sessies die bij hun volgende vernieuwing eindigen, en hun leden;
- API-tokens en agentmachtigingen die worden ingekort, en tijdvensters zonder toezicht die eindigen;
- leden voor wie afgemelde mails verplicht worden;
- keuzes van leden voor vergrendeling bij inactiviteit die worden begrensd.

Bevestigen past precies het getoonde plan toe en vereist een verhoogde sessie. Als een waarde sinds het voorbeeld is gewijzigd, wordt het toepassen geweigerd met `LEVEL_PREVIEW_STALE` en is een nieuw voorbeeld nodig. Elke instelling die het plan strenger maakt, geldt meteen; de instellingen die het versoepelt, wachten samen als één vastgehouden wijziging. Het minimum voor extra verificatie en de lijst met AI-modi horen bij het verzegelde configuratiebeleid, dat de server niet kan schrijven. Het toepassen laat ze daarom openstaan totdat ze vanuit een ontgrendelde configuratieopslag zijn opgeslagen. Het niveau wordt pas vastgelegd als alles is toegepast: zolang een stap openstaat of een wijziging wordt vastgehouden, volgt het label het eerder vastgelegde niveau (zie [Aangepast en voldoet aan](#custom-and-meets)), en het niveau opnieuw toepassen nadat dat deel is doorgevoerd, legt het vast.

## Beveiligingschecklist
<!-- proof: checklist -->

De kaart Beveiligingschecklist toont de beschermingen die een voorinstelling nooit instelt, elk met een status en, zolang die openstaat, een link om dit op te lossen:

- een passkey vereist om de configuratieopslag te ontgrendelen;
- een aparte goedkeuringssleutel;
- scheiding van teams en de handhaving daarvan op de machine;
- een beveiligingscontact;
- herstel voor de eigenaar: een tweede eigenaar of beheerder, of een sleutelslot van de herstelset dat de eigenaar beheert;
- back-upcodes bewaard door de eigenaar en elke beheerder die een authenticator-app gebruikt;
- tweefactorauthenticatie voor elke eigenaar en beheerder;
- uitnodigingsdomeinen ingesteld.

Een regel is klaar, te doen, nog niet beschikbaar (een bescherming die Rediacc tot nu toe niet aanbiedt, zoals een IP-toelatingslijst of een auditexport) of niet van toepassing (een regel over de configuratieopslag in een organisatie zonder configuratieopslag, of teamisolatie in een organisatie die daar nooit op is overgestapt, omdat de overstap in deze versie niet beschikbaar is). [Single sign-on](/nl/docs/single-sign-on), SCIM en geverifieerde domeinen zijn optioneel: elk is klaar zodra het in gebruik is, daarvoor niet van toepassing, en verandert de score niet. De score is het gewicht van wat is behaald ten opzichte van het toepasselijke gewicht, op een schaal van 100, over de regels en elke niveau-instelling; een niveau-instelling telt als behaald op de ondergrens van Versterkt of strenger.

## Vastgehouden wijzigingen
<!-- proof: governance -->

Een wijziging die een niveau-instelling versoepelt, gaat niet meteen in, op welke pagina ze ook wordt gedaan: de organisatie-instellingen, de instellingen voor sessies, goedkeuringen en SSH-passen van de configuratieopslag, Gevaarlijk toestaan, de schakelaar voor opnieuw uitnodigen, het beleidsrecord of het toepassen van een niveau. Twee soorten instellingen zonder niveau worden op dezelfde manier vastgehouden: de schakelaar tegen verwijderen door verbonden AI's en de limieten voor wie de apps kan bereiken. Het antwoord is HTTP 202 met ongewijzigde waarden, en de kaart Openstaande beveiligingswijzigingen toont de wijziging.

- Een tweede eigenaar of beheerder, niet degene die de wijziging heeft voorgesteld, keurt de wijziging goed met tweefactorauthenticatie en een verhoogde sessie, en ze gaat meteen in.
- Een organisatie zonder tweede eigenaar of beheerder voert de wijziging na 24 uur door, tenzij een eigenaar of beheerder die eerder annuleert.
- Een vastgehouden wijziging verloopt na 7 dagen en voert niets door.

Een verstrenging gaat meteen in. De passkey-eis, de aparte goedkeuringssleutel en de uitnodigingsdomeinen gaan in beide richtingen meteen in. Elke wijziging voorstellen vereist de eigen tweefactorauthenticatie van degene die voorstelt.

## Waarschuwingen bij afwijking
<!-- proof: drift -->

Wanneer een versoepeling wordt doorgevoerd of het label naar Aangepast gaat, legt een gebeurtenis `org.security.posture_drift` het oude en nieuwe label, de instellingen, de uitvoerder en de goedkeurder vast. Elke eigenaar krijgt een melding, en elke eigenaar en het beveiligingscontact krijgen een mail. De waarschuwing is verplicht: geen meldingsvoorkeur kan die uitschakelen.

## Compliance-export
<!-- proof: export -->

De kaart Compliance-export downloadt voor eigenaren en beheerders een JSON- of CSV-bestand: één regel per instelling met de huidige waarde, de waarde op elk niveau, het label en waaraan wordt voldaan, de SOC 2- en ISO 27001-beheersmaatregelen en de laatste wijziging met uitvoerder en goedkeurder, daarna de regels van de checklist en de score. Elke download schrijft een gebeurtenis `org.security.exported`. De pagina's [SOC 2](/nl/docs/legal-soc2) en [ISO 27001](/nl/docs/legal-iso27001) koppelen elke exportsleutel aan de beheersmaatregelen.
