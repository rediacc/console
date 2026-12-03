---
title: "Turvaintsidentidele reageerimine"
description: "Kuidas Rediacc käsitleb oma turvaintsidente: etapiviisilised klienditeated, GDPR art. 33(3) väljad, CRA aruandlustee ja mida kliendid saavad."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: et
sourceHash: "5872c4e2491707fc"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

See leht kirjeldab, mis juhtub, kui Rediaccil endal on turvaintsident, näiteks selle enda süsteemide kompromiteerimine või toodetes aktiivselt ärakasutatav haavatavus. Intsidente kliendi enda hoidlates uurib ja nende kohta teatab klient ning Rediacc pakub tõendite tööriistu ([Intsidentidele reageerimine](/et/docs/incident-response)). Välised haavatavuseteated järgivad [avalikustamispoliitikat](/et/docs/security-disclosure-policy).

## Etapid

Igal intsidendil on kell, mis algab, kui Rediacc sellest teada saab. Teavet vabastatakse etapiviisiliselt, sest täielik pilt on harva esimesel päeval teada ja GDPR art. 33(4) lubab etapiviisilist teavet.

| Etapp | Tähtaeg | Sisu |
|---|---|---|
| Varajane hoiatus | 24 tunni jooksul | Mis on seni teada ja kas kahtlustatakse pahatahtlikke tegusid |
| Teavitus | 72 tunni jooksul | Intsidendi laad, esialgne hinnang ja võetud meetmed |
| Lõpparuanne | Ühe kuu jooksul teavitusest; 14 päeva pärast parandava või leevendava meetme saadavust aktiivselt ärakasutatava haavatavuse puhul | Üksikasjalik kirjeldus, algpõhjus ning rakendatud ja käimasolevad meetmed |

## Art. 33(3) väljad

Iga etapp kannab GDPR art. 33(3) nelja punkti:

1. Rikkumise laad, koos andmesubjektide ja kirjete kategooriate ning ligikaudse arvuga.
2. Kontaktpunkti nimi ja kontaktandmed.
3. Tõenäolised tagajärjed.
4. Võetud või kavandatud meetmed, sealhulgas meetmed kahjuliku mõju vähendamiseks.

Veel mitteteada väärtus märgitakse sellisena, koos kuupäevaga, milleks see saab teada.

## Mida kliendid saavad

Kui intsident mõjutab organisatsiooni:

- Iga etapp saabub portaali teate ja e-kirjana omanikele, administraatoritele ja turvakontaktile. Teavituseelistused ei kehti, sest need on turvasuhtlus.
- Portaali bänner viitab intsidendi lehele, mis näitab iga avaldatud etappi.
- Iga etapp pakub STIX 2.1 komplekti kompromiteerimisnäitajatega turbetööriistadele.

Organisatsioon, keda see ei mõjuta, ei saa midagi. Omanikud ja administraatorid seavad turvakontakti portaalis.

## Regulatiivne aruandlus

- **GDPR.** Kui Rediacc on volitatud töötleja, teavitab etapiviisiline teade vastutavat töötlejat põhjendamatu viivituseta (art. 33(2)) ning vastutav töötleja otsustab oma asutuse teavitamise üle. Kui Rediacc on vastutav töötleja, teavitab see pädevat järelevalveasutust 72 tunni jooksul, kui võimalik (art. 33(1)).
- **Cyber Resilience Act.** Alates 11. septembrist 2026 nõuab määruse (EL) 2024/2847 art. 14 tootjalt aktiivselt ärakasutatavast haavatavusest või raskest intsidendist teatamist määratud CSIRT-ile ja ENISA-le ühtse aruandlusplatvormi kaudu, samades 24-tunni, 72-tunni ja lõppsammudes. Üks intsidendikirje toidab nii klienditeadet kui esitamist.

## Kahtlustatavast intsidendist teatamine

Igaüks, kes kahtlustab Rediaccit mõjutavat intsidenti, sealhulgas klient, kes näeb Rediacci komponendis ootamatut käitumist, kirjutab aadressile [security@rediacc.com](mailto:security@rediacc.com).

## Seotud

- [Haavatavuste avalikustamise poliitika](/et/docs/security-disclosure-policy)
- [Intsidentidele reageerimine](/et/docs/incident-response)
- [Intsidendiaruanded](/et/docs/incident-reports)
