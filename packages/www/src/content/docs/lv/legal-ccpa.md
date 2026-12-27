---
title: "Atbilstība CCPA"
description: "Kā Rediacc pašu uzturētais modelis atbilst Kalifornijas Patērētāju privātuma akta prasībām par patērētāju datu aizsardzību."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: lv
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Kalifornijas Patērētāju privātuma akts (CCPA) ir štata likums, kas Kalifornijas patērētājiem dod tiesības uz viņu personas informāciju, tostarp tiesības zināt, kādi dati tiek vākti, tiesības panākt to dzēšanu un tiesības atteikties no to pārdošanas.

Atsauce: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Patērētāju tiesību atbilstība

CCPA galvenokārt attiecas uz patērētāju tiesībām saistībā ar personas informāciju. Rediacc ir pašu uzturēts rīks, kas izvietots jūsu infrastruktūrā, nevis trešās puses pakalpojums, kas vāc vai pārdod patērētāju datus. Tabulā parādīts, kā CCPA tiesības atbilst tam, kā Rediacc palīdz jūsu organizācijai nodrošināt atbilstību.

| CCPA tiesības | Prasība | Rediacc iespēja |
|-----------|-------------|-------------------|
| Tiesības zināt (1798.100) | Atklāt vākto datu kategorijas un nolūkus | Audita žurnāli reģistrē visas datu darbības. Pašmitināšana: jūsu organizācija pilnībā redz, kādi dati ir katrā repozitorijā. |
| Tiesības uz dzēšanu (1798.105) | Pēc pieprasījuma dzēst patērētāja personas informāciju | `rdc repo delete` aptur lietotni un ne agrāk kā pēc 7 dienām noņem tās šifrēto sējumu. Lai to izdzēstu bez šīs gaidīšanas, cilvēks pie termināļa pievieno `--now`. Izdzēstu atzarojumu noņem uzreiz. Sadaļā [Dzēšana](/lv/docs/legal-gdpr#erasure) ir nosauktas kopijas, kas paliek, līdz par tām parūpējas. |
| Tiesības atteikties (1798.120) | Nepārdot un nekopīgot personas informāciju | Repozitorija dati paliek klienta serveros. Rediacc tos saņem tikai kā šifrētas rezerves kopijas, ja klients izmanto tā mitināto rezerves kopiju krātuvi, un kā to, ko nolasa mitinātais komandu pakalpojums un MI tērzēšana, ja klients tos izmanto. Rediacc nepārdod personas informāciju. Konfigurāciju krātuve ir šifrēta klienta pusē, tāpēc tās serveris to nevar nolasīt. |
| Datu drošība (1798.150) | Ieviest saprātīgus drošības pasākumus | Katra repozitorija AES-256 šifrēšana glabāšanā, tīkla izolācija, piekļuve tikai caur SSH, izolēti Docker dēmoni, audita žurnāli. Konfigurāciju krātuve ir šifrēta klienta pusē. |

## Pakalpojumu sniedzēja statuss

Uzņēmumam Rediacc nav piekļuves patērētāju datiem klienta repozitorijos, izņemot to, ko nolasa [mitinātais komandu pakalpojums](/lv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) un MI tērzēšana, kad klients tos izmanto. Rediacc klienta IT komanda uztur paša klienta infrastruktūrā. Uzņēmums Rediacc saņem konta datus, licences datus un telemetriju, kā teikts [Privātuma politikā](/lv/privacy-policy), kā arī šifrētas konfigurācijas un rezerves kopijas, ja klients izmanto tā mitināto krātuvi. Tas nozīmē:

- Bez mitinātā komandu pakalpojuma un MI tērzēšanas Rediacc neapstrādā repozitoriju datus klienta ierīcēs
- Uz mitinātajiem pakalpojumiem, piemēram, konfigurāciju un rezerves kopiju krātuvi, mitināto komandu pakalpojumu un MI tērzēšanu, attiecas [Datu apstrādes līgums](/lv/data-processing-agreement)
- CCPA pienākumi pret patērētājiem ir jūsu organizācijai

## Datu uzskaite

Katrs Rediacc repozitorijs ir atsevišķa, šifrēta datu vienība ar unikālu GUID. Varat precīzi uzskaitīt, kādi dati kur atrodas:

- `rdc machine status <machine> --repositories` parāda visus ierīces repozitorijus ar to lielumu un montēšanas statusu
- Katrs repozitorijs ir izolēts failu sistēmas, tīkla un konteineru līmenī
- Atzarojumu saistības tiek izsekotas, tāpēc varat atrast visas datu kopas kopijas

CCPA prasa datu kartēšanu. Rediacc repozitoriju modelis to nodrošina: viens GUID katrai datu kopai, uzskaitāms pa ierīcēm, ar izsekotu atzarojumu izcelsmi.
