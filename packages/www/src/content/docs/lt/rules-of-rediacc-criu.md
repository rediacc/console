---
title: "Perkėlimo veikiant taisyklės"
description: "Pažymėkite konteinerius kontroliniams taškams ir atkūrimui ir kurkite programas, kurios veikia ir po atkūrimo."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: lt
sourceHash: "2ad4f41271fe5115"
---

# Perkėlimo veikiant taisyklės

Kontrolinių taškų mechanizmas (CRIU) išsaugo veikiančių konteinerių atminties būseną, kad jie tęstų darbą nuo ten, kur sustojo, tame pačiame ar kitame įrenginyje. Jis įjungiamas atskirai kiekvienam konteineriui, o programos turi atlaikyti atkūrimo sukeliamus ryšių nutrūkimus.

## Įjungimas žyma

Pridėkite `rediacc.checkpoint=true` kiekvienam konteineriui, kurio procesų būseną reikia išsaugoti. Konteineriai be šios žymos, pavyzdžiui, duomenų bazės ir podėliai, paleidžiami iš naujo ir atsikuria savo priemonėmis (išankstinio įrašymo žurnalu arba failu, į kurį tik pridedama įrašų). CRIU įdiegia `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

CRIU galimybių (capabilities) nenustatykite rankiniu būdu. `renet compose` pažymėtam konteineriui prideda tik būtiniausia: nedidelį papildomų galimybių rinkinį, išjungtą AppArmor apribojimą ir serverio naudotojų vardų sritį. Konteineriams be žymos lieka griežtesnės numatytosios nuostatos. Numatytasis Docker seccomp profilis lieka galioti.

## Kontrolinių taškų eigos

| Komanda | Poveikis |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Prieš sustabdant išsaugo procesų būseną. Kitas `repo up` ją atkuria. Tai pagrindinė eiga tame pačiame įrenginyje. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Užfiksuoja pažymėtų konteinerių atminties ir disko būseną ir perduoda tomą. Atkurkite paskirties įrenginyje. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Nuklonuoja veikiančios pirminės saugyklos būseną į atšaką. Atšakos `repo up` ją atkuria, kol pirminė saugykla tebeveikia. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Perkelia saugyklą kartu su procesų būsena. |
| `rdc repo up <repo> --skip-checkpoint` | Nepaiso išsaugotos būsenos ir paleidžia iš naujo. |

`repo up` kontrolinio taško duomenis, jei jų yra, atkuria automatiškai. Atkuriant laikomasi compose `depends_on`: pirmiausia paleidžiamos duomenų bazės ir palaukiama, kol jos taps sveikos, tada atkuriami pažymėti programų konteineriai.

Atkurti procesai, turintys pirminės saugyklos adresus, pasiekia pačios atšakos paslaugas, todėl naudoja atšakos, o ne pirminės saugyklos duomenis.

## Kaip kurti programas, kurios veikia ir po atkūrimo

- **Po atkūrimo TCP ryšiai nebegalioja.** Nė viena palaikoma eiga neišsaugo užmegztų ryšių, todėl kiekvienas nuolatinis ryšys (duomenų bazių telkiniai, websocket ryšiai, eilės) turi apdoroti `ECONNRESET` ir prisijungti iš naujo.
- Naudokite ryšių telkinių bibliotekas, kurios automatiškai prisijungia iš naujo.
- Pridėkite apsaugą nuo bibliotekų viduje kylančių negaliojančio lizdo klaidų, pavyzdžiui, `uncaughtException` doroklę Node.js programoje.
- Paleidimo iš naujo politikų nekeiskite. Jos valdomos automatiškai.
- Prie kitų paslaugų junkitės pagal paslaugos pavadinimą, o ne pagal Docker DNS vardus.

[Heartbeat šablonas](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) yra pavyzdinis įgyvendinimas.

## Susiję puslapiai

- [Rediacc taisyklės](/lt/docs/rules-of-rediacc)
- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
- [Saugyklos](/lt/docs/repositories)
- [Perkėlimo veikiant pamoka](/lt/docs/tutorial-live-migration)
