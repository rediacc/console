---
title: "Atsarginės kopijos pagal tvarkaraštį"
description: "Apibrėžkite pavadintas atsarginių kopijų strategijas, susiekite jas su įrenginiais, įdiekite kaip tvarkaraščius ir paleiskite, tikrinkite ar atšaukite atsarginių kopijų darymą."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: lt
sourceHash: "936f111711ac67ed"
---

# Atsarginės kopijos pagal tvarkaraštį

Strategija yra pavadintas tvarkaraštis, turintis atsarginės kopijos režimą, neprivalomą pralaidumo ribą, saugyklų filtrus ir saugojimo politiką. Strategijos susiejamos su įrenginiais, o diegimas susietas strategijas paverčia įrenginio laikmačiais.

Įprasta sąranka: valandinė karštoji (hot) strategija kiekvienai originaliai saugyklai ir savaitinė šaltoji (cold) toms saugykloms, kurioms reikia [su programa suderintų momentinių kopijų](/lt/docs/backup-restore-cold). Bendri langeliai saugomi vieną kartą.

## Strategijos apibrėžimas

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Parinktis | Poveikis |
|--------|--------|
| `--destination <name>` | Paskirties žyma. Saugyklai pasirinkti pridėkite `--target <storeId>`, žr. [Atsarginių kopijų paskirties vietos](/lt/docs/backup-destinations) |
| `--cron <expression>` | Tvarkaraštis, pavyzdžiui, `"0 2 * * *"` |
| `--mode <hot\|cold>` | Atsarginės kopijos režimas |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Įkėlimo, skaitymo iš disko ir CPU ribos. `none` panaikina dvi paskutines |
| `--include <repos>`, `--exclude <repos>` | Kableliais atskirti filtrai. Nustačius vieną, kitas išvalomas, o `none` išvalo filtrą |
| `--include-forks`, `--no-include-forks` | Atsargines kopijas daryti ir visų strategijos apimamų saugyklų atšakoms. Pagal numatytuosius nustatymus išjungta |
| `--retention <spec>` | Pavyzdžiui, `last=7,daily=7,weekly=4,monthly=6`. `none` ją pašalina. Kurioms programoms ji taikoma, žr. [Taisyklės nustatymas](/lt/docs/backup-restore-retention#declare-a-policy) |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Žr. [Kritinio lygio atsarginės kopijos](/lt/docs/backup-restore-critical) |
| `--enable`, `--disable` | Įjungti arba išjungti strategiją |

Nežinomi pavadinimai atmetami įrašant strategiją.

Strategijas išvardija `rdc backup strategy list`, o vieną parodo `rdc backup strategy show <name>`. Pašalinama su `rdc backup strategy remove <name>`: pridėkite `--unbind`, kad atsietumėte ją nuo visų įrenginių, arba `--destination <name>`, kad pašalintumėte tik vieną paskirtį.

## Originalai ir atšakos

Strategija daro originalų atsargines kopijas. Atšaka yra darbui skirta kopija, todėl jos atsarginė kopija neprivaloma. Be `--include` strategija apima viską duomenų talpykloje, išskyrus konfigūracijoje įrašytas atšakas. Saugykla, kurios konfigūracija nežino, lieka apimama.

| Ko daryti atsarginę kopiją | Naudokite |
|------------|-----|
| Vieno originalo | `--include orders` |
| Vienos atšakos | `--include orders:test` |
| Originalo ir jo atšakų | `--include 'orders:*'` |
| Visų atšakų | `--include-forks` |

`--include` apriboja strategiją joje išvardytais pavadinimais. Norėdami pridėti vieną atšaką prie strategijos, kuri apima viską, nurodykite atšakai tikslą su `--repo-rpo orders:test=24h` arba sukurkite antrą strategiją. `--exclude orders` neįtraukia originalo, o `--exclude 'orders:*'` ir jo atšakų.

Atšakos sukūrimas, ištrynimas ar pavertimas pagrindine (promote) su rdc kompiuteryje atnaujina įdiegtą tvarkaraštį. Jis lieka toks, koks yra, po komandos, įvykdytos per debesijoje teikiamą paslaugą, kol daroma atsarginė kopija ir kai laikmačiuose nenurodytas joks paskyrų serveris. Tada rdc apie tai praneša, o `rdc backup schedule -m server-1` atnaujina tvarkaraštį. Po pavertimo pagrindine originalas išlaiko savo atsargines kopijas, dabar jau su perkeltais atšakos duomenimis.

Kai konfigūracijoje ištrinamas originalas arba pervadinama atšaka, atšaka gali tapti originalu, kurį laikmačiai vis dar praleidžia. `rdc backup status` įvardija tokią programą ir baigiasi kodu 1.

Tvarkaraštis, įdiegtas su rdc 4.0.1, daro ir atšakų atsargines kopijas. Po atnaujinimo vieną kartą paleiskite `rdc backup schedule -m server-1` su ta konfigūracija, iš kurios jis įdiegtas. Paleidimas pirmiausia išveda originalus, kurie lieka, ir atšakas, kurios neįtraukiamos, o `--dry-run` išveda tą patį nieko nekeisdama. Atšakos, kurių atsarginės kopijos iki tol buvo daromos, įvardijamos įspėjime kartu su jų id, nes kitoje konfigūracijoje kuri nors iš jų gali būti originalas. Jau įrašytos momentinės kopijos neištrinamos.

Prieš naudodami `--include-forks`, atnaujinkite rdc kiekviename kompiuteryje, kuris naudoja tą pačią konfigūraciją: rdc 4.0.1, įrašydama konfigūraciją, šį nustatymą išmeta.

## Susiejimas ir diegimas

Su jokiu įrenginiu nesusieta strategija niekada neįdiegiama. Susiejimas pakeičia tik vietinę konfigūraciją, todėl įrenginys nepaliečiamas iki diegimo.

1. Susiekite: `rdc backup strategy bind hourly-hot --machine server-1`. Atšaukiama su `unbind`.
2. Peržiūrėkite: `rdc backup schedule -m server-1 --dry-run`. Kiekviena strategija pažymima kaip `created`, `updated`, `unchanged` arba `removed`.
3. Įdiekite: `rdc backup schedule -m server-1`. Paleiskite iš naujo po kiekvieno strategijos ar susiejimo pakeitimo. Išjungus ar atsiejus paskutinę strategiją, diegimas pašalina laikmačius iš įrenginio. Iki tol jie veikia toliau. Prieš tai paklausiama, nes taip sustabdomos visos suplanuotos atsarginės kopijos tame įrenginyje, o kitos konfigūracijos laikmačiai gali atrodyti taip pat. Scenarijus tai patvirtina su `--adopt-origin`.

Diegimas paliečia tik tuos tvarkaraščius, kurių turinys pasikeitė, todėl pakartotinis paleidimas nieko nedaro. Jei keičiamos strategijos atsarginė kopija kaip tik daroma, diegimas sustoja ir pasiūlo ją atšaukti arba perduoti `--force`, kad pakeitimas būtų pritaikytas nuo kito laikmačio suveikimo, nenutraukiant vykstančio darbo. Po sėkmingo diegimo `--reset-failed` išvalo įrenginio įrašus apie ankstesnius nepavykusius paleidimus. Pagal numatytuosius nustatymus ši parinktis išjungta, kad ankstesnės nesėkmės liktų matomos įspėjimų sistemai.

Diegimas palygina naujus laikmačius su esančiais įrenginyje. Jis nurodo kiekvieną originalą, kurio atsarginės kopijos būtų daromos rečiau, su ilgiausiu tarpu arba kopijų skaičiumi per savaitę, prieš pakeitimą ir po jo. Kelios atsarginės kopijos per vieną valandą skaičiuojamos kaip viena. Žmogui apie tai pranešama ir diegimas tęsiamas, o AI agentui atsisakoma. Pačiame įrenginyje su `systemctl edit` nustatytas laikas lieka galioti ir nelyginamas.


## Paleidimas, tikrinimas ir atšaukimas

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` pradeda daryti atsarginę kopiją dabar, net jei jokie laikmačiai neįdiegti. `status` parodo laikmačius, naujausius rezultatus ir po vieną eilutę kiekvienai paskirčiai bei įvardija kiekvieną saugyklą, kurios pačios atsarginių kopijų darymas sustojo. Atšaka, kurios neapima joks tvarkaraštis, nurodoma kaip neprivaloma ir nelaikoma problema. Praleiskite strategijos pavadinimą, kad veiksmas būtų atliktas su visomis.

## Didelių saugyklų neįtraukite į dažnas strategijas

Didelė, visiškai iš naujo sugeneruojama saugykla arba tokia, kurios atsarginė kopija truktų ilgiau už intervalą, turi būti savaitinėje strategijoje per `--include`, nes užsitęsus darbui praleidžiami visi per tą laiką suveikiantys laikmačiai ([Šaltosios momentinės kopijos](/lt/docs/backup-restore-cold)). Dažnai pakanka daryti tik pirminių šaltinių atsarginę kopiją.

## Vieta telkinyje ir pertrūkiai

Kiekvienas paleidimas dirba su laikina duomenų talpyklos momentine kopija, todėl duomenys lieka neprieštaringi, nors saugyklos toliau rašo. Kol paleidimas nesibaigė, ši momentinė kopija neleidžia atlaisvinti bendrų blokų, todėl trynimai ir [trim operacijos](/lt/docs/repositories-storage#reclaim-space-with-trim) atlaisvina mažiau vietos. [Duomenų saugyklos būklės ataskaita](/lt/docs/monitoring#storage-health) rodo, kiek vietos taip užlaikoma. Sustabdymas ar paleidimas iš naujo nutraukia perdavimą, o kitas paleidimas tęsia nuo jau įrašytų langelių.

## Susiję puslapiai

- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
- [Atsarginių kopijų paskirties vietos](/lt/docs/backup-destinations)
- [Atsarginių kopijų saugojimo trukmė ir vieta](/lt/docs/backup-restore-retention)
