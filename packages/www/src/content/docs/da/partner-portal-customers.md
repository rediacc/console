---
title: Partnerens kunder, salg og tilbud
description: Sådan administrerer partnere kunder og testlicenser, registrerer salg og bygger tilbud til kunder.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: da
sourceHash: "8923f161751aa8d1"
---

# Partnerens kunder, salg og tilbud

Siderne under **/account/partner** dækker en partners kommercielle arbejde: kunder, testlicenser, registrerede salg og tilbud.

## Kunder

Siden på **/account/partner/customers** viser de organisationer, partneren administrerer, og der kan søges på virksomhed eller kontaktperson. En indtastet adresse opretter ingen konto og sender ingen e-mail. Kunden forbindes ved at acceptere et link:

1. Vælg **Tilføj kunde**, og indtast virksomheden, navnet på en kontaktperson og eventuelt en e-mailadresse til kontaktpersonen. E-mailadressen er kun en note.
2. Kopiér det link, portalen viser, og send det til kunden. Det virker én gang, indtil den viste dato.
3. Kunden åbner linket, logger ind med sin egen konto og accepterer. Kun ejeren af kundens organisation kan acceptere.

Kunden vises derefter som accepteret i stedet for afventende. Mens en kunde afventer, kan **Opret et nyt link** gøre de ældre links ugyldige, og kontaktpersonens e-mailadresse kan noteres eller rettes. En kunde hører kun til én partner.

### Fortryd en forkert accept

Hvis den forkerte konto har accepteret, åbner en partneradministrator kundesiden og vælger **Forkert konto?**. Kunden afventer igen, gamle links holder op med at virke, og der kan sendes et nyt link. Portalen afviser dette, så længe kunden har en aktiv testlicens (tilbagekald den først), et udstedt tilbud (arkivér det først) eller en løbende betalt licens (kontakt supporten). Supporten håndterer også en kunde, der blev forbundet, før kundelinks fandtes.

## Testlicenser

Kundesiden på **/account/partner/customers/:id** viser kontaktoplysninger og testlicenser. Handlingerne nedenfor kræver, at kunden har accepteret.

- **Send loginlink** sender kunden et loginlink på e-mail.
- **Udsted testlicens** er til en kunde, der seriøst overvejer Enterprise. Den gælder i et valgt antal dage, op til et maksimum. Der er én testlicens pr. kunde; en, der er udstedt ved en fejl, kan tilbagekaldes inden for 24 timer og udstedes igen. Partneren har en grænse for, hvor mange der kan køre samtidig.
- Hver licens kan downloades, sendes på e-mail igen eller tilbagekaldes. Tilbagekaldelse afslutter kundens adgang.

Kunder ser deres testlicens på fanen Testlicenser, der er beskrevet i [Abonnement og licenser](/da/docs/subscription-licensing).

## Salg

Registrering af et salg beskytter partnerens avance på en salgsmulighed i 90 dage, når salget er godkendt. Kun én godkendt registrering kan gælde for en kunde i den periode, og kunden identificeres ved virksomhedens domæne. Der kan stadig indsendes en registrering nummer to. Portalen oplyser så, at der findes en godkendt, og den anden kan ikke godkendes, så længe den første gælder.

1. Åbn **/account/partner/deals/new**.
2. Vælg en eksisterende kunde, eller indtast en ny (virksomhed og domæne).
3. Indtast værdi og valuta, en forventet afslutningsdato, der ligger langt nok ude i fremtiden, og en beskrivelse. Fornyelser kan ikke registreres som nye salg.
4. Indsend til godkendelse.

Listen på **/account/partner/deals** viser nummer, kunde, værdi, status og beskyttelsesperiode og kan filtreres efter status. Siden for et salg på **/account/partner/deals/:id** viser beskrivelsen, tidslinjen for status, beskyttelsesperioden og de tilknyttede tilbud. Mens salget er godkendt og inden for sin periode, gælder rabatten for registrerede salg på de tilknyttede tilbud. **Markér vundet** og **Markér tabt** virker kun, mens perioden er åben.

## Tilbud

Siden på **/account/partner/offers** viser forslag til kunder med tilbudsnummer, status og seneste opdatering. **Nyt tilbud** beder om et navn og en kunde. En række kan åbnes, duplikeres, arkiveres, når tilbuddet er udstedt, eller slettes, mens det er en kladde.

Tilbudsbyggeren på **/account/partner/offers/:id** har afsnittene **Opsætning**, **Kapacitet** og **Fravalg af funktioner**, ét for hver ydelse (uddannelse, support, migrering, gendannelse og sikkerhed), **Inkluderede ydelser** og **Rabat**, og `/account/partner/offers/:id/:section` åbner et af dem. Ændringer gemmes automatisk, og et registreret salg tilknyttes i afsnittet **Rabat**. **Udsted tilbud** fastfryser en kopi, tildeler et tilbudsnummer og gør tilbuddet skrivebeskyttet.

Forslaget på **/account/partner/offers/:id/proposal** er den visning, der er rettet mod kunden. **Download PDF** laver det dokument, der skal sendes.

## Inkluderede ydelser

Et stort salg giver flere ydelser uden beregning: en sikkerhedspakke, flere pladser til åbne holdkurser og, for de største salg, support døgnet rundt (24/7). Afsnittet **Inkluderede ydelser** i tilbudsbyggeren viser, hvilke ydelser salget har udløst, og hvad der mangler for at få den næste. Tjenester, der udføres af Rediaccs team, starter på den dato, der står i den underskrevne kontrakt.

- De kommer af sig selv. Forslaget nævner hver enkelt med dens listeværdi og siger, hvem der leverer den.
- Grænsen opgøres efter salgets listeværdi for hele perioden. Partnerens egen rabat ændrer den ikke.
- Rediacc betaler for dem og leverer dem. Partneren betaler intet for dem og tjener intet på dem.
- En større pakke, der indeholder en inkluderet, koster kun forskellen. Partneren køber forskellen til sin sædvanlige indkøbspris.

En partner med et gyldigt certifikat kan levere en sikkerhedspakke eller kursuspladser for Rediacc mod et fast honorar:

1. Udsted tilbuddet, åbn afsnittet **Inkluderede ydelser**, og vælg **Bed om at levere den**. Begge parter skal være enige for hver bestilling. Rediacc kan også spørge en partner. Den forespørgsel vises på siden **Tilbud**.
2. Når begge parter er enige, nævner forslaget partneren på vegne af Rediacc. Partneren leverer inden for 90 dage efter bestillingen.
3. Når kunden har bekræftet leveringen, sender partneren sin faktura og indtaster nummeret på siden **Tilbud**. Rediacc betaler inden for 30 dage.

## Relateret

- [Partnerportal](/da/docs/partner-portal)
- [Partneradministration](/da/docs/admin-portal-partners)
