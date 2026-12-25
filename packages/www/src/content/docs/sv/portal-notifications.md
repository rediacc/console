---
title: Aviseringar i portalen och via e-post
description: Sidan Aviseringar för varningar om licenser, säkerhetskopior och konto, och sidan Aviseringsinställningar som styr vilka mejl portalen skickar.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: sv
sourceHash: "bb35d442e0f794b3"
---

# Aviseringar i portalen och via e-post

Portalen rapporterar händelser på två ställen. Aviseringar är listan i portalen med varningar om licenser, säkerhetskopior och konto. Sidan Aviseringsinställningar avgör vilka av händelserna som också kommer via e-post.

## Aviseringar

Sidan Aviseringar på **/account/notices** är till för att se vad som behöver åtgärdas utan att vänta på ett mejl: en licens som närmar sig sista dagen för förnyelse, en säkerhetskopiering som misslyckades, ett certifikat som snart går ut. Aviseringar sparas i 180 dagar. Klockan i portalens sidhuvud visar antalet olästa och öppnar de senaste, och Visa alla leder till hela sidan.

De viktigaste åtgärderna:

- **Markera läst** tar bort markeringen som oläst från en avisering. **Markera alla som lästa** i klockan tar bort den från alla.
- **Avfärda** tar bort en avisering från listan.
- **Visa detaljer** fäller ut en avisering som samlar flera repositoryn eller licenser. Repositorynamnen visas när konfigurationslagringen är upplåst, och till dess visar varje objekt de första 8 tecknen i sitt GUID.
- **Öppna tidslinjen** visas på en avisering om en forensisk avvikelse och går till tidslinjen för det berörda repositoryt.
- **Nästa** går längre bakåt i historiken.

En avisering om licenser listar varje licens med datum för senaste förnyelse och slutgiltigt utgångsdatum. `rdc plan status` visar det exakta kommandot som förnyar var och en. En licens vars repository inte längre finns tar du bort med `rdc plan retire <guid>` eller med Avfärda på sidan Plan.

### Popupfönster

En ny avisering visas också som ett popupfönster längst ned till höger i portalen, i en flik i webbläsaren åt gången. Aviseringar som fanns före första besöket i en webbläsare visas inte som popupfönster.

- **Markera som läst** markerar aviseringen som läst och minskar antalet vid klockan.
- **Stäng** döljer popupfönstret och lämnar aviseringen oläst.
- Popupfönster med information och varning döljs efter 10 sekunder, med paus när muspekaren eller fokus är på dem. Kritiska popupfönster ligger kvar tills du gör något.
- Högst tre visas samtidigt, och ett `+N more` öppnar klockan.

Reglaget **Visa nya aviseringar som popupfönster** under **I portalen** på sidan Aviseringsinställningar stänger av popupfönstren. Klockan fungerar som förut.

## Aviseringsinställningar

Sidan Aviseringsinställningar på **/account/notifications** är till för att välja vilka mejl portalen skickar. Inställningarna är personliga för varje medlem, och varje reglage gäller direkt.

Sidan har tre grupper:

- **Säkerhet.** Ändringar av lösenord, e-postadress och tvåfaktorsautentisering skickas alltid och har märket Obligatorisk. Inloggningar från nya enheter, godkännanden av CLI-enheter, skapande av API-tokens, spärr efter misslyckade inloggningar och återkallade sessioner kan stängas av.
- **Organisation och produkt.** Accepterade inbjudningar, ändringar av roll och team, påminnelser om uppdatering och utgång för repositoryn, påminnelser om licensförnyelse, säkerhetskopiornas status, certifikat, testlicenser och delegeringscertifikat som går ut och varningar om forensiska avvikelser. En händelse skickas bara när medlemmens roll gör den relevant.
- **Nyhetsbrev.** Prenumerera eller Avprenumerera styr produktnyheter och nyhetsbrev, oberoende av kontomejlen ovan.
