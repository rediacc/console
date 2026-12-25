---
title: "Atsarginių kopijų momentinės kopijos"
description: "Kaip veikia momentinės kopijos fragmentų duomenų saugykloje, kiek jos užima kvotos ir ko jos nežada."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: lt
sourceHash: "0d7c86a79b40bf93"
---

# Atsarginių kopijų momentinės kopijos

Momentinė kopija yra visa užšifruota saugyklos kopija tam tikru laiko momentu. Duomenys, kurie kopijų duomenų saugykloje jau yra, niekada neįkeliami antrą kartą. Iš to išplaukia toliau išvardytos savybės.

## Savybės

- **Kainuoja tik pakeitimai.** Pirmas paleidimas įkelia visus įrašytus duomenis. Vėlesni įkelia tik pasikeitusius duomenis, kurių duomenų saugykloje dar nėra.
- **Vienodi duomenys saugomi vieną kartą.** Momentinės kopijos dalijasi nepakitusiais duomenimis, kaip ir saugykla bei jos [atšakos](/lt/docs/tutorial-forking).
- **Atkūrimas senstant nelėtėja.** Kiekviena momentinė kopija atkuriama tiesiogiai, be pokyčių grandinės atkūrimo. Niekada neįrašyta vieta lieka tuščia, todėl atkūrimas užima tik tiek vietos diske, kiek reikia duomenims.
- **Kiekviena momentinė kopija savarankiška.** Nereikia laikyti pilnos atsarginės kopijos, ir joks sugadintas pokytis nepadaro vėlesnių netinkamų.
- **Tikrinant kiekviena saugoma dalis palyginama su jos kontroline suma.** Žr. [Patikra ir taisymas](/lt/docs/backup-restore-verify).
- **Nutrauktas paleidimas tęsiamas.** Jau nusiųsti duomenys antrą kartą nesiunčiami.

## Komandos

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Parinktis | Poveikis |
|--------|--------|
| `--dry-run` | Tik planas. Vis tiek reikia licencijos ir paskyrų serverio |
| `--cold` | Sustabdo konteinerius užfiksavimo metu. Žr. [Šaltosios momentinės kopijos](/lt/docs/backup-restore-cold). Negalima derinti su `--dry-run` |
| `--reseed` | Nepasitiki vietiniu atskaitos tašku ir įkelia visą inventorių. Kvota skaičiuojama iš naujo |
| `--accept-identity-change` | Priima atvaizdą kaip naują atskaitą, kai pasikeičia saugyklos šifravimo tapatybė arba saugykla sumažėja. Suplanuotas paleidimas jos niekada nenaudoja |
| `--bwlimit <rate>` | Įkėlimo greičio riba, pagal numatytuosius nustatymus neribota |
| `--read-bwlimit <rate>` | Atvaizdo skaitymo iš disko riba (numatytoji `50M`, `0` = neribota) |
| `--parallelism <n>` | Vienu metu įkeliami fragmentai (numatytoji 4) |
| `--hash-parallelism <n>` | Maišų skaičiavimo gijos (numatytoji 1, `0` = po vieną kiekvienam CPU, iki 16) |
| `--cpu-limit <percent>` | CPU viršutinė riba, 1-100 (numatytoji 50) |

## Kaina

Į kvotą įskaičiuojami fiziškai unikalūs saugomi baitai po deduplikacijos, todėl trisdešimt lėtai besikeičiančios saugyklos momentinių kopijų kainuoja beveik tiek, kiek viena. `rdc backup usage` rodo saugomus baitus ir kvotą. Planų apimtys nurodytos [kainų puslapyje](/lt/pricing). Įrenginys su nemokama licencija neturi Rediacc debesijos atsarginių kopijų, ir atsarginių kopijų komandos jį atmeta su pranešimu pereiti į aukštesnį planą.

## Ko momentinė kopija nežada

- **Po vieną saugyklą.** Dvi viena nuo kitos priklausomos saugyklos neužfiksuojamos kaip suderinta pora.
- **Tai nėra nuolatinis replikavimas.** Po paskutinės momentinės kopijos įrašyti duomenys gali būti prarasti.
- **Tai nėra sertifikuotas WORM.** Langelius galima tik sukurti, bet ne perrašyti, įrenginio leidimas neleidžia trinti, o trinama serverio pusėje pagal saugojimo politiką. Tai neleidžia užvaldytam įrenginiui sunaikinti savo atsarginių kopijų, bet tai nėra atitikties sertifikavimas.

## Susiję puslapiai

- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
- [Atsarginių kopijų paskirties vietos](/lt/docs/backup-destinations)
- [Atsarginių kopijų saugojimo trukmė ir vieta](/lt/docs/backup-restore-retention)
