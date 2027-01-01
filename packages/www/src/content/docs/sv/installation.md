---
title: "Installation"
description: "Installera, uppdatera och rulla tillbaka CLI-verktyget rdc på Linux, macOS och Windows."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: sv
sourceHash: "9f70969f6bd1600f"
---

# Installation

`rdc` är det enda verktyg du installerar för hand, och det körs på arbetsstationen. Rediacc-agenten på servern installeras av `rdc machine setup`. Välj en installationsmetod nedan och kontrollera den sedan med `rdc --version`.

## Installationsskript

Linux och macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Binärfilen hamnar i `$HOME/.local/bin`. Lägg till den katalogen i `PATH` i skalprofilen om den saknas.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Binärfilen hamnar i `%LOCALAPPDATA%\rediacc\bin`, och installationsprogrammet erbjuder sig att lägga till den i `PATH`.

## Pakethanterare

Alla paketförråd finns under `releases.rediacc.com/<format>/<channel>/`. Byt ut `stable` mot `edge` för edge-kanalen.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, RHEL-kompatibla)**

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

**npm** kräver Node.js 24.15 eller senare:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

De här pakethanterarna installerar bara CLI:t. Operativsystem för servrar anges i [Systemkrav](/sv/docs/requirements). Rocky och Alma 10 kan köra CLI:t men inte användas som servrar.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Taggar: `:stable` (även `:latest`), `:edge` och `:<version>` för att låsa en oföränderlig version.

## Uppdatera och rulla tillbaka

| Uppgift | Kommando |
|------|---------|
| Uppdatera | `rdc update` |
| Kontrollera utan att installera | `rdc update --check-only` |
| Visa version, kanal och status | `rdc update --status` |
| Gå tillbaka till föregående version | `rdc update --rollback` |

## Utgivningskanaler

`stable` får en utgåva efter sju dagar på `edge`. `edge` får varje sammanslagning till main. Förhandsversioner använder en `pr-N`-kanal. Kanalen gäller lika för installationsskript, paketförråd, Docker-taggar och `rdc update`. Se [Utgivningskanaler](/sv/docs/release-channels) om för- och nackdelarna.

Installationsskripten använder `edge` som standard, eller den kanal som redan finns sparad i en befintlig konfiguration. Välj en annan kanal genom att sätta variabeln för det skal som kör skriptet:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

Ett CLI som installerats från förhandsvisningsplatsen för en pull request är automatiskt konfigurerat för den: uppdateringar och kontokommandon följer kanalen och servern för `pr-N`.

## Fjärruppdatering av binärfiler

Kommandon som ändrar en maskin, till exempel driftsättningar, säkerhetskopieringar och `rdc machine setup`, installerar först den matchande Rediacc-agenten på den. Uppdateringen avbryter inte trafiken: rutterna fortsätter att svara enligt sin senaste konfiguration, befintliga anslutningar påverkas inte och applikationernas containrar rörs inte. Kommandon som bara läser byter aldrig ut agenten och skriver ut en varning när versionerna skiljer sig.

Vill du inte att proxyrutterna läses om efter en agentuppdatering anger du `--skip-router-restart` eller `REDIACC_SKIP_ROUTER_RESTART=1`.

## Användningsdata

`rdc` skickar användningsdata, till exempel vilket kommando som kördes, hur lång tid det tog och om det misslyckades, först när en person har sagt ja. Frågan ställs en gång i en terminal, under `rdc auth login` eller `rdc config init`. [Telemetripolicyn](/sv/telemetry-policy) räknar upp allt. Svaret kan ändras när som helst:

| Uppgift | Kommando |
|------|---------|
| Säg nej | `rdc telemetry off` |
| Se frågan igen och svara på den | `rdc telemetry on` |
| Visa om det är på eller av, och varför | `rdc telemetry status` |

Svaret gäller alla konfigurationer och alla `rdc`-kommandon för samma användarkonto. Det sparas bara på enheten och synkroniseras aldrig. Inget svar, eller ett svar som inte går att läsa, räknas som nej: `rdc` öppnar då ingen anslutning för användningsdata. Ett skript, ett CI-jobb eller en AI-agent får aldrig frågan, och `rdc telemetry on` avvisar dem. Miljövariablerna `REDIACC_TELEMETRY_DISABLED=1` och `CI` håller användningsdata avstängda även efter ett ja.

Rediacc-agenten på en server skickar användningsdata bara när organisationens ägare har tillåtit det i organisationsinställningarna i portalen. När `rdc` startar agenten måste svaret på enheten också vara ja. På samma inställningssida går det att stänga av användningsdata för alla datorer i organisationen och statistiken för den hostade konsolen.

Inställningen på en enhet når inte:

- Andra personer, andra användarkonton och andra enheter. Var och en har sitt eget svar.
- Kommandon som körs i den hostade konsolen eller via en proxy. Telemetripolicyn anger vad som registreras där.
- Arbete som redan pågår. Ett jobb på en maskin behåller inställningen det startade med, och ett kommando som körs kan fortfarande skicka sin sista prestandaprofil.

Schemalagda säkerhetskopieringar och andra timrar på en maskin körs utan `rdc` och skickar inga användningsdata.

## Stängda länder

Enligt Europeiska unionens lagstiftning är den här programvaran stängd för Ryssland, Belarus och Nordkorea. Kontrollen ser till vilket land nätverksadressen tillhör i just det ögonblicket. Den frågar ingen om nationalitet och söker inte efter VPN eller Tor.

| Plats | Nedladdning och uppdateringar | Nytt konto | Gratislicens | Betald beställning |
|------|------|------|------|------|
| Ryssland, Belarus, Nordkorea | Nej | Nej | Nej | Nej |
| Iran, Syrien, Kuba, de ockuperade delarna av Ukraina | Ja | Ja | Ja | Nej |

Den som nekas får HTTP-status 451 och en kort text som svar. Dokumentationen och den publika källkoden är öppna överallt.

För en kund som reser till Ryssland, Belarus eller Nordkorea:

- Appar som körs fortsätter att köras. Installerade licenser gäller till sitt eget slutdatum, och servrar i andra länder förnyar sina som vanligt.
- Inloggning på ett befintligt konto fungerar.
- `rdc update` och en ny eller förnyad licens nekas med ett meddelande som anger orsaken.

Har du nekats av misstag, till exempel på grund av fel nätverksadress, skriver du till contact@rediacc.com.

## Relaterat

- [Systemkrav](/sv/docs/requirements)
- [Snabbstart](/sv/docs/quick-start)
- [Utgivningskanaler](/sv/docs/release-channels)
- [Verktyg](/sv/docs/tools)
