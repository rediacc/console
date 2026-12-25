---
title: "Perkėlimo vadovas"
description: "Perkelkite esamą projektą su failais, Docker paslaugomis ir duomenų bazėmis į šifruotą Rediacc saugyklą."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: lt
sourceHash: "4501bb7c04b05623"
---

# Perkėlimo vadovas

Esamas projektas, veikiantis įprastame serveryje ar programuotojo kompiuteryje, į šifruotą saugyklą perkeliamas šešiais žingsniais: sukurti saugyklą, įkelti failus, sutvarkyti nuosavybę, pridėti Rediaccfile, pritaikyti compose failą ir paleisti paslaugas. Prieš pradedant reikia įdiegtos [rdc CLI](/lt/docs/installation) ir įrenginio, kuriam atlikta [įrenginio sąranka](/lt/docs/setup).

Saugykla laiko programą ir jos duomenis. Šaltinio serverio operacinė sistema neperkeliama.

## Pirmiausia patikrinkite programą

`rdc repo import-check` patikrina programą ten, kur ji veikia dabar, ir paruošia jos perkėlimą. Ji tik skaito: nieko nekeičia šaltinyje, nieko jame neįdiegia ir nevykdo nė vieno iš išvedamų žingsnių.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Šaltinis yra Linux įrenginys, priimantis konfigūracijoje esantį SSH raktą. Jam nereikia `rdc machine setup`. Be `-m` komanda tikrina kompiuterį, kuriame paleista, o `--path <dir>` tikrina pirminio kodo medį.

Ataskaita prasideda po vieną eilutę kiekvienai programai su jos įvertinimu:

| Įvertinimas | Reikšmė |
|---------|---------|
| ready | Saugykla priima compose failą tokį, koks jis yra |
| needs changes | Saugykla jį priims po išvardytų pakeitimų |
| needs a container first | Programa veikia ne konteineryje arba jos pirminiame kode nėra Dockerfile |
| cannot be moved as it is | Saugykla atmeta programos naudojamą nustatymą arba programa veikia tik Windows sistemoje |
| unknown | Kažko nepavyko perskaityti, ir ataskaitoje nurodyta ko |

Programai, kurios įvertinimas ready arba needs changes, taip pat pateikiamas saugyklos dydis, Rediaccfile juodraštis ir perkėlimo komandos eilės tvarka. Ataskaitoje paslaptys įvardijamos, bet jų reikšmės niekada nerodomos. Pabaigoje nurodyta, kas nebuvo patikrinta. Su `-o json` tą pačią ataskaitą skaito DI agentas.

Duomenų bazės negalima kopijuoti failas po failo, kol ji rašo. Žingsniuose programa kopijavimui sustabdoma ir po to vėl paleidžiama.

Windows kompiuterio patikrinti negalima. Komanda tai praneša ir vietoj to išveda kontrolinį sąrašą. Su `--path` ji perskaito pirminio kodo medžio .NET projektus ir nurodo, kurie iš jų gali veikti Linux sistemoje.

## 1. Sukurkite saugyklą

Dydį parinkite projektui, Docker atvaizdams ir konteinerių duomenims.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Sustabdytą saugyklą galima padidinti komanda `rdc repo resize`, o veikiančią komanda `rdc repo expand`.

## 2. Įkelkite failus

Prijunkite saugyklą nepaleisdami paslaugų, peržiūrėkite, kas bus perkelta, ir įkelkite.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Vėlesniuose sinchronizavimuose, kai turinys turi tiksliai atitikti vietinį katalogą, pridėkite `--mirror`: ji ištrina nuotolinius failus, kurių nėra vietoje. Pirmiausia paleiskite su `--dry-run`. Daugiau parinkčių rasite puslapyje [Įrankiai](/lt/docs/tools).

## 3. Sutvarkykite failų nuosavybę

