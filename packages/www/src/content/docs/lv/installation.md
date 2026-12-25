---
title: "Instalēšana"
description: "Instalējiet, atjauniniet un atgrieziet iepriekšējā versijā rdc CLI operētājsistēmās Linux, macOS un Windows."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: lv
sourceHash: "9f70969f6bd1600f"
---

# Instalēšana

`rdc` ir vienīgais rīks, ko instalē ar roku, un tas darbojas darbstacijā. Rediacc aģentu serverī instalē `rdc machine setup`. Izvēlieties vienu no tālāk aprakstītajiem instalēšanas veidiem un pēc tam pārbaudiet ar `rdc --version`.

## Instalēšanas skripts

Linux un macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Izpildāmais fails tiek ievietots mapē `$HOME/.local/bin`. Ja šīs mapes nav mainīgajā `PATH`, pievienojiet to čaulas profilā.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Izpildāmais fails tiek ievietots mapē `%LOCALAPPDATA%\rediacc\bin`, un instalētājs piedāvā to pievienot mainīgajam `PATH`.

## Pakotņu pārvaldnieki

Visi repozitoriji atrodas adresē `releases.rediacc.com/<format>/<channel>/`. Lai izmantotu kanālu edge, aizstājiet `stable` ar `edge`.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, ar RHEL saderīgas)**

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

**npm** vajadzīgs Node.js 24.15 vai jaunāks:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Šie pakotņu pārvaldnieki instalē tikai CLI. Serveru operētājsistēmas uzskaitītas lapā [Prasības](/lv/docs/requirements); Rocky un Alma 10 var darbināt CLI, bet tās nevar būt serveri.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Birkas: `:stable` (arī `:latest`), `:edge` un `:<version>` nemainīgai versijai.

## Atjaunināšana un atgriešana iepriekšējā versijā

| Uzdevums | Komanda |
|------|---------|
| Atjaunināt | `rdc update` |
| Pārbaudīt bez instalēšanas | `rdc update --check-only` |
| Parādīt versiju, kanālu un statusu | `rdc update --status` |
| Atgriezties iepriekšējā versijā | `rdc update --rollback` |

## Laidienu kanāli

Kanāls `stable` saņem laidienu pēc septiņām dienām kanālā `edge`; `edge` saņem katru sapludinājumu galvenajā zarā. Priekšskatījuma būvējumi izmanto kanālu `pr-N`. Kanāls attiecas gan uz instalēšanas skriptiem, gan pakotņu repozitorijiem, gan Docker birkām, gan `rdc update`. Ieguvumus un trūkumus skatiet lapā [Laidienu kanāli](/lv/docs/release-channels).

Instalēšanas skripti pēc noklusējuma izmanto `edge` vai kanālu, kas jau saglabāts esošā konfigurācijā. Citu kanālu izvēlas, iestatot mainīgo čaulā, kas izpilda skriptu:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

CLI, kas instalēts no izmaiņu pieprasījuma priekšskatījuma vietnes, tiek automātiski konfigurēts šim priekšskatījumam: atjauninājumi un konta komandas izmanto kanālu un serveri `pr-N`.

## Attālo izpildāmo failu atjaunināšana

Komandas, kas maina ierīci, piemēram, izvietošana, rezerves kopijas un `rdc machine setup`, vispirms instalē tajā atbilstošo Rediacc aģentu. Atjauninājums nepārtrauc datplūsmu: maršruti turpina darboties ar pēdējo konfigurāciju, esošie savienojumi netiek ietekmēti, un lietotņu konteineri netiek aiztikti. Tikai lasīšanas komandas aģentu nekad neaizstāj un izdrukā brīdinājumu, ja versijas atšķiras.

Lai pēc atjauninājuma izlaistu starpniekservera maršrutu atsvaidzināšanu, lietojiet `--skip-router-restart` vai `REDIACC_SKIP_ROUTER_RESTART=1`.

## Lietošanas dati

