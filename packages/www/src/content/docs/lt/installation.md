---
title: "Diegimas"
description: "Įdiekite, atnaujinkite ir grąžinkite ankstesnę rdc CLI versiją Linux, macOS ir Windows sistemose."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: lt
sourceHash: "9f70969f6bd1600f"
---

# Diegimas

`rdc` yra vienintelis rankiniu būdu diegiamas įrankis, ir jis veikia darbo kompiuteryje. Rediacc agentą serveryje įdiegia komanda `rdc machine setup`. Pasirinkite vieną iš toliau aprašytų diegimo būdų, tada patikrinkite komanda `rdc --version`.

## Diegimo scenarijus

Linux ir macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Vykdomasis failas įrašomas į `$HOME/.local/bin`. Jei šio katalogo nėra `PATH`, pridėkite jį apvalkalo profilyje.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Vykdomasis failas įrašomas į `%LOCALAPPDATA%\rediacc\bin`, o diegimo programa pasiūlo jį pridėti prie `PATH`.

## Paketų tvarkytuvės

Visos paketų saugyklos yra adresu `releases.rediacc.com/<format>/<channel>/`. Kanalui `edge` vietoj `stable` įrašykite `edge`.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, suderinamos su RHEL)**

```bash
sudo curl -fsSL https://releases.rediacc.com/rpm/stable/rediacc.repo -o /etc/yum.repos.d/rediacc.repo
sudo dnf install rediacc-cli
```

**Zypper (openSUSE Leap 16.0+)**

```bash
sudo zypper addrepo https://releases.rediacc.com/rpm/stable/rediacc.repo
sudo zypper --gpg-auto-import-keys refresh
sudo zypper install rediacc-cli
```

**APK (Alpine)**

```bash
echo "https://releases.rediacc.com/apk/stable" | sudo tee -a /etc/apk/repositories
sudo apk update && sudo apk add --allow-untrusted rediacc-cli
```

**Pacman (Arch)**

```bash
echo "[rediacc]
SigLevel = Optional TrustAll
Server = https://releases.rediacc.com/archlinux/stable/\$arch" | sudo tee -a /etc/pacman.conf
sudo pacman -Sy rediacc-cli
```

**npm** reikia Node.js 24.15 arba naujesnės versijos:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Šios paketų tvarkytuvės įdiegia tik CLI. Serverių operacinės sistemos išvardytos puslapyje [Reikalavimai](/lt/docs/requirements); Rocky ir Alma 10 tinka CLI paleisti, bet ne kaip serveriai.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Žymos: `:stable` (taip pat `:latest`), `:edge` ir `:<version>`, jei reikia nekintamai fiksuotos versijos.

## Atnaujinimas ir ankstesnė versija

| Užduotis | Komanda |
|------|---------|
| Atnaujinti | `rdc update` |
| Patikrinti neįdiegiant | `rdc update --check-only` |
| Parodyti versiją, kanalą ir būseną | `rdc update --status` |
| Grįžti į ankstesnę versiją | `rdc update --rollback` |

## Laidų kanalai

`stable` laidą gauna po septynių dienų kanale `edge`; `edge` gauna kiekvieną suliejimą į pagrindinę (main) šaką. Peržiūros versijos naudoja `pr-N` kanalą. Kanalas vienodai galioja diegimo scenarijams, paketų saugykloms, Docker žymoms ir komandai `rdc update`. Apie skirtumus skaitykite puslapyje [Laidų kanalai](/lt/docs/release-channels).

Diegimo scenarijai pagal numatytuosius nustatymus naudoja `edge` arba kanalą, jau įrašytą esamoje konfigūracijoje. Kitą kanalą pasirinksite nustatę kintamąjį apvalkale, kuris vykdo scenarijų:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

CLI, įdiegta iš pull request peržiūros svetainės, automatiškai sukonfigūruojama tai peržiūrai: atnaujinimai ir paskyros komandos naudoja `pr-N` kanalą ir serverį.

## Nuotoliniai vykdomųjų failų atnaujinimai

Komandos, kurios keičia įrenginį, pavyzdžiui, diegimas, atsarginės kopijos ir `rdc machine setup`, pirmiausia įdiegia jame atitinkamą Rediacc agentą. Atnaujinimas nenutraukia srauto: maršrutai toliau veikia pagal paskutinę konfigūraciją, esami ryšiai nepaliečiami, o programų konteineriai nekeičiami. Komandos, kurios tik skaito duomenis, agento niekada nepakeičia, o kai versijos skiriasi, parodo įspėjimą.

