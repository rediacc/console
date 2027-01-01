---
title: "Atsarginių kopijų saugojimo trukmė ir vieta"
description: "Nurodykite, kiek momentinių kopijų istorijos saugoti, atidėkite naikinamuosius prašymus ir peržiūrėkite naudojamą bei laukiančią vietą."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: lt
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Atsarginių kopijų saugojimo trukmė ir vieta

Saugojimo politiką fragmentų duomenų saugykloje vykdo serveris, todėl kliento pusėje nieko valyti nereikia. Politika priklauso saugyklos giminei: saugykla ir jos atšakos turi bendrą istoriją, o pavadinimui nustatyta politika apima visą šeimą. Kiekvienas atsarginių kopijų srautas (viena saugykla viename įrenginyje) taip pat apsaugotas atskirai, todėl saugojimo politika niekada nepašalina naujausių srauto momentinių kopijų ar dabartinio jo atskaitos taško, o atšaka, valydama savo istoriją, negali išnaudoti kito srauto minimumo.

Jei taisyklė nenurodyta, taikoma numatytoji serverio arba plano taisyklė.

## Taisyklės nustatymas

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Galiojančią taisyklę ir jos kilmę sužinokite su `rdc backup retention my-app`. Nenurodžius pavadinimo, komanda išvardija tik nustatytas taisykles, o programa ir jos atšakos rodomos vienoje eilutėje.
2. Įvykdykite `preview`, kad pamatytumėte, ką ištrintų kitas valymas ir kiek vietos jis atlaisvintų. Niekas neištrinama.
3. Įvykdykite `set` su bent viena sąlyga. `set` pakeičia visas sąlygas, todėl kaskart nurodykite visą taisyklę, o `set` be sąlygų atmetamas.
4. Įvykdykite `clear`, kad grįžtumėte prie numatytosios taisyklės. Tada taikoma numatytoji taisyklė, ir pagal ją senesnės atsarginės kopijos taip pat ištrinamos. Jei nustatytas atidėto trynimo langotarpis, pakeitimas gali įsigalioti vėliau.

| Sąlyga | Saugoma |
|------|-------|
| `--keep-last <n>` | Naujausios momentinės kopijos |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Naujausia kiekvieno iš tiek laikotarpių momentinė kopija |
| `--keep-within <duration>` | Visos momentinės kopijos, patenkančios į šį laiko tarpą nuo naujausios srauto kopijos, pavyzdžiui, `24h` |
| `--stream <id>` | Taisyklė taikoma vienam srautui |

Strategija gali nustatyti savo saugyklų taisyklę: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, o `--retention none` ją pašalina. Ji taikoma programoms, kurias apima pati strategija. Strategija, apimanti tik atšaką, jokios taisyklės nenustato, nes atšaka turi bendrą istoriją su savo programa. Dėl tos pačios priežasties programos taisyklė pašalina ir senas jos atšakų atsargines kopijas.

Kai tą pačią programą apima dvi strategijos su skirtingomis taisyklėmis, neišsiunčiama nė viena iš tų taisyklių, o `rdc backup schedule` nurodo abi strategijas. Nustatykite joms tą patį `--retention`, vienoje iš jų programos neįtraukite arba nustatykite taisyklę pačiai programai su `retention set`. Jau galiojanti taisyklė iki tol išlieka, o `rdc backup retention clear my-app` grąžina numatytąją taisyklę.

Naujausios patikrą išlaikiusios momentinės kopijos taip pat apsaugotos, žr. [Atsarginių kopijų patikra ir taisymas](/lt/docs/backup-restore-verify).

