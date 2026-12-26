---
title: Partnerns kunder, affärer och offerter
description: Hur partner hanterar kunder och testlicenser, registrerar affärer och tar fram offerter till kunder.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: sv
sourceHash: "8923f161751aa8d1"
---

# Partnerns kunder, affärer och offerter

Sidorna under **/account/partner** omfattar en partners affärsarbete: kunder, testlicenser, registrerade affärer och offerter.

## Kunder

Sidan **/account/partner/customers** listar de organisationer som partnern hanterar, sökbara på företag eller kontaktperson. En inskriven adress skapar inget konto och skickar inget mejl. Kunden kopplas genom att godkänna en länk:

1. Välj **Lägg till kund** och ange företaget, en kontaktpersons namn och eventuellt en e-postadress. Adressen är bara en anteckning.
2. Kopiera länken som portalen visar och skicka den till kunden. Den fungerar en gång, fram till det datum som visas.
3. Kunden öppnar länken, loggar in med sitt eget konto och godkänner. Bara ägaren av kundens organisation kan godkänna.

Kunden visas sedan som godkänd i stället för väntande. Så länge en kund väntar stoppar **Skapa en ny länk** de äldre länkarna, och kontaktpersonens e-postadress kan antecknas eller rättas. En kund hör till en enda partner.

### Ångra ett felaktigt godkännande

Om fel konto har godkänt öppnar en partneradministratör kundsidan och väljer **Fel konto?**. Kunden väntar då igen, gamla länkar slutar fungera och en ny länk kan skickas. Portalen nekar detta så länge kunden har en aktiv testlicens (återkalla den först), en utfärdad offert (arkivera den först) eller en löpande betald licens (kontakta supporten). Supporten hanterar också en kund som kopplades innan kundlänkarna fanns.

## Testlicenser

Kundsidan **/account/partner/customers/:id** visar kontaktuppgifter och testlicenser. Åtgärderna nedan kräver att kunden har godkänt.

- **Skicka inloggningslänk** mejlar kunden en länk för inloggning.
- **Utfärda testlicens** är till för en kund som på allvar överväger Enterprise. Den gäller i ett valt antal dagar, upp till ett högsta antal. Det finns en testlicens per kund. En som har utfärdats av misstag kan återkallas inom 24 timmar och utfärdas igen. Partnern har en gräns för hur många som kan löpa samtidigt.
- Varje licens kan laddas ned, mejlas igen eller återkallas. Återkallar du den upphör kundens åtkomst.

Kunderna ser sin testlicens på fliken Testlicenser, som beskrivs i [Abonnemang och licensiering](/sv/docs/subscription-licensing).

## Affärer

Att registrera en affär skyddar partnerns marginal för en affärsmöjlighet i 90 dagar från det att affären har godkänts. Bara en godkänd registrering kan gälla en och samma kund under den tiden, och kunden identifieras med företagets domän. En andra registrering kan ändå skickas in. Portalen säger då att det finns en godkänd, och den andra kan inte godkännas så länge den första gäller.

1. Öppna **/account/partner/deals/new**.
2. Välj en befintlig kund eller ange en ny (företag och domän).
3. Ange värde och valuta, ett förväntat avslutsdatum som ligger tillräckligt långt fram och en beskrivning. Förnyelser kan inte registreras som nya affärer.
4. Skicka in för godkännande.

Listan på **/account/partner/deals** visar nummer, kund, värde, status och skyddsperiod och kan filtreras på status. En affärssida på **/account/partner/deals/:id** visar beskrivningen, statusens tidslinje, skyddsperioden och kopplade offerter. Så länge affären är godkänd och inom sin period gäller rabatten för registrerade affärer på kopplade offerter. **Markera vunnen** och **Markera förlorad** fungerar bara medan perioden är öppen.

## Offerter

Sidan **/account/partner/offers** listar förslag till kunder med offertnummer, status och senaste uppdatering. **Ny offert** tar ett namn och en kund. En rad kan öppnas, dupliceras, arkiveras när offerten har utfärdats eller tas bort medan den är ett utkast.

Offertverktyget på **/account/partner/offers/:id** har avsnitten **Grunduppgifter**, **Kapacitet** och **Bortvalda funktioner**, ett för varje tjänst (utbildning, support, migrering, återställning och säkerhet), **Inkluderade tjänster** och **Rabatt**, och `/account/partner/offers/:id/:section` öppnar ett av dem. Ändringar sparas automatiskt, och en registrerad affär kopplas i avsnittet **Rabatt**. **Utfärda offert** fryser en ögonblicksbild, tilldelar ett offertnummer och gör offerten skrivskyddad.

Förslaget på **/account/partner/offers/:id/proposal** är vyn som kunden ser. **Ladda ned PDF** tar fram dokumentet att skicka.

## Inkluderade tjänster

En stor affär ger ytterligare tjänster utan kostnad: ett säkerhetspaket, fler platser i öppna grupputbildningar och, för de största affärerna, support dygnet runt alla dagar. Avsnittet **Inkluderade tjänster** i offertverktyget visar vilka affären har och vad som saknas för nästa. Tjänster som utförs av Rediaccs team börjar det datum som anges i det signerade avtalet.

- De kommer av sig själva. Förslaget namnger var och en med dess listvärde och säger vem som tillhandahåller den.
- Tröskeln räknar affärens listvärde för hela avtalstiden. Partnerns egen rabatt ändrar det inte.
- Rediacc betalar för dem och levererar dem. Partnern betalar ingenting för dem och tjänar ingenting på dem.
- Ett större paket som innehåller ett inkluderat kostar bara mellanskillnaden. Partnern köper mellanskillnaden till sitt vanliga inköpspris.

En partner med ett giltigt certifikat kan leverera ett säkerhetspaket eller utbildningsplatser åt Rediacc, mot en fast ersättning:

1. Utfärda offerten, öppna avsnittet **Inkluderade tjänster** och välj **Be att få leverera den**. Båda parter kommer överens för varje beställning. Rediacc kan också fråga en partner. Den förfrågan visas på sidan **Offerter**.
2. När båda parter är överens namnger förslaget partnern som den som levererar för Rediaccs räkning. Partnern levererar inom 90 dagar efter beställningen.
3. När kunden har bekräftat leveransen skickar partnern sin faktura och anger numret på sidan **Offerter**. Rediacc betalar inom 30 dagar.

## Relaterat

- [Partnerportalen](/sv/docs/partner-portal)
- [Partneradministration](/sv/docs/admin-portal-partners)