`rdc` sūta lietošanas datus, piemēram, kura komanda izpildīta, cik ilgi tā darbojās un vai tā neizdevās, tikai pēc tam, kad cilvēks ir piekritis. Jautājums parādās vienreiz terminālī, komandas `rdc auth login` vai `rdc config init` laikā. Viss ir uzskaitīts [Telemetrijas politikā](/lv/telemetry-policy). Atbildi var mainīt jebkurā laikā:

| Uzdevums | Komanda |
|------|---------|
| Atteikties | `rdc telemetry off` |
| Redzēt jautājumu vēlreiz un atbildēt | `rdc telemetry on` |
| Parādīt, vai ir ieslēgts vai izslēgts, un kāpēc | `rdc telemetry status` |

Atbilde attiecas uz visām konfigurācijām un visām viena un tā paša lietotāja konta `rdc` komandām. Tā tiek glabāta tikai ierīcē un nekad netiek sinhronizēta. Ja atbildes nav vai to nevar nolasīt, to uzskata par atteikumu: tad `rdc` neatver nevienu savienojumu lietošanas datiem. Skriptam, CI uzdevumam vai MI aģentam nekad nejautā, un `rdc telemetry on` tos noraida. Vides mainīgie `REDIACC_TELEMETRY_DISABLED=1` un `CI` neļauj sūtīt lietošanas datus arī pēc piekrišanas.

Rediacc aģents serverī sūta lietošanas datus tikai tad, ja organizācijas īpašnieks to ir atļāvis portāla organizācijas iestatījumos. Ja aģentu palaiž `rdc`, arī atbildei ierīcē jābūt „jā”. Tajā pašā iestatījumu lapā var izslēgt lietošanas datus visiem organizācijas datoriem, kā arī mitinātās konsoles statistiku.

Ierīces slēdzis neattiecas uz:

- Citiem cilvēkiem, citiem lietotāju kontiem un citām ierīcēm. Katram ir sava atbilde.
- Komandām, kas darbojas mitinātajā konsolē vai caur starpniekserveri. Tur reģistrētais aprakstīts Telemetrijas politikā.
- Darbiem, kas jau notiek. Darbs ierīcē patur iestatījumu, ar kuru tas sākts, un jau palaista komanda vēl var nosūtīt pēdējo veiktspējas profilu.

Plānotās rezerves kopijas un citi ierīces taimeri darbojas bez `rdc` un nesūta lietošanas datus.

## Slēgtās valstis

Eiropas Savienības tiesību akti liedz šo programmatūru Krievijai, Baltkrievijai un Ziemeļkorejai. Pārbaude ņem vērā tīkla adreses valsti attiecīgajā brīdī. Tā nevienam neprasa pilsonību un nemeklē VPN vai Tor.

| Vieta | Lejupielāde un atjauninājumi | Jauns konts | Bezmaksas licence | Maksas pasūtījums |
|------|------|------|------|------|
| Krievija, Baltkrievija, Ziemeļkoreja | Nē | Nē | Nē | Nē |
| Irāna, Sīrija, Kuba, Ukrainas okupētās daļas | Jā | Jā | Jā | Nē |

Uz noraidītu pieprasījumu atbild ar HTTP statusu 451 un īsu tekstu. Dokumentācija un publiskais pirmkods visur paliek pieejami.

Klientam, kurš ceļo uz Krieviju, Baltkrieviju vai Ziemeļkoreju:

- Palaistās lietotnes turpina darboties. Instalētās licences ir derīgas līdz to beigu datumam, un serveri citās valstīs savējās pagarina kā parasti.
- Pierakstīšanās esošā kontā darbojas.
- `rdc update` un jaunu vai pagarinātu licenci noraida ar ziņojumu, kurā nosaukts iemesls.

Ja atteikums ir kļūdains, piemēram, nepareizas tīkla adreses dēļ, rakstiet uz contact@rediacc.com.

## Saistītās lapas

- [Prasības](/lv/docs/requirements)
- [Ātrais sākums](/lv/docs/quick-start)
- [Laidienu kanāli](/lv/docs/release-channels)
- [Rīki](/lv/docs/tools)
