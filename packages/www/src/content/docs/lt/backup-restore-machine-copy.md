---
title: "Kopijos tarp įrenginių"
description: "Išsiųskite saugyklą į kitą įrenginį, atsisiųskite ją atgal, peržiūrėkite, kas liko po siuntimo, ir perkelkite saugyklą iš vieno įrenginio į kitą."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: lt
sourceHash: "5dd0a8dd9f858783"
---

# Kopijos tarp įrenginių

`rdc repo push` ir `rdc repo pull` per SSH kopijuoja šifruotą saugyklą tarp dviejų įrenginių, jau įtrauktų į konfigūraciją. Pačiam kopijavimui nereikia nei paskyrų serverio, nei debesijos duomenų saugyklos. Abiem komandoms reikia galiojančios saugyklos licencijos, ir nemokamos licencijos pakanka ([Ko reikia kiekvienai operacijai](/lt/docs/subscription-licensing-operations)). Jei reikia grįžti į ankstesnį laiko momentą, naudokite [momentines kopijas](/lt/docs/backup-restore-snapshots).

Kiekviena komanda veikia su viena saugykla, kuri nurodoma kaip `name`, `name:tag` arba `name@machine`. Visų saugyklų iš karto nurodyti negalima.

## Siuntimas (push)

```bash
rdc repo push my-app --to server-1
```

Atvaizdas nukopijuojamas su tuo pačiu GUID, todėl tai atsarginė kopija arba perkėlimas, o ne atšaka. Jei reikia nepriklausomos kopijos, pirmiausia įvykdykite `rdc repo fork` ir išsiųskite atšaką. Pirmas siuntimas perduoda visą atvaizdą. Vėlesni siuntimai be jokių parinkčių perduoda tik pasikeitusius blokus, palyginti su išsaugotu baziniu atvaizdu. Kopija atsiranda kaip atsarginės kopijos artefaktas, o ne kaip veikianti saugykla. Saugykla ją paverskite taip:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Parinktis | Poveikis |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Paskirties vieta. Duomenų saugyklos pavadinimas atmetamas |
| `--provision <provider>` | Jei paskirties įrenginio nėra, sukurti jį per debesijos teikėją |
| `--checkpoint` | Šioje versijoje nepriimama. Programa paleidžiama iš savo disko |
| `--force` | Perrašyti esamą atsarginę kopiją |
| `--bwlimit <limit>` | Perdavimo spartos riba, pavyzdžiui, `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Aiškiai pasirinkti bazinį atvaizdą arba blokų skirtumų strategiją |

## Atsisiuntimas (pull)

```bash
rdc repo pull my-app --from server-1 --up
```

1. Jei saugykla prijungta, atjunkite ją. Komanda atsisako perrašyti prijungtą saugyklą, išskyrus katalogais pagrįstas saugyklas.
2. Įvykdykite atsisiuntimą. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` ir `--strategy` veikia kaip siunčiant.
3. Nurodykite `--up`, kad ta pačia komanda saugykla būtų prijungta ir įdiegta, arba vėliau įvykdykite `rdc repo up`.

## Ką palieka siuntimas

```bash
rdc repo list --machine server-1
```

Kopija rodoma savo pavadinimu. Antra eilutė, kurioje vietoj pavadinimo yra GUID, yra išsaugota bazė, dėl kurios kitas siuntimas perduoda tik pokyčius. `rdc backup list --machine <machine>` skaito tik suplanuotų vykdymų katalogus `hot/` ir `cold/`, todėl išsiųstos kopijos nerodo.

## Perkėlimas

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Perkėlimas vyksta dviem etapais: didžioji dalis nukopijuojama saugyklai veikiant, o skirtumui perduoti ji trumpam sustabdoma. Saugykla perkeliama, todėl po to šaltinio atvaizdai ištrinami. Norėdami juos palikti, nurodykite `--keep-source`. Siuntimas šaltinio neliečia.

| Parinktis | Poveikis |
|--------|--------|
| `--provision <provider>` | Sukurti paskirties įrenginį per teikėją, pavyzdžiui, `hetzner` ar `linode` |
| `--checkpoint` | Šioje versijoje nepriimama. Programa paleidžiama iš savo disko |
| `--skip-dns` | Neatnaujinti DNS įrašų |
| `--bwlimit`, `--delta-base`, `--strategy` | Kaip siunčiant |

## Susiję puslapiai

- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
- [Atsarginės kopijos atsisiuntimas](/lt/docs/backup-download)
- [Saugyklos](/lt/docs/repositories)
