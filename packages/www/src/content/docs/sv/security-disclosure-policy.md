---
title: "Policy för rapportering av sårbarheter"
description: "Hur du rapporterar en säkerhetssårbarhet i Rediacc: omfattning, skydd för den som rapporterar i god tro, hur du rapporterar och vilka svarstider du kan vänta dig."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: sv
sourceHash: "4ffe6edec047bdfd"
---

Rediacc välkomnar rapporter om säkerhetssårbarheter i sina produkter och tjänster. Den här policyn anger vad som omfattas, hur du rapporterar och vad den som rapporterar kan vänta sig. Den maskinläsbara kontaktfilen finns på `/.well-known/security.txt` (RFC 9116).

## Omfattning

Detta omfattas:

- CLI:t `rdc` och Rediacc-agenten på servern.
- Kontoservern, dess webbportal och dess API.
- Rediaccs webbplatser under `rediacc.com` och `rediacc.cloud`.
- Utgivna artefakter: binärfiler, containeravbildningar och installationsprogram.

Detta omfattas inte:

- Fynd som kräver fysisk åtkomst till en maskin, eller en slutpunkt som den som rapporterar redan kontrollerar.
- Överbelastningsattacker genom volym, skräppost och social manipulation av personalen.
- Rapporter från automatiska skannrar utan påvisad effekt.
- Sårbarheter i programvara från tredje part som Rediacc vidaredistribuerar oförändrad. De ska gå till upstreamprojektet, och en kopia får gärna skickas hit.

## Så rapporterar du

Skicka rapporten till [security@rediacc.com](mailto:security@rediacc.com), om möjligt på engelska, med:

1. Den berörda produkten och versionen, eller URL:en.
2. Stegen för att återskapa problemet, eller ett konceptbevis.
3. Den förväntade effekten.
4. Om problemet redan är offentligt eller utnyttjas.
5. En kontaktadress, och om du vill bli omnämnd.

Riktiga kunddata ska inte ingå i rapporten: ett minimalt bevis på åtkomst räcker.

## Skydd för den som rapporterar

Rediacc kommer inte att vidta eller stödja rättsliga åtgärder mot en person som rapporterar i god tro, vilket innebär att personen:

- Bara testar egna konton, maskiner och data, eller tillgångar som Rediacc äger.
- Slutar när problemet är bevisat, utan att läsa, ändra, kopiera eller radera andras data.
- Inte försämrar tjänsten för andra användare.
- Rapporterar utan dröjsmål och håller detaljerna hemliga till datumet för offentliggörande.

Arbete inom dessa gränser räknas som tillåtet, och Rediacc säger det till en tredje part som frågar.

## Svarstider

| Steg | Mål |
|---|---|
| Bekräftelse av mottagandet | 2 arbetsdagar |
| Första bedömning, med allvarlighetsgrad | 5 arbetsdagar |
| Statusuppdateringar medan ärendet är öppet | Minst var 14:e dag |
| Rättning eller lindring, kritiskt problem | 14 dagar från bedömningen |
| Rättning eller lindring, andra bekräftade problem | 90 dagar från bedömningen |

En rapport som behöver mer tid får en förklaring och ett nytt datum.

## Samordnat offentliggörande

Detaljerna publiceras tillsammans med rättningen, normalt inom 90 dagar från den första bedömningen. Den som vill ha tidigare eller senare publicering föreslår ett datum, och båda parter kommer överens om ett. En sårbarhet som redan utnyttjas i verkliga attacker hanteras som en incident ([Hantering av säkerhetsincidenter](/sv/docs/security-incident-response)).

## Omnämnande

En bekräftad rapport omnämns i versionsinformationen eller säkerhetsmeddelandet med det namn eller alias som den som rapporterar väljer. Rediacc har inget betalt belöningsprogram.

## Relaterat

- [Hantering av säkerhetsincidenter](/sv/docs/security-incident-response)
- [Kontosäkerhet och API](/sv/docs/account-security)