Įkelti failai išlaiko vietinio naudotojo nuosavybę. Saugyklos failai turi vieną bendrą savininką, todėl VS Code, terminalai ir įrankiai turi vienodą prieigą. Ši komanda tai pritaiko:

```bash
rdc repo admin ownership my-project
```

Jei yra Docker konteinerių, komanda aptinka jų rašomus duomenų katalogus ir juos praleidžia, nes tokios paslaugos kaip MariaDB ar Nextcloud savo failus valdo savo naudotojų vardu.

- Paleiskite ją po įkėlimo.
- Paleiskite dar kartą po pirmo `repo up`, jei duomenų katalogus reikia praleisti. Kol konteineriai dar nebuvo paleisti, niekas nepraleidžiama, o pirmą kartą paleisti konteineriai savo duomenis sukuria iš naujo.
- `--uid <uid>` parenka kitą savininką seniems failams. Naujoms saugykloms palikite numatytąjį.

## 4. Pridėkite Rediaccfile

`Rediaccfile` projekto šakniniame aplanke nurodo, kaip paslaugos paleidžiamos ir sustabdomos.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Naudokite `renet compose --`, įrenginyje veikiančio Rediacc agento komandą, o ne `docker compose` ar `sudo docker`. Ši komanda prideda pagrindinio kompiuterio tinklą, atskirą adresą kiekvienai paslaugai ir paslaugų aptikimą, kuriais remiasi saugyklos, o gryna `docker compose` tikrinimo metu atmetama. `sudo` taip pat pašalina `DOCKER_HOST`, todėl konteineriai nukreipiami į sistemos demoną. Apie gyvavimo ciklą skaitykite puslapyje [Paslaugos](/lt/docs/services).

## 5. Pritaikykite compose failą

Pašalinkite `ports:` susiejimus ir `network_mode`, o paslaugas junkite pagal pavadinimą. Išsamus aprašymas ir pavyzdys, kaip failas atrodo prieš pakeitimą ir po jo, pateikti puslapyje [Compose failų perkėlimas](/lt/docs/migration-compose).

## 6. Paleiskite paslaugas

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` prijungia saugyklą, paleidžia jos Docker demoną ir įvykdo `up()` iš Rediaccfile failų. Kad paslaugos automatiškai pasileistų paleidus serverį iš naujo, paleiskite `rdc repo admin autostart enable my-project`: serveryje išsaugomas raktas, todėl saugyklą gali prijungti bet kas, turintis root teises. Žr. [Automatinis paleidimas įjungus įrenginį](/lt/docs/services-autostart).

## Duomenų bazės ir priklausomybės

Projektams su duomenų baze, pavyzdžiui, WordPress su MariaDB arba API su Redis, įkelkite failus, paleiskite `repo up`, kad konteineriai sukurtų savo duomenų katalogus, ir tada sutvarkykite nuosavybę. Duomenų bazė, kurioje jau yra duomenų, prieš kopijuojant failus sustabdoma šaltinyje arba perkeliama jos pačios iškrovos (dump) įrankiu. Įkeldami praleiskite `node_modules`, o priklausomybes įdiekite funkcijoje `up()`.

## Trikčių šalinimas

| Požymis | Sprendimas |
|---------|-----|
| Po įkėlimo rodoma klaida „Permission denied“ | Paleiskite `rdc repo admin ownership my-project` |
| Sutvarkius nuosavybę konteineris nustojo veikti | Sustabdykite su `rdc repo down`, ištrinkite to konteinerio duomenų katalogą ir paleiskite `rdc repo up`; konteineris jį sukurs iš naujo |
| Konteineris nepasileidžia | Perskaitykite `rdc repo logs my-project -c <container>` ir patikrinkite, ar paslauga paleista per `renet compose` |

## Susiję puslapiai

- [Compose failų perkėlimas](/lt/docs/migration-compose)
- [Paslaugos](/lt/docs/services)
- [Rediacc taisyklės](/lt/docs/rules-of-rediacc)
- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
