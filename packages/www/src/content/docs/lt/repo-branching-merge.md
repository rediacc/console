---
title: "Įrašų suliejimas ir sutvarkymas"
description: "Sujunkite vieną atšaką ar įrašą su kita nekeisdami veikiančios saugyklos, tada surinkite nepasiekiamus įrašus ir patikrinkite nuorodas."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: lt
sourceHash: "825a40ffd0b50bf9"
---

# Įrašų suliejimas ir sutvarkymas

`rdc repo merge` įtraukia šaltinio įrašą (commit) arba atšaką į tikslinę darbinę atšaką. Rezultatas sukuriamas kopijoje, kuri tik tada pakeičia tikslą, todėl nutrauktas suliejimas palieka pradinį tikslą nepaliestą. `rdc repo gc` ir `rdc repo admin fsck` palaiko tvarką įrašų saugojimo vietoje. Apie įrašų ir šakų modelį skaitykite puslapyje [Šakojimas kaip su Git](/lt/docs/repo-branching).

## Suliejimas

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Parinktis | Aprašymas |
|---|---|
| `--from <source>` | Šaltinio įrašas arba atšaka. Privaloma |
| `--force` | Pirmiausia sustabdyti prijungtą ar veikiantį tikslą, tada sulieti. Be šios parinkties toks tikslas atmetamas |
| `--resolve <ours\|theirs>` | Trišalis suliejimas po failą. Jei failas pakeistas abiejose pusėse, paliekama tikslo versija (`ours`) arba imama šaltinio versija (`theirs`) |
| `--base <guid>` | Bendras protėvis trišaliam suliejimui. Pagal numatytuosius nustatymus tai šaltinio įrašo tėvinis įrašas arba dabartinis tikslo įrašas |

Be `--resolve` suliejimas paima visą šaltinio atvaizdą, todėl tikslas tampa toks pat kaip šaltinis. Su `--resolve` tik vienoje pusėje pakeisti failai paimami iš tos pusės, o abiejose pusėse pakeisti failai tvarkomi pagal parinktį. Konfliktuojantys keliai išvardijami:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Konfliktai sprendžiami ištisais failais. Nesukuriama nei eilučių lygio fragmentų, nei konfliktų žymeklių.

## Nepasiekiamų įrašų surinkimas

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Įrašas pasiekiamas, kai į jį per tėvinių įrašų grandinę veda šakos viršūnė arba `HEAD`. `gc` išvardija įrenginyje esančius įrašus, kurių nepasiekia jokia nuoroda, ir ištrina juos tik su `--apply`. Prijungtas įrašas ar darbinė atšaka niekada nesurenkami. Taip pat nesurenkami seni duomenys, kuriuos pakeitė pavertimas pagrindine (promote): `gc` šiuos `pre-promote-` elementus išvardija atskirai, o nebereikalingą elementą ištrina komanda `rdc repo delete <name>:pre-promote-<date>`. Dalį po dvitaškio visada įrašykite: be jos pavadinimas reiškia pačią programą. Tada komanda atmetama, kol konfigūracijoje yra šios programos atšaka, o kitu atveju ji ištrina programą.

## Nuorodų tikrinimas

```bash
rdc repo admin fsck -m server-1
```

`fsck` tik skaito. Ji praneša apie kabančias nuorodas (šaka arba `HEAD`, rodanti į įrašą, kurio įrenginyje nėra) ir našlaičius įrašus (įrašus, kurių nepasiekia jokia nuoroda). Norėdami ištrinti našlaičius įrašus, pirmiausia pažiūrėkite komandos `rdc repo gc -m server-1` peržiūrą, tada pridėkite `--apply`.

## Susiję puslapiai

- [Šakojimas kaip su Git](/lt/docs/repo-branching)
- [rdc repo diff](/lt/docs/repo-diff)
