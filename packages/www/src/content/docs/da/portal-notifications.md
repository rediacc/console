---
title: Meddelelser i portalen og notifikationer på e-mail
description: Siden Meddelelser med advarsler om licenser, sikkerhedskopier og kontoen, og siden Notifikationer, der bestemmer, hvilke e-mails portalen sender.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: da
sourceHash: "bb35d442e0f794b3"
---

# Meddelelser i portalen og notifikationer på e-mail

Portalen rapporterer hændelser to steder. Meddelelser er portalens egen liste over advarsler om licenser, sikkerhedskopier og kontoen. Siden Notifikationer bestemmer, hvilke af de hændelser der også kommer på e-mail.

## Meddelelser

Siden Meddelelser på **/account/notices** bruges til at finde ud af, hvad der kræver opmærksomhed, uden at vente på en e-mail: en licens tæt på sin frist for fornyelse, en sikkerhedskopiering, der mislykkedes, et certifikat, der snart udløber. Meddelelser gemmes i 180 dage. Klokken i portalens sidehoved viser antallet af ulæste og åbner de seneste få, og Vis alle fører til hele siden.

De vigtigste handlinger:

- **Markér læst** fjerner markeringen som ulæst fra én meddelelse. **Markér alle læst** i klokken fjerner den fra alle.
- **Afvis** fjerner en meddelelse fra listen.
- **Vis detaljer** folder en meddelelse ud, der samler flere repositories eller licenser. Navnene på repositories vises, når konfigurationslageret er låst op, og indtil da viser hvert element de første 8 tegn af sit GUID.
- **Åbn tidslinjen** vises på en meddelelse om en afvigelse i efterforskningsdata og går til tidslinjen for det berørte repository.
- **Næste** bladrer længere tilbage i historikken.

En licensmeddelelse viser hver licens med datoen for seneste fornyelse og for endeligt udløb. `rdc plan status` viser den præcise kommando, der fornyer hver af dem. En licens, hvis repository ikke længere findes, fjernes med `rdc plan retire <guid>` eller med Afvis på siden Plan.

### Popups

En ny meddelelse vises også som popup nederst til højre i portalen, i én fane i browseren ad gangen. Meddelelser, der fandtes før det første besøg i en browser, vises ikke som popup.

- **Markér som læst** fjerner markeringen på meddelelsen og tallet ved klokken.
- **Luk** skjuler popuppen og lader meddelelsen være ulæst.
- Popups med information og advarsler skjules efter 10 sekunder, men bliver stående, når musen holdes over dem, eller de har fokus. Kritiske popups bliver stående, indtil du gør noget ved dem.
- Højst tre vises på én gang, og et `+N mere` åbner klokken.

Kontakten **Vis nye meddelelser som popup** under **I portalen** på siden Notifikationer slår popups fra. Klokken ændres ikke.

## Notifikationer

Siden Notifikationer på **/account/notifications** bruges til at vælge, hvilke e-mails portalen sender. Indstillingerne gælder for det enkelte medlem, og hver kontakt virker med det samme.

Siden har tre grupper:

- **Sikkerhed.** Ændringer af adgangskode, e-mail og tofaktorgodkendelse sendes altid og har mærket Påkrævet. Login fra nye enheder, godkendelse af CLI-enheder, oprettelse af API-tokens, spærring efter mislykkede loginforsøg og tilbagekaldte sessioner kan slås fra.
- **Organisation og produkt.** Accepterede invitationer, ændringer af rolle og team, påmindelser om fornyelse og udløb af repositories, påmindelser om fornyelse af licenser, sikkerhedskopiernes tilstand, udløb af certifikater, testlicenser og delegeringscertifikater samt advarsler om afvigelser i efterforskningsdata. En hændelse sendes kun, når medlemmets rolle gør den relevant.
- **Nyhedsbrev.** Tilmeld eller Afmeld styrer e-mails med produktnyheder og nyhedsbrev, uafhængigt af kontoens e-mails ovenfor.
