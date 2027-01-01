---
title: "Varnostna obvestila: preverjanja in popravki"
description: "Preverjanje izpostavljenosti in strategije popravkov, ki jih agent ponudi za prizadeti repozitorij, kaj vsaka naredi s podatki in katera vprašanja se zastavijo pred poskusnim forkom."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: sl
sourceHash: "3d13867263b71051"
---

# Varnostna obvestila: preverjanja in popravki

Preverjanje izpostavljenosti pove, ali je repozitorij prizadet. Spodnje strategije so popravki, določeni za prizadeti repozitorij, pri vsaki pa je navedena izguba podatkov. Kartica z vprašanjem, ki jih ponudi agent, in odobritev popravka, ki jo da skrbnik ekipe ([Varnostna obvestila](/sl/docs/security-advisories#approvals)) sta načrtovani in še nista vgrajeni: danes strategijo izvedete z ukazi `rdc`, ki jih navaja.

## Preverjanje izpostavljenosti

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Preverjanje zažene sondo obvestila na vsebnikih, brez klica modela. Sonda prebere različico, vrednost okolja, ujemanje v konfiguraciji ali izpostavljenost vsebnika, pri tem uporablja samo binarne datoteke z dovoljenega seznama, njen podpis pa se prej preveri. Vsak vsebnik dobi eno oceno.

| Ocena | Pomen |
|---|---|
| Exposed | Prizadet in dosegljiv |
| Vulnerable, unreachable | Prizadet, vendar ni dosegljiv |
| Unaffected | Ni prizadet |
| Unknown | Ni ga bilo mogoče prebrati; nikoli se ne šteje za varnega |

Ukaz konča s kodo `1`, kadar repozitorija ni bilo mogoče prebrati.

## Strategije

| Strategija | Kaj se zgodi | Izguba podatkov |
|---|---|---|
| Preizkus na forku, nato uporaba na mestu | Popravek se najprej izvede na forku, nato na repozitoriju po posnetku stanja. Priporočeno | Ob uspehu je ni. Ob vrnitvi na prejšnje stanje se kasnejši zapisi izgubijo |
| Na mestu s posnetkom stanja | Posnetek stanja, uporaba, preverjanje. Za posodobitve na ravni popravkov | Ob vrnitvi na prejšnje stanje se kasnejši zapisi izgubijo |
| Popravek na forku, nato promote | Fork se poviša, stari podatki pa ostanejo kot fork za varnostno kopijo | Zapisi med forkom in promote |
| Promote z zamrznitvijo zapisovanja | Zapisovanje zamrzne, zadnji fork se popravi in poviša, nato se zapisovanje nadaljuje | Brez. Nedelovanje traja toliko kot zamrznitev |
| Promote z nadoknaditvijo | Spremembe od forka se pred promote združijo | Mogoča, ker združevanje deluje na ravni datotek. Ni za repozitorije z nosilci podatkovnih zbirk; tega še nič ne preprečuje |
| Modro-zeleno s preklopom poti | Promet preklopi na popravljeni fork in se lahko takoj preklopi nazaj | Zapisi, ki jih fork ni videl |
| Kanarčna različica | Utežen delež prometa gre najprej na popravljeno sliko. Samo za repozitorije v gruči | Brez |
| Najprej varnostna kopija | Naredi varnostno kopijo, uporabi na mestu, ob neuspehu obnovi | Ob obnovitvi se kasnejši zapisi izgubijo |
| Ublažitev brez nadgradnje | Sprememba konfiguracije odstrani sprožilec | Razpoložljivost, ne podatki |
| Preskoči, odloži ali sprejmi tveganje | Stanje primera se spremeni z navedbo razloga | Brez |

## Pred poskusnim forkom

Načrtovano: agent bo pred poskusnim forkom zastavil dve vprašanji, pri tem priporočil najožjo izbiro in v klepetu prikazal svoj poziv za popravek samo za branje kot »Poziv od Rediacc, revizija N«. Do takrat oboje nastavite ročno:

1. **Odhodni omrežni promet** forka: nov fork dobi `registry`, zato fork sam ne doseže ničesar zunaj in samo njegov demon Docker prenaša slike. Fork sam lahko še vedno razrešuje imena prek imenskih strežnikov svojega stroja, `none` pa konča tudi to. `rdc repo policy set <fork> --egress` nastavi `none`, `registry`, `open` ali seznam gostiteljev (fork doseže navedene gostitelje), glejte [Odhodni promet forka](/sl/docs/repositories-limits#fork-egress).
2. **Priklop podatkov**: `rdc repo fork --read-only` vsebnike forka zažene na pogledu njegovih podatkov, ki je samo za branje.

## Izbira

- Preizkus na forku ima prednost, kadar repozitorij vsebuje podatke, ki jih ni mogoče znova zgraditi.
- Zamrznitev zapisovanja uporabite, kadar se ne sme izgubiti noben zapis in je kratko nedelovanje sprejemljivo.
- Ublažitev uporabite, dokler popravljene različice še ni.

## Povezane strani

- [Varnostna obvestila](/sl/docs/security-advisories)
- [Forki](/sl/docs/repositories)
- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
