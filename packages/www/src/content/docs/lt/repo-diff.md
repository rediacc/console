---
title: "rdc repo diff"
description: "Parodykite git stiliaus failų skirtumus tarp dviejų atšakų saugyklų, rankiniu būdu neprijungdami ir neperžiūrėdami abiejų katalogų medžių."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: lt
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

`rdc repo diff` išvardija failus, pasikeitusius tarp dviejų susijusių saugyklų: atšakos ir jos pirminės saugyklos arba bet kurių dviejų saugyklų, atšakotų nuo bendro protėvio. Komanda tik skaito. Ji vykdoma įrenginyje, o jos trukmė priklauso nuo pasikeitusių duomenų kiekio, ne nuo saugyklos dydžio, todėl 1 GB ir 100 GB saugyklos su tais pačiais pakeitimais apdorojamos per tą patį laiką.

## Kada naudoti

- Prieš suliedami pakeitimą atgal, pažiūrėkite, kuriuos failus DI agentas palietė gamybinės aplinkos atšakoje.
- Po atkūrimo įsitikinkite, kad grįžo tikėtas failų rinkinys ir niekas kitas nepasikeitė.
- Peržiūrėkite, kiek laikui bėgant nutolo ilgai naudojama atšaka.

Abi pusės turi turėti bendrą atšakos protėvį, todėl nesusijusių saugyklų palyginti negalima.

## Skirtumų peržiūra

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Pozicinis argumentas nurodo tikslą (naująją pusę). `--base` yra senoji pusė, o pagal numatytuosius nustatymus tai vietinėje konfigūracijoje įrašyta pirminė saugykla.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` reiškia pridėtą, `M` pakeistą, `D` ištrintą, o `R` pervadintą failą.

## Parinktys

| Parinktis | Aprašymas |
|---|---|
| `--base <ref>` | Saugykla, su kuria lyginama |
| `--name-only` | Po vieną kelią eilutėje, be būsenos raidės |
| `--stat` | Kiekvieno failo baitų ir blokų pokytis ir bendra suma |
| `--content [path]` | Vieno tekstinio failo suvestiniai skirtumai (unified diff). Dvejetainiams failams pranešama `Binary files differ` |
| `--fast` | Praleisti turinio patikrą. Greičiau, bet nepakeistas failas gali būti parodytas kaip pakeistas |
| `-o json` | Struktūrizuota išvestis scenarijams ir agentams |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON išvestis

Rezultatas yra standartinės JSON struktūros lauke `data` ([JSON išvesties žinynas](/lt/docs/ai-agents-json-output)): skaičiai `added`, `modified`, `deleted` ir `renamed`, `total_bytes_changed` ir masyvas `entries`. Eiga rašoma į stderr, todėl stdout lieka švarus `jq` apdorojimui.

| Įrašo laukas | Aprašymas |
|---|---|
| `status` | `A`, `M`, `D` arba `R` |
| `path`, `old_path` | Kelias tikslo pusėje. `old_path` atsiranda pervadinus |
| `type` | `file`, `dir`, `symlink` arba `other` |
| `old_size`, `size` | Dydis baitais kiekvienoje pusėje |
| `bytes_changed`, `blocks_changed` | Pasikeitusių duomenų kiekis, suapvalintas į didesnę pusę iki sveikų blokų |
| `content_changed` | Ar pasikeitė turinys, o ne tik metaduomenys |
| `mode_changed`, `uid_changed`, `gid_changed` | Metaduomenų pokyčiai; kai reikšmė true, šalia pateikiama sena ir nauja reikšmė |
| `old_target`, `new_target` | Simbolinių nuorodų tikslai, jei simbolinė nuoroda pasikeitė |

## Apribojimai

- Pervadinimas aptinkamas tik tada, kai tas pats failas išlaiko savo tapatybę. Ištrynus ir sukūrus iš naujo, rodomas ištrynimas ir pridėjimas.
- `--content` veikia tik su tekstiniais failais.
- Labai fragmentuota failų sistema pailgina vykdymą, net jei pasikeitė nedaug baitų.

## Susiję puslapiai

- [Šakojimas kaip su Git](/lt/docs/repo-branching)
- [Saugyklos](/lt/docs/repositories)
- [Git diff šifruotiems disko atvaizdams](/lt/blog/git-diff-for-encrypted-disk-images)
