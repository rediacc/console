---
title: "Inštalácia"
description: "Inštalácia, aktualizácia a návrat na staršiu verziu CLI rdc v systémoch Linux, macOS a Windows."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: sk
sourceHash: "9f70969f6bd1600f"
---

# Inštalácia

`rdc` je jediný nástroj, ktorý sa inštaluje ručne, a beží na pracovnej stanici. Agenta Rediacc na serveri inštaluje `rdc machine setup`. Vyberte jeden z nižšie uvedených spôsobov inštalácie a výsledok overte príkazom `rdc --version`.

## Inštalačný skript

Linux a macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Binárny súbor sa uloží do `$HOME/.local/bin`. Ak tento priečinok chýba v `PATH`, pridajte ho v profile shellu.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Binárny súbor sa uloží do `%LOCALAPPDATA%\rediacc\bin` a inštalátor ponúkne jeho pridanie do `PATH`.

## Správcovia balíčkov

Všetky repozitáre sú pod adresou `releases.rediacc.com/<format>/<channel>/`. Pre kanál edge nahraďte `stable` hodnotou `edge`.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora a systémy kompatibilné s RHEL)**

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

**npm** potrebuje Node.js 24.15 alebo novší:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Títo správcovia balíčkov inštalujú iba CLI. Serverové operačné systémy uvádza stránka [Požiadavky](/sk/docs/requirements). Na systémoch Rocky a Alma 10 CLI beží, ale ako servery sa použiť nedajú.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Tagy: `:stable` (tiež `:latest`), `:edge` a `:<version>` na pevné určenie jednej verzie.

## Aktualizácia a návrat na staršiu verziu

| Úloha | Príkaz |
|------|---------|
| Aktualizácia | `rdc update` |
| Kontrola bez inštalácie | `rdc update --check-only` |
| Zobrazenie verzie, kanála a stavu | `rdc update --status` |
| Návrat na predchádzajúcu verziu | `rdc update --rollback` |

## Kanály vydaní

`stable` dostane vydanie po siedmich dňoch v kanáli `edge`. `edge` dostane každé zlúčenie do hlavnej vetvy main. Ukážkové zostavenia používajú kanál `pr-N`. Kanál platí rovnako pre inštalačné skripty, repozitáre balíčkov, tagy Docker aj `rdc update`. Výhody a nevýhody opisujú [Kanály vydaní](/sk/docs/release-channels).

Inštalačné skripty používajú predvolene `edge` alebo kanál, ktorý je už uložený v existujúcej konfigurácii. Iný kanál vyberiete nastavením premennej v shelli, ktorý spúšťa skript:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

CLI nainštalované z ukážkovej stránky požiadavky na zlúčenie (pull request) je pre túto ukážku nastavené automaticky: aktualizácie a príkazy účtu používajú kanál a server `pr-N`.

## Vzdialené aktualizácie binárnych súborov

Príkazy, ktoré menia stroj, napríklad nasadenia, zálohy a `rdc machine setup`, naň najprv nainštalujú zodpovedajúceho agenta Rediacc. Aktualizácia neprerušuje prevádzku: trasy ďalej fungujú podľa poslednej konfigurácie, existujúce spojenia pokračujú a kontajnery aplikácií sa nemenia. Príkazy iba na čítanie agenta nikdy nenahrádzajú a pri rozdielnych verziách vypíšu varovanie.

Opätovné načítanie trás proxy po aktualizácii preskočíte prepínačom `--skip-router-restart` alebo premennou `REDIACC_SKIP_ROUTER_RESTART=1`.

## Údaje o používaní

`rdc` odosiela údaje o používaní, napríklad ktorý príkaz bežal, ako dlho trval a či zlyhal, až potom, keď s tým človek súhlasí. Pýta sa raz v termináli, počas `rdc auth login` alebo `rdc config init`. Všetko vymenúvajú [Zásady telemetrie](/sk/telemetry-policy). Odpoveď môžete kedykoľvek zmeniť:

| Úloha | Príkaz |
|------|---------|
| Povedať nie | `rdc telemetry off` |
| Znova zobraziť otázku a odpovedať | `rdc telemetry on` |
| Zobraziť, či je zapnuté alebo vypnuté, a prečo | `rdc telemetry status` |

Odpoveď platí pre každú konfiguráciu a každý príkaz `rdc` toho istého používateľského účtu. Ukladá sa iba v zariadení a nikdy sa nesynchronizuje. Žiadna odpoveď alebo odpoveď, ktorú nemožno prečítať, sa počíta ako nie: `rdc` potom neotvorí žiadne spojenie na odosielanie údajov o používaní. Skript, úloha CI ani AI agent otázku nikdy nedostanú a `rdc telemetry on` ich odmietne. Premenné prostredia `REDIACC_TELEMETRY_DISABLED=1` a `CI` nechávajú odosielanie údajov o používaní vypnuté aj po súhlase.

Agent Rediacc na serveri odosiela údaje o používaní iba vtedy, keď to vlastník organizácie povolil v nastaveniach organizácie v portáli. Keď `rdc` spúšťa agenta, musí byť kladná aj odpoveď v zariadení. Na tej istej stránke nastavení sa dajú vypnúť údaje o používaní zo všetkých počítačov organizácie aj štatistiky hosťovanej konzoly.

Prepínač v zariadení sa nevzťahuje na:

- Iných ľudí, iné používateľské účty a iné zariadenia. Každý má vlastnú odpoveď.
- Príkazy, ktoré bežia v hosťovanej konzole alebo cez proxy. Čo sa tam zaznamenáva, uvádzajú Zásady telemetrie.
- Prácu, ktorá už beží. Úloha na stroji si ponechá nastavenie, s ktorým sa začala, a bežiaci príkaz môže ešte odoslať svoj posledný výkonnostný profil.

Plánované zálohy a iné časovače na stroji bežia bez `rdc` a neodosielajú žiadne údaje o používaní.

## Uzavreté krajiny

Právo Európskej únie zakazuje poskytovať tento softvér do Ruska, Bieloruska a Severnej Kórey. Kontrola sa pozerá na krajinu sieťovej adresy v danom okamihu. Nikoho sa nepýta na štátnu príslušnosť a nezisťuje používanie VPN ani siete Tor.

| Miesto | Stiahnutie a aktualizácie | Nový účet | Licencia Free | Platená objednávka |
|------|------|------|------|------|
| Rusko, Bielorusko, Severná Kórea | Nie | Nie | Nie | Nie |
| Irán, Sýria, Kuba, okupované časti Ukrajiny | Áno | Áno | Áno | Nie |

Zablokovaný prístup vráti stav HTTP 451 a krátky text. Dokumentácia a verejný zdrojový kód zostávajú otvorené všade.

Pre zákazníka, ktorý cestuje do Ruska, Bieloruska alebo Severnej Kórey:

- Bežiace aplikácie bežia ďalej. Nainštalované licencie platia do svojho dátumu konca a servery v iných krajinách si ich predlžujú ako zvyčajne.
- Prihlásenie do existujúceho účtu funguje.
- `rdc update` a nová alebo predĺžená licencia sa odmietnu so správou, ktorá uvádza dôvod.

Ak bol prístup odmietnutý omylom, napríklad pre nesprávnu sieťovú adresu, napíšte na contact@rediacc.com.

## Súvisiace

- [Požiadavky](/sk/docs/requirements)
- [Rýchly štart](/sk/docs/quick-start)
- [Kanály vydaní](/sk/docs/release-channels)
- [Nástroje](/sk/docs/tools)
