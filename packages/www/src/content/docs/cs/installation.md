---
title: "Instalace"
description: "Instalace, aktualizace a návrat k předchozí verzi CLI rdc v systémech Linux, macOS a Windows."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: cs
sourceHash: "9f70969f6bd1600f"
---

# Instalace

`rdc` je jediný nástroj, který instalujete ručně, a běží na pracovní stanici. Agenta Rediacc na server nainstaluje `rdc machine setup`. Vyberte si níže jeden způsob instalace a pak ho ověřte příkazem `rdc --version`.

## Instalační skript

Linux a macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Binární soubor se uloží do `$HOME/.local/bin`. Pokud tento adresář v `PATH` chybí, přidejte ho v profilu shellu.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Binární soubor se uloží do `%LOCALAPPDATA%\rediacc\bin` a instalátor nabídne jeho přidání do `PATH`.

## Správci balíčků

Všechny repozitáře jsou na adrese `releases.rediacc.com/<format>/<channel>/`. Pro kanál edge nahraďte `stable` hodnotou `edge`.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, systémy kompatibilní s RHEL)**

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

**npm** vyžaduje Node.js 24.15 nebo novější:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Tito správci balíčků instalují jen CLI. Operační systémy pro servery uvádí stránka [Požadavky](/cs/docs/requirements); na Rocky a Alma 10 CLI běží, ale jako servery je použít nelze.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Tagy: `:stable` (také `:latest`), `:edge` a `:<version>` pro pevně danou, neměnnou verzi.

## Aktualizace a návrat k předchozí verzi

| Úkol | Příkaz |
|------|---------|
| Aktualizovat | `rdc update` |
| Zkontrolovat bez instalace | `rdc update --check-only` |
| Zobrazit verzi, kanál a stav | `rdc update --status` |
| Vrátit se k předchozí verzi | `rdc update --rollback` |

## Kanály vydání

`stable` dostane vydání po sedmi dnech na `edge`; `edge` dostává každé sloučení do větve main. Náhledová sestavení používají kanál `pr-N`. Kanál platí stejně pro instalační skripty, repozitáře balíčků, tagy Docker i `rdc update`. Výhody a nevýhody popisuje stránka [Kanály vydání](/cs/docs/release-channels).

Instalační skripty používají ve výchozím stavu `edge`, nebo kanál uložený v existující konfiguraci. Jiný kanál zvolíte nastavením proměnné v shellu, který skript spouští:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

CLI nainstalované z náhledového webu pull requestu je pro tento náhled nastaveno automaticky: aktualizace i příkazy pro účet používají kanál `pr-N` a jeho server.

## Aktualizace binárních souborů na strojích

Příkazy, které stroj mění, například nasazení, zálohy a `rdc machine setup`, na něj nejprve nainstalují odpovídajícího agenta Rediacc. Aktualizace nepřeruší provoz: trasy dál fungují podle poslední konfigurace, existující spojení zůstávají navázaná a kontejnery aplikací zůstanou nedotčené. Příkazy jen pro čtení agenta nikdy nenahrazují a při rozdílných verzích vypíšou varování.

Obnovení tras proxy po aktualizaci přeskočíte pomocí `--skip-router-restart` nebo `REDIACC_SKIP_ROUTER_RESTART=1`.

## Údaje o používání

`rdc` odesílá údaje o používání, například který příkaz se spustil, jak dlouho trval a zda selhal, jen tehdy, když s tím člověk předem souhlasil. Zeptá se jednou v terminálu, při `rdc auth login` nebo `rdc config init`. Úplný výčet obsahují [zásady telemetrie](/cs/telemetry-policy). Odpověď můžete kdykoli změnit:

| Úkol | Příkaz |
|------|---------|
| Odmítnout | `rdc telemetry off` |
| Znovu zobrazit otázku a odpovědět | `rdc telemetry on` |
| Zobrazit, zda je zapnuto, a proč | `rdc telemetry status` |

Odpověď platí pro všechny konfigurace a všechny příkazy `rdc` stejného uživatelského účtu. Ukládá se jen v zařízení a nikdy se nesynchronizuje. Žádná odpověď, nebo odpověď, kterou nelze přečíst, znamená ne: `rdc` pak pro údaje o používání neotevře žádné spojení. Skriptu, úlohy CI ani AI agenta se `rdc` nikdy neptá a příkaz `rdc telemetry on` je odmítne. Proměnné prostředí `REDIACC_TELEMETRY_DISABLED=1` a `CI` nechávají údaje o používání vypnuté i po souhlasu.

Agent Rediacc na serveru odesílá údaje o používání jen tehdy, když to vlastník organizace povolil v nastavení organizace v portálu. Když agenta spouští `rdc`, musí být kladná i odpověď v zařízení. Na stejné stránce nastavení lze údaje o používání vypnout pro všechny počítače organizace a také statistiky hostované konzole.

Nastavení v zařízení neplatí pro:

- Jiné osoby, jiné uživatelské účty a jiná zařízení. Každé z nich má vlastní odpověď.
- Příkazy spouštěné v hostované konzoli nebo přes proxy. Co se tam zaznamenává, uvádějí zásady telemetrie.
- Práci, která už běží. Úloha na stroji si ponechá nastavení, se kterým začala, a běžící příkaz ještě může odeslat svůj poslední výkonnostní profil.

Plánované zálohy a jiné časovače na stroji běží bez `rdc` a žádné údaje o používání neodesílají.

## Uzavřené země

Právo Evropské unie tento software neumožňuje poskytovat do Ruska, Běloruska a Severní Koreje. Kontrola vychází ze země síťové adresy v daném okamžiku. Na státní příslušnost se nikoho neptá a po VPN ani Tor nepátrá.

| Místo | Stahování a aktualizace | Nový účet | Licence Free | Placená objednávka |
|------|------|------|------|------|
| Rusko, Bělorusko, Severní Korea | Ne | Ne | Ne | Ne |
| Írán, Sýrie, Kuba, okupované části Ukrajiny | Ano | Ano | Ano | Ne |

Odmítnutý přístup vrátí stavový kód HTTP 451 a krátký text. Dokumentace a veřejný zdrojový kód zůstávají dostupné všude.

Pro zákazníka, který cestuje do Ruska, Běloruska nebo Severní Koreje:

- Běžící aplikace běží dál. Nainstalované licence platí do svého data konce platnosti a serverům v jiných zemích se licence prodlužují jako obvykle.
- Přihlášení k existujícímu účtu funguje.
- `rdc update` a nová nebo prodloužená licence jsou odmítnuty a zpráva uvede důvod.

Pokud došlo k odmítnutí omylem, například kvůli nesprávné síťové adrese, napište na contact@rediacc.com.

## Související

- [Požadavky](/cs/docs/requirements)
- [Rychlý start](/cs/docs/quick-start)
- [Kanály vydání](/cs/docs/release-channels)
- [Nástroje](/cs/docs/tools)
