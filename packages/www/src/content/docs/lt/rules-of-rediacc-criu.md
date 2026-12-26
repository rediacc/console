---
title: "Perkėlimo veikiant taisyklės"
description: "Ką rdc šioje versijoje daro su --checkpoint ir --skip-checkpoint ir ko šiai parinkčiai reikėjo iki šiol."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: lt
sourceHash: "9bf150bef905c00f"
---

# Perkėlimo veikiant taisyklės

> Parinktis `--checkpoint` šioje versijoje nepriimama. Programa paleidžiama iš savo disko. Šiame puslapyje aprašyta, kas vėlesnėje versijoje galbūt sugrįš.

| Komanda | Poveikis |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Šioje versijoje atmetama. Programa paleidžiama iš savo disko. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Šioje versijoje atmetama. Programa paleidžiama iš savo disko. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Šioje versijoje atmetama. Programa paleidžiama iš savo disko. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Šioje versijoje atmetama. Programa paleidžiama iš savo disko. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Šioje versijoje atmetama. Programa paleidžiama iš savo disko. |
| `rdc repo up <repo> --skip-checkpoint` | Šioje versijoje neturi poveikio: programa visada paleidžiama iš savo disko. |

## Vėlesnėje versijoje

Ši parinktis vėlesnėje versijoje galbūt sugrįš. Štai ko jai reikėjo iki šiol.

Kontrolinių taškų mechanizmas (CRIU) išsaugo veikiančių konteinerių atminties būseną, kad jie tęstų darbą nuo ten, kur sustojo, tame pačiame ar kitame įrenginyje. Jis įjungiamas atskirai kiekvienam konteineriui, o programos turi atlaikyti atkūrimo sukeliamus ryšių nutrūkimus.

### Įjungimas žyma

Pridėkite `rediacc.checkpoint=true` kiekvienam konteineriui, kurio procesų būseną reikia išsaugoti. Konteineriai be šios žymos, pavyzdžiui, duomenų bazės ir podėliai, paleidžiami iš naujo ir atsikuria savo priemonėmis (išankstinio įrašymo žurnalu arba failu, į kurį tik pridedama įrašų). CRIU įdiegia `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

CRIU galimybių (capabilities) nenustatykite rankiniu būdu. `renet compose` pažymėtam konteineriui prideda tik būtiniausia: nedidelį papildomų galimybių rinkinį, išjungtą AppArmor apribojimą ir serverio naudotojų vardų sritį. Konteineriams be žymos lieka griežtesnės numatytosios nuostatos. Numatytasis Docker seccomp profilis lieka galioti.

### Kontrolinių taškų eigos

`repo up` kontrolinio taško duomenis, jei jų yra, atkuria automatiškai. Atminties atvaizdas atkuriamas tik tada, kai nuo jo užfiksavimo diske niekas neveikė. Kitaip programa paleidžiama iš savo disko, ir rdc apie tai praneša. Atkuriant laikomasi compose `depends_on`: pirmiausia paleidžiamos duomenų bazės ir palaukiama, kol jos taps sveikos, tada atkuriami pažymėti programų konteineriai.

Atkurti procesai, turintys pirminės saugyklos adresus, pasiekia pačios atšakos paslaugas, todėl naudoja atšakos, o ne pirminės saugyklos duomenis.

### Kaip kurti programas, kurios veikia ir po atkūrimo

- **Po atkūrimo TCP ryšiai nebegalioja.** Nė viena palaikoma eiga neišsaugo užmegztų ryšių, todėl kiekvienas nuolatinis ryšys (duomenų bazių telkiniai, websocket ryšiai, eilės) turi apdoroti `ECONNRESET` ir prisijungti iš naujo.
- Naudokite ryšių telkinių bibliotekas, kurios automatiškai prisijungia iš naujo.
- Pridėkite apsaugą nuo bibliotekų viduje kylančių negaliojančio lizdo klaidų, pavyzdžiui, `uncaughtException` doroklę Node.js programoje.
- Paleidimo iš naujo politikų nekeiskite. Jos valdomos automatiškai.
- Prie kitų paslaugų junkitės pagal paslaugos pavadinimą, o ne pagal Docker DNS vardus.

[Heartbeat šablonas](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) yra pavyzdinis įgyvendinimas.

### Kontrolinių taškų ir atkūrimo iš jų ribos

Kontroliniams taškams taikomi šie apribojimai:

- **Branduolys.** Linux 6.1 ar naujesnis abiejuose įrenginiuose.
- **Pagrindinio kompiuterio tinklas.** Konteinerių su pasirinktinėmis tinklo konfigūracijomis kontrolinio taško padaryti negalima.
- **Atmintis.** Kontrolinis taškas yra tokio dydžio, kiek proceso rezidentinės atminties. Procesas, podėlyje laikantis 4 GB, sukuria 4 GB kontrolinį tašką.
- **Veikiančios saugyklos atšaka tame pačiame įrenginyje.** `rdc repo fork <name> --tag <tag> --checkpoint`, o po jos `rdc repo up`, veikia ir pirminės saugyklos nesustabdžius. Atkurti procesai nukreipiami iš pirminės saugyklos adresų į pačios atšakos adresus, o pirmas pakartotinis atkurto TCP ryšio panaudojimas vis tiek nepavyksta.

## Susiję puslapiai

- [Rediacc taisyklės](/lt/docs/rules-of-rediacc)
- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
- [Saugyklos](/lt/docs/repositories)
- [Perkėlimo veikiant pamoka](/lt/docs/tutorial-live-migration)
