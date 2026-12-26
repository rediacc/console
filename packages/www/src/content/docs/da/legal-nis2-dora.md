---
title: "NIS2 og DORA"
description: "Hvordan Rediacc imødekommer kravene i EU's cybersikkerhedsdirektiv NIS2 og i DORA om digital operationel modstandsdygtighed."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: da
sourceHash: "a0e6498565264559"
---

NIS2 og DORA stiller krav til cybersikkerhed og operationel modstandsdygtighed i kritiske sektorer og i EU's finansielle sektor. Rediacc leverer tekniske kontroller og beviser ved hændelser. Klassificering som væsentlig enhed, risikovurderinger og indberetninger forbliver organisationens ansvar.

## NIS2

[Direktiv (EU) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) omfatter ”væsentlige” og ”vigtige” enheder.

| Krav | Det kan Rediacc |
|-------------|--------------------|
| Risikostyring (art. 21) | Kryptering i hvile pr. repository, isolation pr. repository, adgang til maskinen kun via SSH, revisionslog. |
| Håndtering af hændelser (art. 21, stk. 2, litra b) | På betalte planer: poster om netværksflows pr. repository på et niveau, der vælges pr. repository, og en tidslinje til undersøgelsen. Flowposter viser mængde og destination, ikke indhold. |
| Driftskontinuitet (art. 21, stk. 2, litra c) | `rdc repo push` og `rdc repo pull` til krypterede destinationer for sikkerhedskopier, og forks til tilbagerulning. |
| Forsyningskæde (art. 21, stk. 2, litra d) | Repository-data bliver på kundens maskiner, bortset fra hostede sikkerhedskopier og det, som [den hostede kommandotjeneste](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) og AI-chatten læser. Hostede sikkerhedskopier gemmes krypteret hos Cloudflare, en amerikansk virksomhed. Rediaccs kontotjeneste er fortsat en leverandør, medmindre kunden selv driver den. Med Rediacc AI er Anthropic endnu en leverandør i kæden. |
| Netværkssikkerhed (art. 21, stk. 2, litra e) | Én Docker-daemon og ét netværk pr. repository. |
| Kryptering (art. 21, stk. 2, litra h) | Hvert repository krypteres i hvile med sin egen nøgle. Konfigurationslageret krypteres på klienten. |
| Adgangskontrol (art. 21, stk. 2, litra i) | SSH-nøgler, API-tokens med begrænsede rettigheder og IP-binding, valgfri tofaktorgodkendelse. |
| Indberetning af hændelser (art. 23) | Når en hændelse erklæres, starter fristerne på 24 timer og 72 timer. Måneden for den endelige rapport regnes fra underretningen. |

### Indberetning af hændelser

Når du erklærer en hændelse, registreres tidspunktet, hvor du blev bekendt med den, og tre frister løber fra det: 24 timer til den tidlige varsling, 72 timer til underretningen og en kalendermåned efter underretningen til den endelige rapport. Hvert trin udarbejdes som en signeret rapport i PDF, JSON og STIX 2.1 med en oversigt over, hvilke felter der svarer til direktivet.

Om en hændelse er væsentlig, og hvad der sendes til CSIRT'en eller den kompetente myndighed, er fortsat kundens vurdering og indberetning. Se [Hændelseshåndtering](/da/docs/incident-response) og [Hændelsesrapporter](/da/docs/incident-reports).

## DORA

[Forordning (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) omfatter banker, forsikringsselskaber, investeringsselskaber og udbydere af kryptoaktivtjenester.

| Krav | Det kan Rediacc |
|-------------|--------------------|
| IKT-risikostyring (art. 6) | Kryptering, isolation, revisionslog og sikkerhedskopiering som det tekniske kontrollag. |
| Beskyttelse (art. 9) | Kryptering i hvile pr. repository, isolation pr. repository, adgang kun via SSH. |
| Opdagelse (art. 10) | Detektorer for afvigelser udsender en sikkerhedsmeddelelse ved usædvanlig trafik i forhold til et indlært udgangspunkt for hvert repository. De beviser ikke et brud og dækker kun repositories med registrering af flows på en betalt plan. Revisionsloggen understøtter gennemgang pr. bruger og pr. team. |
| Reaktion og genopretning (art. 11) | Forks til tilbagerulning og test af gendannelse samt sikkerhedskopiering til flere destinationer. |
| IKT-risiko hos tredjeparter (art. 28-30) | Repository-data bliver på institutionens infrastruktur, bortset fra hostede sikkerhedskopier og det, som den hostede kommandotjeneste og AI-chatten læser. Hostede sikkerhedskopier gemmes krypteret hos Cloudflare, en amerikansk virksomhed. Brugen af Rediaccs kontotjeneste skal muligvis stadig registreres som en IKT-tjeneste. |
| Test af modstandsdygtighed (art. 24-27) | Test mod en fork i stedet for produktionen. |

### Test mod en fork

1. Lav en fork af produktionsrepositoryet med `rdc repo fork`.
2. Kør testene mod forken.
3. Slet forken med `rdc repo delete name:tag`.

Forken er en kopi på den samme maskine, som indeholder produktionsdata, så adgangskontroller og eventuel rensning af data gælder for den som for produktionen.

## Relateret

- [Hvad compliance reelt kræver](/da/docs/legal-overview)
- [Destinationer for sikkerhedskopier](/da/docs/backup-destinations)
- [Håndtering af sikkerhedshændelser](/da/docs/security-incident-response)
