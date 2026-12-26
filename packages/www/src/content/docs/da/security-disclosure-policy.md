---
title: "Politik for rapportering af sårbarheder"
description: "Sådan rapporterer du en sikkerhedssårbarhed i Rediacc: omfang, safe harbour, hvordan du rapporterer, og hvilke svartider du kan forvente."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: da
sourceHash: "4ffe6edec047bdfd"
---

Rediacc tager gerne imod rapporter om sikkerhedssårbarheder i sine produkter og tjenester. Denne politik beskriver, hvad der er omfattet, hvordan du rapporterer, og hvad en rapportør kan forvente. Den maskinlæsbare kontaktfil ligger på `/.well-known/security.txt` (RFC 9116).

## Omfang

Omfattet:

- `rdc`-CLI'en og Rediacc-agenten på serveren.
- Kontoserveren, dens webportal og dens API.
- Rediaccs websteder under `rediacc.com` og `rediacc.cloud`.
- Udgivelsesartefakter: binære filer, containerimages og installationsprogrammer.

Ikke omfattet:

- Fund, der kræver fysisk adgang til en maskine, eller et endpoint, som rapportøren allerede kontrollerer.
- Denial of service gennem store trafikmængder, spam og social engineering mod medarbejdere.
- Rapporter fra automatiske scannere uden påvist konsekvens.
- Sårbarheder i tredjepartssoftware, som Rediacc videredistribuerer uændret. De skal til upstream-projektet, og en kopi er velkommen her.

## Sådan rapporterer du

Send rapporten til [security@rediacc.com](mailto:security@rediacc.com), så vidt muligt på engelsk, med:

1. Det berørte produkt og den berørte version eller URL'en.
2. Trinene til at genskabe problemet eller et proof of concept.
3. Den forventede konsekvens.
4. Om problemet allerede er offentligt eller udnyttes.
5. En kontaktadresse, og om du ønsker at blive krediteret.

Rigtige kundedata skal ikke med i rapporten: et minimalt bevis på adgangen er nok.

## Safe harbour

Rediacc vil ikke indlede eller støtte retslige skridt mod en rapportør, der handler i god tro, hvilket vil sige, at rapportøren:

- Kun tester egne konti, maskiner og data eller aktiver, som Rediacc ejer.
- Stopper, når problemet er påvist, uden at læse, ændre, kopiere eller slette andres data.
- Ikke forringer tjenesten for andre brugere.
- Rapporterer hurtigt og holder detaljerne fortrolige indtil offentliggørelsesdatoen.

Arbejde inden for disse grænser betragtes som autoriseret, og Rediacc vil sige det til en tredjepart, der spørger.

## Svartider

| Trin | Mål |
|---|---|
| Kvittering for modtagelsen | 2 arbejdsdage |
| Første vurdering med alvorlighedsgrad | 5 arbejdsdage |
| Statusopdateringer, mens sagen er åben | Mindst hver 14. dag |
| Rettelse eller afhjælpning, kritisk problem | 14 dage fra vurderingen |
| Rettelse eller afhjælpning, andre bekræftede problemer | 90 dage fra vurderingen |

En rapport, der kræver mere tid, får en forklaring og en ny dato.

## Koordineret offentliggørelse

Detaljerne offentliggøres sammen med rettelsen, normalt inden for 90 dage efter den første vurdering. En rapportør, der ønsker tidligere eller senere offentliggørelse, foreslår en dato, og begge parter aftaler en. En sårbarhed, der allerede udnyttes i praksis, håndteres som en hændelse ([Håndtering af sikkerhedshændelser](/da/docs/security-incident-response)).

## Kreditering

En bekræftet rapport krediteres i udgivelsesnoterne eller sikkerhedsvarslet under det navn eller alias, rapportøren vælger. Rediacc har ikke et betalt bug bounty-program.

## Relateret

- [Håndtering af sikkerhedshændelser](/da/docs/security-incident-response)
- [Kontosikkerhed og API](/da/docs/account-security)
