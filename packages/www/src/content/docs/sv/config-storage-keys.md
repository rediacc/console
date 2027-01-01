---
title: Nycklar och återställning i konfigurationslagringen
description: Upplåsningsnycklar, godkännandenycklar, återställningskitet, medlemmar och byte av organisationsnyckeln
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: sv
sourceHash: "4b0fbbc67679a59f"
---

# Nycklar och återställning

Varje medlem öppnar konfigurationen med egna upplåsningsnycklar och godkänner farliga kommandon med en godkännandenyckel. Den här sidan går igenom nyckeltyperna, återställningskitet, hanteringen av medlemmar och bytet av organisationsnyckeln. Hur du kommer igång beskrivs i [Konfigurationslagring](/sv/docs/config-storage).

## Nyckeltyper

| Roll | Vilka passkeys | Vad den gör |
|---|---|---|
| **Upplåsningsnyckel** | En passkey som ger en PRF-hemlighet | Öppnar konfigurationen |
| **Godkännandenyckel** | Valfri passkey | Signerar godkännanden av farliga kommandon |
| **Återställningskod** | `RC1-`-kod ur återställningskitet | Öppnar konfigurationen när ingen upplåsningsnyckel finns till hands |

En organisation kan slå på **Kräv passkeys** på sidan Valvet. Medlemmarna låser då upp med en passkey, och återställningskoden är det enda andra sättet. Upplåsningsnycklar läggs till och tas bort på sidan Valvet utan att något behöver krypteras om.

## Kompatibilitet för passkeys

| Leverantör | Upplåsningsnyckel | Godkännandenyckel |
|---|:---:|:---:|
| YubiKey och andra FIDO2-säkerhetsnycklar | Ja | Ja |
| iCloud Keychain (macOS 15+, iOS 18+) | Ja | Ja |
| Google Password Manager | Ja | Ja |
| 1Password, Dashlane | Ja | Ja |
| Bitwarden-tillägget | Nej | Ja |
| Windows Hello | Nej | Ja |

En stationär dator utan lokal PRF-autentiserare kan använda en telefon: webbläsaren visar en QR-kod och telefonen godkänner begäran. Hybrid-PRF kräver iOS 18.4+ eller en aktuell Android-version.

## Återställningskit

Varje medlem får ett kit vid registreringen med lagrets namn, kontots e-postadress, koden, en QR-kod för den och stegen för återställning. Innan registreringen går vidare kontrolleras att du har sparat kitet: du anger de 4 sista tecknen i koden eller skannar dess QR-kod. När återställningskoden används får alla medlemmar i lagret en avisering, och medlemmen behåller sedan koden eller byter ut den.

## Skydd mot utelåsning

Servern vägrar att ta bort en upplåsningsnyckel, ta bort en medlem eller låta en medlem lämna om det skulle leda till att färre än två nyckelinnehavare finns kvar och ingen återställningskod. Maskinhemligheter och agentbehörigheter räknas inte som nyckelinnehavare. Om den sista nyckelinnehavaren förlorar alla upplåsningsnycklar och kitet går lagret inte att återställa.

## Medlemmar

Hantera medlemmar på sidan **Valvets medlemmar** i portalen.

1. **Lägg till.** Den nya medlemmen skapar ett nyckelpar i webbläsaren, och en administratörs upplåsta webbläsare förseglar organisationsnyckeln till det.
2. **Verifiera.** Innan nyckeln delas läser medlemmen upp koden från sin egen skärm, i ett samtal eller på plats, och administratören skriver in den. Sedan läser administratören upp valvkoden, och medlemmen skriver in den innan nyckeln öppnas. Portalen visar båda koderna på sidan med upplåsningsmetoder.
3. **Ta bort.** Medlemmens nycklar och tokens tas bort direkt. Tvåfaktorsautentisering och ny autentisering krävs.

## Byta organisationsnyckeln

Använd sidan Valvet eller kör:

```bash
rdc vault rotate-key
```

- Den nya nyckeln går till varje medlem vars kod administratören har skrivit in. Var och en av dem skriver in valvkoden, som administratören läser upp, vid nästa upplåsning. Alla andra bjuds in på nytt.
- En administratör som låser upp med en passkey sparar först ett nytt återställningskit. Det gamla fungerar tills bytet är klart.
- Alla konfigurationer, deras historik och deras policy krypteras om.
- Borttagna medlemmar får ingenting.
- Maskinhemligheter och agentbehörigheter upphör och måste utfärdas på nytt.

En organisation kan i stället välja **Bjud in på nytt efter nyckelbytet**: den nya nyckeln går då bara till administratören, och alla andra medlemmar går med igen via en inbjudan.

## Relaterat

- [Konfigurationslagring](/sv/docs/config-storage)
- [Säkerhet](/sv/docs/config-storage-security)
- [Säkerhetsmodell](/sv/docs/security-model)
