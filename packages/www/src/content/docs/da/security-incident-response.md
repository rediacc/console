---
title: "Håndtering af sikkerhedshændelser"
description: "Sådan håndterer Rediacc sine egne sikkerhedshændelser: de trinvise meddelelser til kunderne, felterne efter GDPR artikel 33, stk. 3, CRA-rapporteringen og det, kunderne modtager."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: da
sourceHash: "5872c4e2491707fc"
---

Denne side beskriver, hvad der sker, når Rediacc selv har en sikkerhedshændelse, for eksempel en kompromittering af egne systemer eller en aktivt udnyttet sårbarhed i produkterne. Hændelser i en kundes egne repositories er det kundens opgave at undersøge og rapportere, og Rediacc stiller værktøjerne til at sikre beviser til rådighed ([Hændelseshåndtering](/da/docs/incident-response)). Sårbarhedsrapporter udefra følger [politikken for rapportering af sårbarheder](/da/docs/security-disclosure-policy).

## Trin

For hver hændelse begynder fristerne at løbe, når Rediacc bliver opmærksom på den. Oplysningerne frigives trinvist, fordi det fulde billede sjældent kendes den første dag, og GDPR artikel 33, stk. 4, tillader, at oplysningerne gives trinvist.

| Trin | Frist | Indhold |
|---|---|---|
| Tidlig advarsel | Inden for 24 timer | Det, man ved indtil nu, og om der er mistanke om ondsindede handlinger |
| Underretning | Inden for 72 timer | Hændelsens karakter, en første vurdering og de trufne foranstaltninger |
| Endelig rapport | Inden for en måned efter underretningen; 14 dage efter, at en korrigerende eller afhjælpende foranstaltning er tilgængelig for en aktivt udnyttet sårbarhed | En detaljeret beskrivelse, den grundlæggende årsag og de gennemførte og løbende foranstaltninger |

## Felterne efter artikel 33, stk. 3

Hvert trin indeholder de fire punkter i GDPR artikel 33, stk. 3:

1. Bruddets karakter med kategorierne og det omtrentlige antal registrerede og poster.
2. Navn og kontaktoplysninger på kontaktpunktet.
3. De sandsynlige konsekvenser.
4. De trufne eller foreslåede foranstaltninger, herunder foranstaltninger til at begrænse skadevirkningerne.

En værdi, der endnu ikke kendes, markeres som sådan med den dato, hvor den vil være kendt.

## Hvad kunderne modtager

Når en hændelse berører en organisation:

- Hvert trin kommer som en meddelelse i portalen og en e-mail til ejere, administratorer og sikkerhedskontakten. Notifikationsindstillingerne gælder ikke, fordi der er tale om sikkerhedsmeddelelser.
- Et banner i portalen linker til siden om hændelsen, som viser alle offentliggjorte trin.
- Til hvert trin hører en STIX 2.1-pakke med kompromitteringsindikatorerne til sikkerhedsværktøjer.

En organisation, der ikke er berørt, modtager intet. Ejere og administratorer angiver sikkerhedskontakten i portalen.

## Rapportering til myndigheder

- **GDPR.** Hvor Rediacc er databehandler, underretter den trinvise meddelelse den dataansvarlige uden unødig forsinkelse (artikel 33, stk. 2), og den dataansvarlige afgør, om tilsynsmyndigheden skal underrettes. Hvor Rediacc er dataansvarlig, underretter Rediacc den kompetente tilsynsmyndighed inden for 72 timer, hvor det er muligt (artikel 33, stk. 1).
- **Cyber Resilience Act.** Fra den 11. september 2026 kræver artikel 14 i forordning (EU) 2024/2847, at en fabrikant rapporterer en aktivt udnyttet sårbarhed eller en alvorlig hændelse til den udpegede CSIRT og ENISA gennem den fælles rapporteringsplatform i de samme trin: 24 timer, 72 timer og den endelige rapport. Én hændelsespost danner grundlag for både meddelelsen til kunderne og indberetningen.

## Rapportér mistanke om en hændelse

Alle, der har mistanke om en hændelse, der berører Rediacc, herunder en kunde, der ser uventet adfærd i en Rediacc-komponent, skriver til [security@rediacc.com](mailto:security@rediacc.com).

## Relateret

- [Politik for rapportering af sårbarheder](/da/docs/security-disclosure-policy)
- [Hændelseshåndtering](/da/docs/incident-response)
- [Hændelsesrapporter](/da/docs/incident-reports)
