---
title: "Installatie"
description: "Installeer de rdc-CLI op Linux, macOS en Windows, werk hem bij of ga terug naar de vorige versie."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: nl
sourceHash: "9f70969f6bd1600f"
---

# Installatie

`rdc` is het enige programma dat u met de hand installeert, en het draait op uw werkstation. De Rediacc-agent op de server wordt geïnstalleerd door `rdc machine setup`. Kies hieronder een installatiemethode en controleer daarna met `rdc --version`.

## Installatiescript

Linux en macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Het programma komt in `$HOME/.local/bin` terecht. Staat die map niet in `PATH`, voeg die dan toe in uw shellprofiel.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Het programma komt in `%LOCALAPPDATA%\rediacc\bin` terecht, en het installatieprogramma biedt aan de map aan `PATH` toe te voegen.

## Pakketbeheerders

Alle pakketbronnen staan onder `releases.rediacc.com/<format>/<channel>/`. Vervang `stable` door `edge` voor het edge-kanaal.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, RHEL-compatible)**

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

**npm** vereist Node.js 24.15 of nieuwer:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Deze pakketbeheerders installeren alleen de CLI. De besturingssystemen voor servers staan bij [Vereisten](/nl/docs/requirements); op Rocky en Alma 10 draait de CLI wel, maar ze werken niet als server.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Tags: `:stable` (ook `:latest`), `:edge`, en `:<version>` om een vaste, onveranderlijke versie te gebruiken.

## Bijwerken en terugdraaien

| Taak | Opdracht |
|------|---------|
| Bijwerken | `rdc update` |
| Controleren zonder te installeren | `rdc update --check-only` |
| Versie, kanaal en status tonen | `rdc update --status` |
| Teruggaan naar de vorige versie | `rdc update --rollback` |

## Releasekanalen

`stable` krijgt een release na zeven dagen op `edge`; `edge` krijgt elke merge naar main. Previewbuilds gebruiken een `pr-N`-kanaal. Het kanaal geldt voor de installatiescripts, de pakketbronnen, de Docker-tags en `rdc update`. Zie [Releasekanalen](/nl/docs/release-channels) voor de afwegingen.

De installatiescripts gebruiken standaard `edge`, of het kanaal dat al in een bestaande configuratie staat. Kies een ander kanaal door de variabele te zetten in de shell die het script uitvoert:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

Een CLI die vanaf de previewsite van een pull request is geïnstalleerd, wordt automatisch voor die preview ingesteld: updates en accountopdrachten volgen het `pr-N`-kanaal en de bijbehorende server.

## Updates van het programma op de server

Opdrachten die een machine wijzigen, zoals deployments, back-ups en `rdc machine setup`, installeren er eerst de bijpassende Rediacc-agent op. De update onderbreekt het verkeer niet: routes blijven werken met hun laatste configuratie, bestaande verbindingen blijven behouden en de containers van uw applicaties worden niet aangeraakt. Opdrachten die alleen lezen, vervangen de agent nooit en tonen een waarschuwing als de versies verschillen.

Wilt u de proxyroutes na een update niet laten verversen, gebruik dan `--skip-router-restart` of `REDIACC_SKIP_ROUTER_RESTART=1`.

## Gebruiksgegevens

`rdc` verstuurt gebruiksgegevens, bijvoorbeeld welke opdracht is uitgevoerd, hoe lang die duurde en of ze mislukte, pas nadat een persoon ja heeft gezegd. De vraag wordt één keer in een terminal gesteld, tijdens `rdc auth login` of `rdc config init`. Het [Telemetriebeleid](/nl/telemetry-policy) noemt alles. U kunt uw antwoord altijd wijzigen:

| Taak | Opdracht |
|------|---------|
| Nee zeggen | `rdc telemetry off` |
| De vraag opnieuw zien en beantwoorden | `rdc telemetry on` |
| Tonen of het aan of uit staat, en waarom | `rdc telemetry status` |

Het antwoord geldt voor elke configuratie en elke `rdc`-opdracht van hetzelfde gebruikersaccount. Het wordt alleen op het apparaat opgeslagen en nooit gesynchroniseerd. Geen antwoord, of een antwoord dat niet kan worden gelezen, telt als nee: `rdc` maakt dan geen verbinding voor gebruiksgegevens. Een script, een CI-job of een AI-agent krijgt de vraag nooit, en `rdc telemetry on` weigert ze. De omgevingsvariabelen `REDIACC_TELEMETRY_DISABLED=1` en `CI` houden gebruiksgegevens uit, ook na een ja.

De Rediacc-agent op een server verstuurt alleen gebruiksgegevens als de eigenaar van de organisatie dat heeft toegestaan in de organisatie-instellingen van het portaal. Start `rdc` de agent, dan moet ook het antwoord op het apparaat ja zijn. Op dezelfde instellingenpagina schakelt u de gebruiksgegevens uit voor alle computers van de organisatie, en ook de statistieken van de gehoste console.

De schakelaar op een apparaat geldt niet voor:

- Andere personen, andere gebruikersaccounts en andere apparaten. Elk heeft een eigen antwoord.
- Opdrachten die in de gehoste console of via een proxy worden uitgevoerd. Het Telemetriebeleid zegt wat daar wordt vastgelegd.
- Werk dat al loopt. Een taak op een machine houdt de instelling waarmee ze is gestart, en een lopende opdracht kan nog haar laatste prestatieprofiel versturen.

Geplande back-ups en andere timers op een machine draaien zonder `rdc` en versturen geen gebruiksgegevens.

## Gesloten landen

Het recht van de Europese Unie sluit Rusland, Belarus en Noord-Korea van deze software uit. De controle kijkt naar het land van het netwerkadres op dat moment. Ze vraagt niemand naar een nationaliteit en zoekt niet naar een VPN of Tor.

| Plaats | Downloaden en updates | Nieuw account | Gratis licentie | Betaalde bestelling |
|------|------|------|------|------|
| Rusland, Belarus, Noord-Korea | Nee | Nee | Nee | Nee |
| Iran, Syrië, Cuba, de bezette delen van Oekraïne | Ja | Ja | Ja | Nee |

Wie wordt geweigerd, krijgt HTTP-status 451 en een korte tekst. De documentatie en de openbare broncode blijven overal toegankelijk.

Voor een klant die naar Rusland, Belarus of Noord-Korea reist:

- Draaiende apps blijven werken. Geïnstalleerde licenties blijven geldig tot hun eigen einddatum, en servers in andere landen verlengen hun licenties zoals gewoonlijk.
- Inloggen op een bestaand account werkt.
- `rdc update` en een nieuwe of verlengde licentie worden geweigerd met een melding die de reden noemt.

Bent u per vergissing geweigerd, bijvoorbeeld door een verkeerd netwerkadres, schrijf dan naar contact@rediacc.com.

## Gerelateerd

- [Vereisten](/nl/docs/requirements)
- [Snel aan de slag](/nl/docs/quick-start)
- [Releasekanalen](/nl/docs/release-channels)
- [Tools](/nl/docs/tools)
