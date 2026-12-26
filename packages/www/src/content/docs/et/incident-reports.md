---
title: "Intsidendiaruanded: etapiviisilised, allkirjastatud ja kontrollitavad"
description: "Koosta intsidendi varajane hoiatus, teavitus ja lõpparuanne JSON-i, STIX 2.1 või PDF-ina, allkirjastatud ja kontrollitavana, väljadega, mis on vastendatud NIS2-le ja GDPR-ile."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: et
sourceHash: "e5e95424f08100dd"
sourceCommit: "b1b9f27040dca1831906a6c426c3c760a1f186f4"
---

# Intsidendiaruanded

Deklareeritud intsident ([Intsidentidele reageerimine](/et/docs/incident-response)) loob kolm etapiviisilist aruannet regulaatorile esitamiseks. Aruanded on kavas ega ole Rediacci majutatud kontodel veel saadaval. Rediacc koostab dokumendid tõendite põhjal. See, kas intsident on oluline või teatamisele kuuluv, jääb kliendi hinnangule ja iga aruanne ütleb seda. Rediacc ei esita kliendi nimel midagi.

## Etapid

Iga etapp kannab üle eelmise jaotised.

| Etapp | Tähtaeg | Lisab |
|---|---|---|
| Varajane hoiatus | 24 tundi pärast teadlikuks saamist | Päis, ajajoon, kompromiteerimisnäitajad, kahtlustatav pahatahtlik ja piiriülene mõju |
| Teavitus | 72 tundi pärast teadlikuks saamist | Esialgne hinnang, andmemõju ja ATT&CK tehnikad |
| Lõplik | Üks kalendrikuu pärast teavitust | Algpõhjus ja leevendussammud |

Lõpparuanne järgneb teavitusele, seega koosta esmalt teavitus. Iga fakt ütleb, kuidas see on teada: täheldatud tõendites, kliendi sisestatud või järeldatud. Järeldatud fakt kannab usaldusväärsust ja põhjendust. Hinnang, andmekategooriad, liikmesriigid, kahtlustatav põhjus, võetud meetmed, kontaktpunkt ja tehnikad sisestatakse intsidendi lehel enne koostamist.

## Aruande koostamine

Seal, kus aruanded on saadaval, koostatakse need nii:

1. Ava intsidendi leht ja täida etapi kliendi sisendid.
2. Laadi etapp alla vajalikus vormingus või käivita:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` kehtib ainult koos `--stage` ja on vaikimisi `json`. Fail nimetatakse aruande ID järgi.

| Vorming | Kasutus |
|---|---|
| JSON | Kanooniline, kontrollitav vorm |
| STIX 2.1 | Näitajate komplekt ohuteabe tööriistadele |
| PDF | Loetav dokument, mille igas jaluses on lahtiütlus, QR-kood ja aruande räsi |

PDF-aruanded on saadaval kõigis veebisaidi keeltes.

## Aruande kontrollimine

Iga aruanne on allkirjastatud, seega tuvastatakse mis tahes muudatus pärast allkirjastamist. Kontrolle on kolm:

- **Kontrollileht.** PDF-i QR-kood avab `/account/verify/report/<id>`. Kontroll töötab brauseris ja midagi ei laadita üles. JSON-faili kontrollitakse täielikult. PDF-i saab ainult aruande räsiga vastavusse viia, seega kontrolli JSON-i, millest see tuli.
- **CLI.** JSON-aruande jaoks:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Käsk väljub koodiga `1`, kui sisu või allkiri ei ühti.
- **Tõendi tempel.** Iga aruande sees on akna **Kontrolli tõendeid** tulemus.

## Väljade vastendus

Aruande väljad vastendatakse NIS2 art. 23(4) ja GDPR art. 33(3) külge, seega kandub sisu üle uuesti trükkimata. DORA suure intsidendi mall (rakendusmäärus (EL) 2025/302, I lisa) on eraldi aruandekomplekt oma nummerdatud väljadega ning seda ei tuletata NIS2 etappidest. Näiteks teadlikuks saamise aeg vastab NIS2 art. 23(4)(a) ja GDPR art. 33(1) ning kronoloogia art. 23(4)(d) ja art. 33(3)(a). Väli, millel pole ühes korras vastet, ütleb, miks.

## Mida aruanne ei väida

- Voogkirjed tõestavad mahtu ja sihtkohta, mitte sisu.
- See, kas intsident on oluline või teatamisele kuuluv, on kliendi hinnang.

## Seotud

- [Intsidentidele reageerimine](/et/docs/incident-response)
- [Kriminalistika](/et/docs/forensics)
- [Turvaintsidentidele reageerimine](/et/docs/security-incident-response)
