---
title: "Kriminālistika: atklāšana"
description: "Kā kriminālistika atzīmē neparastu datplūsmu, pārslēdz repozitoriju uz pilnu tveršanu un brīdina īpašniekus un administratorus."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: lv
sourceHash: "1863590d94209bbb"
---

# Kriminālistika: atklāšana

Tveršana viena pati parāda notikušo tikai pēc tam, kad kāds paskatās. Atklāšana aplūko ierakstus, tiklīdz tie pienāk, tāpēc repozitorijs, kas sāk izvadīt datus, tiek atzīmēts, kamēr tas notiek. Katru repozitoriju salīdzina ar tā paša vēsturi, nevis ar visiem vienādu fiksētu slieksni. Rediacc mitinātajos kontos atklāšana ir plānota un vēl nav pieejama.

## Lēciena trigeris

Katrā tveršanas līmenī trigeris vēro izejošos baitus minūtē. Kad kādā minūtē apjoms pārsniedz repozitorija paša slīdošo vidējo vairāk nekā desmit reizes un pārsniedz 50 MiB, repozitorijs uz 24 stundām pārslēdzas uz `full` tveršanu. Trigerim vispirms vajag 24 stundas novērojumu. Nostrādājusī minūte vidējo neietekmē, tāpēc viena datu izvadīšana nevar pacelt bāzes līniju, kurai jānoķer nākamā.

Trigeris darbojas ierīcē, tāpēc reaģē uzreiz, pat bezsaistē.

## Detektori servera pusē

Kontu serveris darbina savus detektorus uz ienākošajiem ierakstiem, tāpēc atklāšana turpinās arī tad, ja ierīce ir kompromitēta. Neviens valodas modelis nelasa atsevišķus ierakstus.

| Detektors | Ko meklē |
|---|---|
| Nedēļas stundu bāzes līnijas | Baitus, savienojumus, galamērķus, DNS nosaukumus un procesus ārpus repozitorija ierastā ritma šajā stundā |
| Plūsmu novitāte | Plūsmu, kas nelīdzinās iepriekš redzētajām |
| Neparastas plūsmu paketes | Plūsmu paketi, kas vērtējumā izceļas kā anomālija, ar pazīmēm, kas noteica vērtējumu |
| Pirmo reizi redzēts | Procesu, kas atver sensitīvu failu, ko agrāk nav atvēris |

Katram konstatējumam ir uzskaitīti iemesli, kas to radīja, un tā skaidrojums tiek veidots no šiem iemesliem.

## Brīdinājumi

Par konstatējumu īpašnieki, administratori un drošības kontaktpersona saņem paziņojumu portālā un e-pastu. Konstatējums bezsaistes ierīcē pārslēdz šīs ierīces repozitoriju uz `full` un tiek piegādāts, kad atjaunojas savienojums, ar sākotnējo atklāšanas laiku.

## Detektoru atjauninājumi

Detektoru parametri tiek piegādāti parakstītās pakotnēs, un neparakstīta vai vecāka pakotne tiek noraidīta. No tīkla izolētas instalācijas saņem to pašu parakstīto pakotni ar `rdc server bundle`, ja vien nav norādīts `--no-models`.

## Nākamie soļi

1. Atveriet repozitorija izmeklēšanu, lai laika līnijā redzētu atzīmētās plūsmas.
2. Piesakiet incidentu, lai iesaldētu pierādījumus ([Reaģēšana uz incidentiem](/lv/docs/incident-response)).

## Saistītās lapas

- [Kriminālistika](/lv/docs/forensics)
- [Reaģēšana uz incidentiem](/lv/docs/incident-response)
