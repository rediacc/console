---
title: Delegeringscertifikat
description: "Giltighetsregler, gränsen på ett aktivt certifikat och arbetsflödet i portalen för delegeringscertifikat vid installationer i egen drift."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: sv
sourceHash: "a3d1a527c6db0f6e"
---

# Delegeringscertifikat

Ett delegeringscertifikat ger en installation i egen drift rätt att signera licenser med sin egen nyckel, inom abonnemangets gränser. Organisationer vars maskiner når Rediaccs kontoserver behöver inget sådant. Portalsidan på **/account/delegation-certs** är synlig för alla kunder, och bara giltighetsgränserna skiljer sig mellan planerna.

## Vad ett certifikat innehåller

Certifikatet anger abonnemanget och har planens gränser inbyggda: maskiner, repositorystorlek och utfärdanden per månad. Det sätter också ett tak för det totala antalet utfärdanden och innehåller den egna serverns publika nyckel, kedjans startpunkt och giltighetstiden. Rediacc signerar det, så det går inte att ändra.

## Giltighet

| Plan | Förvald giltighet | Tak |
|---|---|---|
| Free | 15 dagar | 30 dagar |
| Professional | 60 dagar | 120 dagar |
| Business | 90 dagar | 180 dagar |
| Enterprise | 120 dagar | 365 dagar |

Det förvalda värdet gäller när ingen längd begärs, och taket är den längsta tid som kan begäras. Supporten kan ange ett eget värde för ett abonnemang, som ersätter både förvalet och taket, inom 1 till 365 dagar. Varje certifikat begränsas dessutom till abonnemangets slutdatum plus 3 dagars respit, så abonnemang som löper månadsvis får certifikat som följer faktureringsperioden.

Dialogrutan för att skapa certifikat förhandsvisar den faktiska längden och anger varför den har kortats: planens tak, ett eget värde för abonnemanget eller abonnemangets slut.

Installationer med automatisk förnyelse förnyar när ungefär en tredjedel av giltighetstiden återstår, men aldrig tidigare än det inställda antalet dagar före utgångsdatumet (14 som standard).

## Ett aktivt certifikat

Ett abonnemang har högst ett aktivt certifikat. Varje installation upprätthåller sina kvoter mot sin egen lokala liggare, så flera certifikat skulle mångdubbla kvoten utan något sätt att stämma av den. Miljöer som produktion, test och katastrofåterställning behöver ett abonnemang var.

När du skapar ett andra certifikat visas en dialogruta med två val:

- **Förnya (rekommenderas).** Förlänger den befintliga kedjan. Redan utfärdade licenser fortsätter att fungera.
- **Återkalla och skapa nytt.** Startar en ny kedja. Licenser som utfärdats under det gamla certifikatet går inte längre att verifiera när dess giltighetstid har gått ut. Använd det bara efter en flytt till en ny installation med en annan nyckel, eller efter att en nyckel har röjts.

Du kan göra högst 10 försök att skapa ett certifikat per abonnemang under rullande 24 timmar, misslyckade försök inräknade. Portalen visar när du kan försöka igen.

## Vem kan göra vad

| Åtgärd | Ägare | Administratör | Medlem |
|---|---|---|---|
| Lista, visa, ladda ned | Ja | Ja | Ja |
| Skapa, återkalla, skapa token för automatisk förnyelse, behandla en förnyelse i en isolerad miljö | Ja | Ja | Nej |

## Aktivera automatisk förnyelse

`rdc server install` aktiverar den när det inloggade kontot utfärdar certifikatet. Kommandot skapar en token och skriver värdena `UPSTREAM_URL` och `UPSTREAM_API_KEY` till serverns inställningar. Portalen har ingen knapp för denna token.

Denna token går aldrig ut och ger ingen åtkomst till kontot: den kan förnya certifikatet och, om reläet för push-meddelanden är påslaget, skicka dem. Miljöinställningarna beskrivs i [Installation i egen drift](/sv/docs/on-premise).

## Relaterat

- [Licenskedja och delegering](/sv/docs/license-chain)
- [Förnyelse och granskning i isolerade miljöer](/sv/docs/license-chain-air-gapped)
- [Installation i egen drift](/sv/docs/on-premise)
