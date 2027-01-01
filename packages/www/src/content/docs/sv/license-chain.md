---
title: Licenskedja och delegering
description: Hur Rediacc gör att manipulation av utfärdade licenser upptäcks, och hur delegerad signering fungerar för installationer i egen drift.
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: sv
sourceHash: "b022967ff67ec012"
---

# Licenskedja och delegering

Varje licens som en kontoserver utfärdar registreras i en liggare som bara kan utökas, och varje post är kryptografiskt länkad till posten före. Manipulering, återuppspelning och delning av licenser kan upptäckas på själva maskinen. Installationer i egen drift bygger ut detta med ett delegeringscertifikat, som låter en lokal server signera licenser inom gränserna för ett abonnemang.

## Vad kedjan skyddar mot

- **Överhoppade eller omordnade poster.** Sekvensnumren är strikt stigande per abonnemang.
- **Ändrad historik.** Varje post är bunden till alla poster före den, så en ändring av en tidigare licens gör alla efterföljande ogiltiga.
- **Återgång på servern.** Rediacc-agenten på varje server kommer ihåg det högsta sekvensnummer den har sett för varje repository, så en server som går bakåt i tiden avvisas.

En maskin avvisar en licens som inte klarar någon av dessa kontroller och anger orsaken. Att validera den redan installerade licensen på nytt godtas, så repositoryn startar normalt varje gång.

## Vad en maskin kontrollerar

| Kontroll | Ett fel betyder |
|---|---|
| Signaturen är giltig | Licensen har förfalskats eller ändrats |
| Sekvensnumret är inte lägre än det senast sedda | Servern har backat kedjan |
| Ett upprepat sekvensnummer har samma kedjehash | En förgrenad kedja har återanvänt ett nummer |
| Kedjehashen stämmer med licensens innehåll | En post i kedjan har ändrats |

Bara åtgärder som validerar på full nivå läser eller flyttar fram det registrerade kedjetillståndet. Att starta ett repository flyttar det aldrig. Se [Vad varje åtgärd kräver](/sv/docs/subscription-licensing-operations).

## Så utfärdas och förnyas en licens

Arbetsstationen begär en licens medan den är autentiserad, och servern signerar den med nästa sekvensnummer. Förnyelsen körs från maskinen, som inte har några inloggningsuppgifter till kontot: den installerade licensen är själv beviset på rätten. En förnyelse behåller repositoryts identitet och får nya giltighetsfönster. En förnyelse nekas aldrig på grund av antalet maskiner, medan en ny licens kan nekas. Se [Förnyelse av licenser på maskiner](/sv/docs/subscription-licensing-renewal).

En förnyelse kan nekas med en av dessa koder. Vid en nekad förnyelse lämnas den installerade licensen orörd.

| Kod | Betydelse |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Signaturen eller kedjehashen stämmer inte med det servern har registrerat |
| `INVALID_LICENSE_PAYLOAD` | Licensen är felaktigt utformad |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Det bifogade delegeringscertifikatet underkändes, har gått ut eller har återkallats |
| `LICENSE_IDENTITY_MISMATCH` | Maskinen är inte den licensierade, och respittiden på 40 dagar har passerat |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | Abonnemanget behöver ses över |
| `MACHINE_REMOVED` | Maskinen har tagits bort från kontot. Se [Varför en förnyelse nekas](/sv/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Repositoryt tillhör ett annat abonnemang |
| `LICENSE_RENEWAL_FAILED` | Alla andra fel |

## Delegering för egen drift

En server i egen drift signerar licenser med en egen nyckel, som bemyndigas av ett delegeringscertifikat från den överordnade kontoservern. Rediacc-agenten verifierar båda nivåerna: certifikatet mot Rediacc och sedan licensen mot certifikatet. En maskin avvisar en licens som överskrider certifikatets plan, repositorystorlek eller totala antal utfärdanden, eller som används efter att certifikatet har gått ut. Servern i egen drift räknar själv maskiner och utfärdanden per månad. Varje abonnemang har ett aktivt certifikat, och kunderna hanterar det i portalen på **/account/delegation-certs**.

Giltighet, standardvärden per plan, regeln om ett enda aktivt certifikat och arbetsflödet i portalen beskrivs i [Delegeringscertifikat](/sv/docs/license-chain-delegation). Förnyelse offline, upptäckt av förgreningar och granskningar beskrivs i [Förnyelse och granskning i isolerade miljöer](/sv/docs/license-chain-air-gapped).

## Relaterat

- [Delegeringscertifikat](/sv/docs/license-chain-delegation)
- [Förnyelse och granskning i isolerade miljöer](/sv/docs/license-chain-air-gapped)
- [Installation i egen drift](/sv/docs/on-premise)
- [Abonnemang och licensiering](/sv/docs/subscription-licensing)
- [Utgivningskanaler](/sv/docs/release-channels)