Viena momentinė kopija pašalinama su `rdc backup snapshots delete my-app <snapshot-id>`. Tik jos naudoti duomenys pašalinami praėjus 7 dienoms po [trynimo atidėjimo](#delayed-destruction). Ištrinti atšakos momentinę kopiją nurodant jos programos pavadinimą neleidžiama, todėl nurodykite atšaką, pavyzdžiui, `my-app:test`. Kai momentinės kopijos saugyklos nebėra konfigūracijoje, tokią momentinę kopiją ištrina žmogus terminale, įvesdamas momentinės kopijos ID.

## Ištrynus saugyklą

| Kas ištrinta | Jos atsarginės kopijos debesyje |
|---------|-------------------|
| Programa, kurią ištrina žmogus ir patvirtina prieigos raktu | Jos lieka, kokios yra, kol praeis 7 dienos nuo tada, kai įrenginys atlaisvina diską, arba kol baigsis [trynimo atidėjimas](#delayed-destruction), jei tai įvyksta vėliau. Tada tik 3 naujausios kiekvieno srauto kopijos saugomos 90 dienų ir po to nustoja galioti |
| Programa, kurią ištrina skriptas ar DI arba kuri ištrinama be tokio patvirtinimo | Jos lieka ir įskaičiuojamos į plano kvotą, kol jas ištrina žmogus |
| Programa, ištrinta su `rdc repo delete my-app --now --purge-backups` | Visos jos ištrinamos, kai atidėjimas baigiasi, taip pat ir jos atšakų kopijos. Tai gali padaryti tik žmogus. Skripte programa ištrinama, jos atsarginės kopijos lieka, o komanda baigiasi klaida, kurioje nurodoma komanda joms ištrinti |
| Atšaka | Jos lieka ir įskaičiuojamos į plano kvotą, kol jas ištrina žmogus arba pašalina programos saugojimo politika |

Įrenginys saugo programos diską bent 7 dienas, o su `--now` visai nesaugo.

Ištrintos atšakos momentinės kopijos saugomos kartu su jos programos kopijomis. Žmogus jas ištrina po vieną, kaip aprašyta aukščiau. `rdc backup purge my-app` ištrina jas visas kartu su visomis programos atsarginėmis kopijomis, kai baigiasi trynimo atidėjimas.

### Programa jau ištrinta

Ištrynus su `--now`, `rdc backup purge my-app` vis dar veikia. Po bet kokio kito ištrynimo programos pavadinimo konfigūracijoje nebėra, todėl jos atsarginės kopijos ištrinamos pagal jos ID:

```bash
rdc backup purge --lineage <id>
```

1. Paimkite komandą su ID iš ištrynimo komandos išvesties arba įvykdykite `rdc backup purge my-app`, kuri ją nurodo. `rdc backup usage` taip pat išvardija ID.
2. Kai komanda paprašys, įveskite ID dar kartą.
3. Norėdami tai atšaukti, kol atidėjimas nesibaigė, įvykdykite tą pačią komandą su `--cancel`.

Kai programos atšakos dar yra konfigūracijoje, ištrinamos ir jų atsarginės kopijos, o tai gali padaryti tik žmogus terminale. Ir be atsarginių kopijų programą dar galima susigrąžinti su `rdc repo undelete`, kol jos įrenginys saugo diską.

## Atidėtas naikinimas

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Nustačius `D` dienų langą (nuo 0 iki 30, pagal numatytuosius nustatymus 7), momentinės kopijos ištrynimas, saugyklos kopijų išvalymas (`rdc backup purge`) ir saugojimo politikos pakeitimas, po kurio saugoma mažiau, laukia `D` dienų, ir iki tol juos galima atšaukti su `undelete` arba `purge --cancel`. Ištrintą momentinę kopiją laukimo metu vis dar galima atkurti, o savininkas ir administratoriai informuojami iš karto. Pakeitimas, po kurio saugoma daugiau, taikomas nedelsiant. Išvalymas ištrina duomenis, kai langas baigiasi. Po momentinės kopijos ištrynimo arba pakeitimo, po kurio saugoma mažiau, duomenys pašalinami praėjus `D + 7` dienoms po prašymo.

Ribos: langą užtikrina paskyrų serveris, o ne objektų duomenų saugykla, todėl tai nėra WORM duomenų saugykla. Ji neapsaugo nuo savininko ar administratoriaus, kuris išlaukia šį laiką, ir nuo pačios duomenų saugyklos praradimo, kai paskirties vieta tik viena.

## Naudojama ir laukianti vieta

`rdc backup usage` pateikia du skaičius. Naudojama vieta (live) yra tai, ką galima atkurti iš saugomų momentinių kopijų, ir tik ji įskaitoma į plano kvotą. Laukianti vieta (waiting) yra duomenys, kurių neberodo jokia saugoma momentinė kopija: prieš ištrinant jie dar 7 dienas laikomi lengvatiniu laikotarpiu ir neapmokestinami.

Laukianti vieta ribojama dviguba plano kvota. Viršijus šią ribą, srautui, kuris duomenis įrašė mažiau nei prieš 60 minučių, naujas įkėlimas atmetamas, kol laukiantys duomenys sumažėja, o toks vykdymas nepasiekia [apsaugos tikslo](/lt/docs/backup-restore-critical). Kas valandą ar rečiau vykdomas srautas niekada neatmetamas. `rdc backup reconcile --check` palygina saugomų baitų apskaitą su duomenų saugykla ir, radęs skirtumą, baigiasi kodu 1.

## Susiję puslapiai

- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
- [Išvalymas](/lt/docs/pruning)
- [Atsarginių kopijų paskirties vietos](/lt/docs/backup-destinations)
