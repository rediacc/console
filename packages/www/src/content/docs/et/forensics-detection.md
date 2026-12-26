---
title: "Kriminalistika: tuvastamine"
description: "Kuidas kriminalistika märgib ebanormaalset liiklust, lülitab hoidla täielikule jäädvustusele ja teavitab omanikke ning administraatoreid."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: et
sourceHash: "1863590d94209bbb"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Kriminalistika: tuvastamine

Pelk jäädvustus näitab, mis juhtus, alles pärast seda, kui keegi vaatab. Tuvastus vaatab kirjeid nende saabudes, nii et hoidla, mis hakkab andmeid välja viima, märgitakse selle toimumise ajal. Iga hoidlat võrreldakse tema enda ajalooga, mitte kõigile ühise kindla lävendiga. Rediacci majutatud kontodel on tuvastus kavas ega ole veel saadaval.

## Hüppe päästik

Igal jäädvustustasemel jälgib päästik väljuvaid baite minutis. Kui üks minut tõuseb üle kümne korra hoidla enda libiseva keskmise ja üle 50 MiB, lülitub hoidla 24 tunniks `full` jäädvustusele. Päästik vajab esmalt 24 tundi vaatlust. Päästikut käivitanud minut keskmist ei mõjuta, seega ei saa üks väljaviimine tõsta alusjoont, mis peaks püüdma järgmise.

Päästik töötab masinas, seega reageerib see kohe, ka võrguühenduseta.

## Serveripoolsed tuvastajad

Kontoserver käitab saabuvatel kirjetel oma tuvastajaid, nii et tuvastus püsib ka kompromiteeritud masina korral. Üksikuid kirjeid ei loe ükski keelemudel.

| Tuvastaja | Otsib |
|---|---|
| Nädalatunni alusjooned | Baite, ühendusi, sihtkohti, DNS-nimesid ja protsesse väljaspool hoidla tavalist rütmi selle tunni jaoks |
| Voo uudsus | Voogu, mis erineb varem nähtutest |
| Partii kõrvalekalded | Voogude partiid, mis hinnatakse kõrvalekaldeks, koos tunnustega, mis hinde ajendasid |
| Esmakordne | Protsessi, mis avab tundliku faili, mida ta pole varem avanud |

Iga leid loetleb põhjused, mis selle tekitasid, ja selle selgitus ehitatakse nendest põhjustest.

## Teavitused

Leid muutub portaali teavituseks ja e-kirjaks omanikele, administraatoritele ja turvakontaktile. Võrguühenduseta masina leid lülitab selle masina hoidla režiimile `full` ja toimetatakse kätte ühenduvuse naastes, algse tuvastusajaga.

## Tuvastajate uuendused

Tuvastajate parameetrid tarnitakse allkirjastatud komplektidena ja allkirjastamata või vanem komplekt lükatakse tagasi. Õhkvaakumiga paigaldused saavad sama allkirjastatud komplekti käsuga `rdc server bundle`, kui just ei anta lippu `--no-models`.

## Järgmised sammud

1. Ava hoidla uurimine, et näha märgitud vooge ajajoonel.
2. Kuuluta välja intsident, et tõendid külmutada ([Intsidentidele reageerimine](/et/docs/incident-response)).

## Seotud

- [Kriminalistika](/et/docs/forensics)
- [Intsidentidele reageerimine](/et/docs/incident-response)
