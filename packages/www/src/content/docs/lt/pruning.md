---
title: "Išvalymas"
description: "Pašalinkite našlaičius duomenų talpyklos objektus, nežinomus saugyklų atvaizdus ir vietinės konfigūracijos likučius, kad atlaisvintumėte vietos diske ir būsena liktų suderinta."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: lt
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Išvalymas

Išvalymas pašalina būseną, kuri nebeatitinka jokio esamo ištekliaus. Dvi komandos apima dvi sritis, ir kiekvieną galima paleisti be kitos. Abi pagal numatytuosius nustatymus taiko pakeitimus, todėl pirmiausia paleiskite su `--dry-run`. Bandomasis paleidimas nieko neįrašo nei įrenginyje, nei konfigūracijoje.

| Komanda | Ką išvalo |
|---|---|
| `rdc machine prune <machine>` | Duomenų talpyklos objektus įrenginyje ir, pasirinktinai, našlaičius ar nežinomus saugyklų atvaizdus |
| `rdc config prune` | Vietinės konfigūracijos likučius: sertifikatų podėlį, pasibaigusio galiojimo archyvus, kabančias nuorodas |

Fragmentų duomenų saugykloje esančios momentinės kopijos čia neišvalomos. Serveris jas išvalo pagal [saugojimo politiką](/lt/docs/backup-restore-retention). Vietai veikiančiose saugyklose atlaisvinti naudokite [`rdc repo trim`](/lt/docs/repositories-storage#reclaim-space-with-trim).

## Įrenginio išvalymas

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Pagrindinis paleidimas išvalo tai, kas lieka po ištrintų saugyklų: tuščius prijungimo katalogus, pasenusius užrakto failus, nutrauktų atsarginių kopijų paleidimų momentines kopijas, našlaites VS Code smėliadėžes, našlaites ugniasienės grandines ir nebeaktyvių saugyklų našlaičius SSH `authorized_keys` įrašus. Vienos kategorijos atskleidžia kitas, todėl antras paleidimas pašalina tai, kas atsirado po pirmojo. Kai duomenų talpykla švari, bandomasis paleidimas baigiasi pranešimu `No orphaned resources found. Datastore is clean.`

### Saugyklų atvaizdų ištrynimas

Dvi papildomos parinktys taip pat ištrina saugyklų atvaizdus. Abi pirmiausia patikrina: įrenginyje prijungta ar veikianti saugykla įvardijama ir praleidžiama, o su `--force-delete-mounted` ištrinama ir ji.

- `--orphaned-repos` valo grubiai. Ji ištrina kiekvieną atvaizdą, kurio neįvardija nė vienas `~/.config/rediacc/` konfigūracijos failas, įskaitant kitų įrankių sukurtas atšakas.
- `--prune-unknown` valo tiksliai ir tinka įprastam valymui. Ji ištrina tik tuos atvaizdus, kurių nėra nė viename iš tų konfigūracijos failų ir kurie įrenginio būsenos veidrodyje neturi atšakos žymos.

Atvaizdas, kurį įvardija kuri nors konfigūracija, niekada neištrinamas, kaip ir atvaizdas, iš kurio kilusi konfigūracijoje įrašyta atšaka. Norėdami pašalinti tokį pirminį atvaizdą, pirmiausia ištrinkite jo atšakas: paleidimas jas įvardija. Ištrintos saugyklos atvaizdas pašalinamas tik tame įrenginyje, kuriame ji buvo ištrinta. Kitame įrenginyje jis lieka, kad ir ką sakytų `--force` ar `--grace-days`, o paleidimas įvardija komandą, kuri jį ten ištrina: `rdc repo admin orphan delete <guid>@<machine>`. Tas pats galioja, kai archyvuotame įraše nenurodyta, kur saugykla buvo ištrinta. `--force` tik užbaigia archyvuotų atvaizdų lengvatinį laikotarpį. Ji nepraleidžia jokio klausimo. Kai konfigūracija saugoma paskyrų serveryje, skaitoma ir serverio kopija, ir vietinis failas, todėl įskaitomas ir dar neįkeltas vietinis pakeitimas. Jei kurios nors konfigūracijos perskaityti nepavyksta, paleidimas atmetamas, net su `--force`, o komanda baigiasi nenuliniu kodu.

Prieš pat kiekvieną trynimą įrenginys ir visos konfigūracijos perskaitomi iš naujo. Atvaizdas, kuris tuo metu buvo prijungtas, atkurtas ar užregistruotas, praleidžiamas, o paleidimas nurodo kodėl. Kai vykdymo viduryje kurios nors konfigūracijos perskaityti nebepavyksta, paleidimas sustoja, praneša, ką ištrynė ir ką paliko, taip pat ir JSON formatu, ir baigiasi kodu 1.

Žiniatinklio konsolėje ir per `rdc serve` paleidimas skaito tik vieną konfigūraciją. Jis išvardija atvaizdus, kuriuos pati ta konfigūracija archyvavo, ir neištrina nė vieno. Norėdami juos ištrinti, paleiskite komandą su `rdc` kompiuteryje.

### Nežinomų atvaizdų trynimas su `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Saugyklos, sukurtos prieš atsirandant būsenos veidrodžiui ir nuo tada iš naujo neprijungtos, `rdc repo list -m` sąraše rodomos kaip `unknown`, kad ir kas jos būtų. Prieš ištrindami peržiūrėkite bandomojo paleidimo rezultatą.

Paleidus atšaką su `rdc repo up` įrašoma, kad tai atšaka, o `--prune-unknown` įrašytos atšakos niekada neištrina. Taip galima paleisti tik saugyklą, kurią įvardija kuri nors konfigūracija. Pradinę saugyklą apsaugo tik konfigūracija, kurią šis kompiuteris gali perskaityti. Kai sąraše esantis atvaizdas priklauso konfigūracijai kitame kompiuteryje, čia nevykdykite komandos be `--dry-run`: vykdymas gali ištrinti tą atvaizdą.

Paleidimas išvardija kiekvieno atvaizdo GUID, dydį bei amžių ir perskaitytas konfigūracijas. Kitų kompiuterių konfigūracijų tarp jų nėra, todėl sąraše gali būti atvaizdas, kurį naudoja viena iš jų.

### Pašalinkite tai, ką paliko push operacijos

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Atliekant push į kitą įrenginį, atvaizdo kopija lieka abiejuose įrenginiuose, todėl kitas push siunčia tik skirtumą. `--push-bases` išvardija šias kopijas ir nieko kito nepašalina. Pašalinama tik ta kopija, kuri tikrai yra tokia: įrenginys ar kuri nors konfigūracija turi įrašą apie tą push. Kopija, kurią kas nors atidarė kaip programėlę, lieka, kaip ir viskas, dėl ko paleidimas nėra tikras. Pirmiausia išvardijama atlaisvinama vieta ir paklausiama. Kitas šių programėlių push vieną kartą nusiunčia visą atvaizdą. Dirbtinis intelektas ir paleidimas žiniatinklio konsolėje gauna tik sąrašą. Ištrinta saugykla pasiima savo kopijas iš abiejų įrenginių ir pasako, kurios liko kuriame nors įrenginyje. Jas vėliau pašalina `--push-bases`.

## Konfigūracijos išvalymas

`rdc config prune` dirba tik su vietiniu konfigūracijos failu, be SSH. Ji išvalo tris grupes:

1. **Sertifikatų podėlio įrašus**, kurių saugyklos, įrenginio ar GUID konfigūracijoje nebėra.
2. **Pasibaigusio galiojimo archyvuotas saugyklas**, ištrintas daugiau nei prieš 90 dienų, kai kitas konfigūracijos įrašas turi tą patį disko raktą. Įrašas, kuriame yra vienintelė disko rakto kopija, lieka, kad ir koks senas būtų, o komanda jį nurodo. Naujesni įrašai rodomi su likusių dienų skaičiumi.
3. **Kabančias nuorodas**: įrenginį, susietą su nebeegzistuojančia strategija, ir strategijų filtrus, įvardijančius nebeegzistuojančią saugyklą. Saugykla, esanti atsarginių kopijų strategijos `--include` sąraše, iš jo išbraukiama tik tada, kai ji ištrinta, arba po klausimo, nes pervadinta programa netektų atsarginės kopijos. Kai naujas jos pavadinimas yra tikras, sąrašas perima jį. Paskutinis sąrašo pavadinimas visada lieka, nes tuščias sąrašas reiškia visus originalus.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Parinktis | Poveikis |
|------|--------|
| `--purge-archived` | Ištrina kiekvieną archyvuotą saugyklą su jos disko raktu, nepaisant amžiaus. Tų saugyklų atsarginių kopijų tada nebegalima atverti. Komanda išvardija kiekvieną, pažymi tas, kuriose yra vienintelės rakto kopijos, ir paprašo žmogaus įvesti įrašų skaičių. Agentams neleidžiama |
| `--orphan-repos` | Perkelia į archyvą saugyklų įrašus, nepriskirtus jokiam įrenginiui. Kiekvienas išlaiko savo disko raktą ir saugyklos paslaptis. AI tai daro tik žmogui patvirtinus. Pirmiausia paleiskite `rdc config reconcile` |
| `--gone-machine-repos` | Archyvuoja įrašus, priskirtus įrenginiui, kurio konfigūracijoje nebėra. Apima tik šią grupę |

Aktyvūs ištekliai, prisijungimo duomenys, paskyros blokas ir žinomi serveriai (known hosts) niekada neliečiami.

## Saugumas

- **Kelios konfigūracijos.** Abi parinktys skaito kiekvieną konfigūracijos failą kompiuteryje, todėl saugykla, esanti `production.json`, išlieka valant pagal `staging.json`. Pasenusi konfigūracija šios apsaugos netenka.
- **Archyvuoti įrašai.** Saugyklą, pašalintą su `--archive-config`, galima atkurti komanda `rdc repo admin archive restore <guid>`. Po 90 dienų abi išvalymo komandos įrašą ištrina, nebent jame yra vienintelė jo disko rakto kopija. Toks įrašas dingsta tik tada, kai žmogus jį negrįžtamai ištrina komanda `rdc repo admin archive purge <guid>`.
- **Lengvatinis laikotarpis atvaizdams.** Abi parinktys archyvuotos saugyklos atvaizdą įrenginyje, kuriame ji buvo ištrinta, palieka 7 dienoms, nebent nurodyta `--force`. `--grace-days` turi viršenybę prieš `defaults.pruneGraceDays`, o ši prieš 7. Numatytąją reikšmę nustatykite komanda `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Ji nesutrumpina 90 dienų. Kai kompiuterio ir įrenginio laikrodžiai skiriasi, galioja ankstesnis laikas.
- **Ištisi įrenginiai ir duomenų talpyklos.** `rdc machine deprovision` ir `rdc datastore delete` atmetamos, kol viduje yra atvaizdas, kurio neįvardija dabartinė konfigūracija, kol ten dar saugoma ištrinta programa arba kai atvaizdų nepavyksta išvardyti. `--force` to nekeičia. Įrenginys, kurio nebėra arba kuris nebeatsako, iš konfigūracijos pašalinamas su `rdc machine remove`, kuri nieko nesunaikina.

## Susiję puslapiai

- [Atsarginių kopijų saugojimo trukmė ir vieta](/lt/docs/backup-restore-retention)
- [Saugyklos](/lt/docs/repositories)
- [Atsarginės kopijos atsisiuntimas](/lt/docs/backup-download)
