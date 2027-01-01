---
title: "Installation"
description: "Installer, opdater og rul rdc-CLI'en tilbage på Linux, macOS og Windows."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: da
sourceHash: "9f70969f6bd1600f"
---

# Installation

`rdc` er det eneste værktøj, du installerer i hånden, og det kører på arbejdsstationen. Rediacc-agenten på serveren installeres af `rdc machine setup`. Vælg en af installationsmetoderne herunder, og kontrollér derefter installationen med `rdc --version`.

## Installationsscript

Linux og macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Programfilen lægges i `$HOME/.local/bin`. Tilføj den mappe til `PATH` i din shellprofil, hvis den mangler.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Programfilen lægges i `%LOCALAPPDATA%\rediacc\bin`, og installationsprogrammet tilbyder at føje den til `PATH`.

## Pakkehåndteringer

Alle pakkearkiver ligger under `releases.rediacc.com/<format>/<channel>/`. Udskift `stable` med `edge` for at få edge-kanalen.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, RHEL-kompatible)**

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

**npm** kræver Node.js 24.15 eller nyere:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Disse pakkehåndteringer installerer kun CLI'en. Serveroperativsystemerne står under [Systemkrav](/da/docs/requirements). Rocky og Alma 10 kan køre CLI'en, men ikke bruges som servere.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Tags: `:stable` (også `:latest`), `:edge` og `:<version>` til en fast version, der ikke ændres.

## Opdater og rul tilbage

| Opgave | Kommando |
|------|---------|
| Opdater | `rdc update` |
| Søg efter opdatering uden at installere | `rdc update --check-only` |
| Vis version, kanal og status | `rdc update --status` |
| Gå tilbage til den forrige version | `rdc update --rollback` |

## Udgivelseskanaler

`stable` får en udgivelse, når den har været syv dage på `edge`. `edge` får alle merges til main. Forhåndsversioner bruger en `pr-N`-kanal. Kanalen gælder på samme måde for installationsscripts, pakkearkiver, Docker-tags og `rdc update`. Fordele og ulemper er beskrevet i [Udgivelseskanaler](/da/docs/release-channels).

Installationsscriptene bruger som standard `edge` eller den kanal, der allerede er gemt i en eksisterende konfiguration. Vælg en anden kanal ved at sætte variablen i den shell, der kører scriptet:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

En CLI, der er installeret fra forhåndsvisningen af en pull request, konfigureres automatisk til den: opdateringer og kontokommandoer følger kanalen og serveren for `pr-N`.

## Opdatering af agenten på serveren

Kommandoer, der ændrer en maskine, for eksempel udrulninger, sikkerhedskopieringer og `rdc machine setup`, installerer først den tilsvarende Rediacc-agent på den. Opdateringen afbryder ikke trafikken: ruterne fortsætter med deres seneste konfiguration, eksisterende forbindelser påvirkes ikke, og applikationens containere røres ikke. Kommandoer, der kun læser, udskifter aldrig agenten og udskriver en advarsel, når versionerne er forskellige.

Vil du ikke have opdateret proxyens ruter efter en opdatering, så brug `--skip-router-restart` eller `REDIACC_SKIP_ROUTER_RESTART=1`.

## Brugsdata

`rdc` sender kun brugsdata, for eksempel hvilken kommando der kørte, hvor lang tid den tog, og om den mislykkedes, efter at en person har sagt ja. Der spørges én gang i en terminal under `rdc auth login` eller `rdc config init`. [Telemetripolitikken](/da/telemetry-policy) viser hele listen. Svaret kan ændres når som helst:

| Opgave | Kommando |
|------|---------|
| Sig nej | `rdc telemetry off` |
| Se spørgsmålet igen og besvar det | `rdc telemetry on` |
| Vis, om det er slået til eller fra, og hvorfor | `rdc telemetry status` |

Svaret gælder for alle konfigurationer og alle `rdc`-kommandoer under den samme brugerkonto. Det gemmes kun på enheden og synkroniseres aldrig. Intet svar, eller et svar, der ikke kan læses, tæller som nej: `rdc` åbner så ingen forbindelse til brugsdata. Et script, et CI-job eller en AI-agent bliver aldrig spurgt, og `rdc telemetry on` afviser dem. Miljøvariablerne `REDIACC_TELEMETRY_DISABLED=1` og `CI` holder brugsdata slået fra, også efter et ja.

Rediacc-agenten på en server sender kun brugsdata, når organisationens ejer har tilladt det i portalens indstillinger for organisationen. Når `rdc` starter agenten, skal svaret på enheden også være ja. På den samme side med indstillinger kan brugsdata slås fra for alle organisationens computere, og det samme gælder statistikken fra den hostede konsol.

Indstillingen på en enhed gælder ikke for:

- Andre personer, andre brugerkonti og andre enheder. Hver har sit eget svar.
- Kommandoer, der kører i den hostede konsol eller gennem en proxy. Telemetripolitikken beskriver, hvad der registreres der.
- Arbejde, der allerede kører. Et job på en maskine beholder den indstilling, det blev startet med, og en kørende kommando kan stadig sende sin sidste ydelsesprofil.

Planlagte sikkerhedskopier og andre timere på en maskine kører uden `rdc` og sender ingen brugsdata.

## Lukkede lande

EU-retten lukker Rusland, Belarus og Nordkorea for denne software. Kontrollen ser på, hvilket land netværksadressen hører til i det øjeblik. Den spørger ingen om nationalitet og leder ikke efter VPN eller Tor.

| Sted | Download og opdateringer | Ny konto | Gratis licens | Betalt bestilling |
|------|------|------|------|------|
| Rusland, Belarus, Nordkorea | Nej | Nej | Nej | Nej |
| Iran, Syrien, Cuba, de besatte dele af Ukraine | Ja | Ja | Ja | Nej |

En afvist forespørgsel får HTTP-status 451 og en kort tekst. Dokumentationen og den offentlige kildekode er åbne overalt.

For en kunde, der rejser til Rusland, Belarus eller Nordkorea:

- Kørende apps kører videre. Installerede licenser gælder indtil deres egen slutdato, og servere i andre lande fornyer deres som normalt.
- Du kan stadig logge ind på en eksisterende konto.
- `rdc update` og en ny eller fornyet licens afvises med en meddelelse, der angiver årsagen.

Er du blevet afvist ved en fejl, for eksempel på grund af en forkert netværksadresse, så skriv til contact@rediacc.com.

## Relateret

- [Systemkrav](/da/docs/requirements)
- [Hurtig start](/da/docs/quick-start)
- [Udgivelseskanaler](/da/docs/release-channels)
- [Værktøjer](/da/docs/tools)
