---
title: Atsarginių kopijų atmintinė
description: "Trumpa rdc atsarginių kopijų, atkūrimo, saugojimo politikos, tvarkaraščių ir perkėlimo komandų atmintinė."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: lt
sourceHash: "5b16280c66b92352"
---

# Atsarginių kopijų atmintinė

Komandos momentinėms kopijoms, atkūrimui, saugojimo politikai, tvarkaraščiams ir saugyklų perkėlimui tarp įrenginių. Momentinės kopijos siunčiamos į fragmentų duomenų saugyklą (chunk store), kuriai reikia paskyrų serverio ir licencijuotos saugyklos. Paleiskite bet kurią komandą su `--help`, kad pamatytumėte visas parinktis. Bendrosios komandos yra puslapyje [RDC CLI atmintinė](/lt/docs/rdc-cheat-sheet).

## Momentinės kopijos ir atkūrimas

| Komanda | Aprašymas |
|---------|-------------|
| `rdc backup snapshot <repo>` | Įkelti momentinę kopiją: pirmą kartą viską, vėliau tik pasikeitusius duomenis |
| `rdc backup snapshot <repo> --dry-run` | Parodyti, kas būtų įkelta |
| `rdc backup manifests <repo> -o json` | Išvardyti saugomas momentines kopijas su jų saugykla ir įrenginiu |
| `rdc backup browse <repo>` | Išvardyti saugyklos failus |
| `rdc backup verify <repo>` | Patikrinti atsarginę kopiją pagal fragmentų duomenų saugyklą |
| `rdc backup usage` | Saugomi baitai, palyginti su kvota |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Atkurti momentinę kopiją nauju pavadinimu ir ją paleisti |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Ištrinti vieną momentinę kopiją; jos duomenys atlaisvinami per kitą šiukšlių surinkimą |

## Saugojimo politika

| Komanda | Aprašymas |
|---------|-------------|
| `rdc backup retention <repo>` | Parodyti saugyklos linijai taikomą politiką |
| `rdc backup retention preview <repo>` | Parodyti, kas būtų ištrinta per artimiausią valymą |
| `rdc backup retention set <repo> --keep-daily 7` | Nustatyti politiką; `--stream <id>` ją apriboja vienu srautu |
| `rdc backup retention clear <repo>` | Pašalinti politiką, kad būtų saugomos visos momentinės kopijos |

## Strategijos ir tvarkaraščiai

Strategija susieja paskirties vietą, tvarkaraštį ir režimą. `backup schedule` susietas strategijas įdiegia įrenginyje kaip laikmačius.

| Komanda | Aprašymas |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Sukurti arba atnaujinti strategiją |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Peržiūrėti arba ištrinti strategijas |
| `rdc backup schedule -m <machine>` | Įdiegti strategijas; `--dry-run` parodo laikmačius iš anksto |
| `rdc backup run [<name>] -m <machine>` | Paleisti strategijas dabar |
| `rdc backup status [<name>] -m <machine>` | Laikmačių būsena, naujausi rezultatai ir saugyklos, kurių atsarginių kopijų darymas sustojo |
| `rdc backup cancel [<name>] -m <machine>` | Atšaukti šiuo metu daromas atsargines kopijas |

## Saugyklų perkėlimas tarp įrenginių

| Komanda | Aprašymas |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Nukopijuoti į kitą įrenginį kaip atsarginės kopijos artefaktą |
| `rdc repo pull <repo>@<machine> --from <machine>` | Atsisiųsti saugyklą iš kito įrenginio; `--up` ją paleidžia |
| `rdc repo migrate <repo> --to <machine>` | Perkelti saugyklą ir atnaujinti DNS |
| `--checkpoint` | Šioje versijoje nepriimama. Programa paleidžiama iš savo disko |
| `--provision <provider>` | Sukurti paskirties įrenginį pas debesijos teikėją |
| `--bwlimit <limit>` | Apriboti perdavimo pralaidumą, pavyzdžiui, `10M` |
| `--skip-dns` | Su migrate: nekeisti DNS |

Su push nukopijuota kopija yra atsarginės kopijos artefaktas. Paleiskite ją su `rdc backup restore`.

## Susiję puslapiai

- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
- [Atsarginių kopijų paskirties vietos](/lt/docs/backup-destinations)
- [RDC CLI atmintinė](/lt/docs/rdc-cheat-sheet)