Norėdami po atnaujinimo praleisti tarpinio serverio maršrutų atnaujinimą, naudokite `--skip-router-restart` arba `REDIACC_SKIP_ROUTER_RESTART=1`.

## Naudojimo duomenys
`rdc` siunčia naudojimo duomenis, pavyzdžiui, kuri komanda buvo vykdyta, kiek truko ir ar pavyko, tik tada, kai žmogus sutinka. Klausiama vieną kartą terminale, vykdant `rdc auth login` arba `rdc config init`. Viskas išvardyta [telemetrijos politikoje](/lt/telemetry-policy). Atsakymą galima pakeisti bet kada:

| Užduotis | Komanda |
|------|---------|
| Atsisakyti | `rdc telemetry off` |
| Vėl pamatyti klausimą ir atsakyti | `rdc telemetry on` |
| Parodyti, ar įjungta, ar išjungta, ir kodėl | `rdc telemetry status` |

Atsakymas galioja visoms konfigūracijoms ir visoms to paties naudotojo paskyros `rdc` komandoms. Jis saugomas tik įrenginyje ir niekada nesinchronizuojamas. Jei atsakymo nėra arba jo nepavyksta perskaityti, laikoma, kad atsisakyta: tada `rdc` neatveria jokio ryšio naudojimo duomenims siųsti. Scenarijaus, CI užduoties ar DI agento niekada neklausiama, o `rdc telemetry on` jiems neveikia. Aplinkos kintamieji `REDIACC_TELEMETRY_DISABLED=1` ir `CI` palieka naudojimo duomenis išjungtus net ir po sutikimo.

Rediacc agentas serveryje siunčia naudojimo duomenis tik tada, kai organizacijos savininkas tai leido portalo organizacijos nustatymuose. Kai agentą paleidžia `rdc`, atsakymas įrenginyje taip pat turi būti teigiamas. Tame pačiame nustatymų puslapyje naudojimo duomenys išjungiami visiems organizacijos kompiuteriams, taip pat išjungiama Rediacc debesijos konsolės statistika.

Jungiklis įrenginyje neapima:

- Kitų žmonių, kitų naudotojų paskyrų ir kitų įrenginių. Kiekvienas turi savo atsakymą.
- Komandų, vykdomų Rediacc debesijos konsolėje arba per tarpinį serverį. Kas ten registruojama, nurodyta telemetrijos politikoje.
- Jau vykdomų darbų. Įrenginyje vykstanti užduotis išlaiko nustatymą, su kuriuo prasidėjo, o vykdoma komanda dar gali išsiųsti paskutinį našumo profilį.

Suplanuotos atsarginės kopijos ir kiti įrenginio laikmačiai veikia be `rdc` ir nesiunčia jokių naudojimo duomenų.

## Uždarytos šalys
Europos Sąjungos teisė uždaro šią programinę įrangą Rusijai, Baltarusijai ir Šiaurės Korėjai. Tikrinama, kuriai šaliai tuo metu priklauso tinklo adresas. Niekieno neklausiama apie pilietybę ir neieškoma VPN ar Tor.

| Vieta | Atsisiuntimas ir atnaujinimai | Nauja paskyra | Nemokama licencija | Mokamas užsakymas |
|------|------|------|------|------|
| Rusija, Baltarusija, Šiaurės Korėja | Ne | Ne | Ne | Ne |
| Iranas, Sirija, Kuba, okupuotos Ukrainos teritorijos | Taip | Taip | Taip | Ne |

Kai prieiga uždaryta, atsakoma HTTP būsena 451 ir trumpu tekstu. Dokumentacija ir viešas pirminis kodas lieka prieinami visur.

Klientui, kuris keliauja į Rusiją, Baltarusiją ar Šiaurės Korėją:

- Veikiančios programos veikia toliau. Įdiegtos licencijos galioja iki savo pabaigos datos, o kitose šalyse esantys serveriai jas pratęsia kaip įprasta.
- Prisijungti prie esamos paskyros galima.
- `rdc update` ir naujos ar pratęstos licencijos atmetamos pranešimu, kuriame nurodyta priežastis.

Jei atsisakyta per klaidą, pavyzdžiui, dėl neteisingo tinklo adreso, rašykite adresu contact@rediacc.com.

## Susiję puslapiai

- [Reikalavimai](/lt/docs/requirements)
- [Greita pradžia](/lt/docs/quick-start)
- [Laidų kanalai](/lt/docs/release-channels)
- [Įrankiai](/lt/docs/tools)
