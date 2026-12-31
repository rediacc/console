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
sourceHash: "a0edcb303573dd26"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Kopijos tarp įrenginių

`rdc repo push` ir `rdc repo pull` per SSH kopijuoja šifruotą saugyklą tarp dviejų įrenginių, jau įtrauktų į konfigūraciją. Pačiam kopijavimui nereikia nei paskyrų serverio, nei debesijos duomenų saugyklos. Abiem komandoms reikia galiojančios saugyklos licencijos, ir nemokamos licencijos pakanka ([Ko reikia kiekvienai operacijai](/lt/docs/subscription-licensing-operations)). Jei reikia grįžti į ankstesnį laiko momentą, naudokite [momentines kopijas](/lt/docs/backup-restore-snapshots).

Kiekviena komanda veikia su viena saugykla, kuri nurodoma kaip `name`, `name:tag` arba `name@machine`. Visų saugyklų iš karto nurodyti negalima.

## Atšaka kitame įrenginyje

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Taip sukuriama laikina atšaka ir išsiunčiama į `server-1`. Tada laikina atšaka pašalinama iš pirmojo įrenginio, o kopija paleidžiama antrajame. Konfigūracijoje ji įrašoma kaip `my-app-server-1:staging`. Be `--up` kopija nepaleidžiama.

- Originalas veikia toliau ir nekeičiamas.
- Perkeliami visi programos duomenys, taip pat ir išsaugoti slaptažodžiai. Perkeliami ir išteklių apribojimai.
- Jei vykdymas nutrūko, įvykdykite tą pačią komandą dar kartą. Ji tęs nuo tos vietos, kur sustojo.

Jei `server-1` neturi domeno, kopija neturi viešo adreso. Norėdami suteikti adresą:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Siuntimas (push)

```bash
rdc repo push my-app --to server-1
```

Atvaizdas nukopijuojamas su tuo pačiu GUID, todėl tai atsarginė kopija arba perkėlimas, o ne atšaka. Jei reikia nepriklausomos kopijos, [sukurkite atšaką kitame įrenginyje](#a-fork-on-another-machine). Pirmas siuntimas perduoda visą atvaizdą. Vėlesni siuntimai be jokių parinkčių perduoda tik pasikeitusius blokus, palyginti su išsaugotu baziniu atvaizdu. Kopija atsiranda kaip atsarginės kopijos artefaktas, o ne kaip veikianti saugykla. Saugykla ją paverskite taip:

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

1. Jei saugykla prijungta, atjunkite ją. Atsisiuntimas atsisako pakeisti naudojamą saugyklą, įskaitant katalogu pagrįstą.
2. Įvykdykite atsisiuntimą. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` ir `--strategy` veikia kaip siunčiant.
3. Nurodykite `--up`, kad ta pačia komanda saugykla būtų prijungta ir įdiegta, arba vėliau įvykdykite `rdc repo up`.

## Kai kopija paskirties vietoje gali būti naujesnė

Siunčiant (push) ar atsisiunčiant (pull) kopija paskirties vietoje pakeičiama tik tada, kai ji yra ankstesnė to, kas perduodama, būsena. Kiekvienas įprastas atnaujinimas yra būtent toks, ir nieko neklausiama.

| Kopija paskirties vietoje | Kas vyksta |
|-----------------------------|--------------|
| Tokia, kokią ten paliko ankstesnis perdavimas iš šios vietos | Pakeičiama |
| Nuo to laiko buvo ten naudota arba į jos vietą padėta kas nors kita | Perdavimas atmetamas dar nieko neišsiuntus, net ir su `--force` |
| Niekas neįrodo, kuri yra senesnė | Atidedama į šalį, o perdavimas tęsiamas |

Perdavimo rezultate įvardijama į šalį atidėta kopija, nurodant jos dydį ir paskutinį įrašymą. Ji lieka tol, kol ją ištrina žmogus. Apie ją praneša `rdc machine health`, taip pat ir apie atmestus perdavimus, grąžindama išėjimo kodą 1, kol kas nors priima sprendimą. Kopiją laikančiame įrenginyje ši komanda parodo kiekvieną tokią kopiją su komandomis, kurios ją grąžina arba ištrina:

```bash
sudo renet repository put-aside --list
```

Pirmas perdavimas po atnaujinimo gali vieną kartą atidėti kopiją į šalį, nes joks ankstesnis nepaliko įrašo. Kiekvienai saugyklai laikoma viena tokia kopija. Kai kyla abejonių dėl antros, perdavimas atmetamas.

Rezervinės kopijos (standby) paleidimas laikomas jos naudojimu, todėl kitas siuntimas į ją atmetamas. Norėdami išbandyti rezervinę kopiją, sukurkite ten jos atšaką ir paleiskite atšaką.

Įrašymas vertinamas pagal jo laiką. rdc nepastebi įrašymo, kuris katalogu pagrįstos saugyklos failui grąžina tikslų senąjį jo laiką, o tai gali padaryti `rsync --inplace -t` ar VeraCrypt konteineris.

Atsisiuntimas iš anksto netikrina laisvos vietos. Atsisiunčiančiame įrenginyje jam gali prireikti tiek vietos, kiek užima saugykla. Kai diskas prisipildo, atsisiuntimas nepavyksta, tai, kas buvo atsisiųsta, pašalinama, o ten esanti kopija lieka tokia, kokia buvo.

Tai nusprendžia perdavimą pradedanti rdc, todėl kiekvienam kompiuteriui ir kiekvienai siunčiančiai užduočiai reikia naujausios rdc.

## Ką palieka siuntimas

```bash
rdc repo list --machine server-1
```

Kopija rodoma savo pavadinimu. Antra eilutė, kurioje vietoj pavadinimo yra GUID, yra išsaugota bazė, dėl kurios kitas siuntimas perduoda tik pokyčius. `rdc backup list --machine <machine>` skaito tik suplanuotų vykdymų katalogus `hot/` ir `cold/`, todėl išsiųstos kopijos nerodo.

## Perkėlimas

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Perkėlimas vyksta dviem etapais: didžioji dalis nukopijuojama saugyklai veikiant, o skirtumui perduoti ji trumpam sustabdoma. Saugykla perkeliama: po to sename įrenginyje niekas nebeveikia. Jos diskas ten saugomas bent 7 dienas, o su `--keep-source` tol, kol jį ištrina žmogus. Žr. [senąjį diską](/lt/docs/repositories-migrate#the-old-disk). Siuntimas šaltinio neliečia.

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
