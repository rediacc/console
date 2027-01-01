---
title: "Namestitev"
description: "Namestite in posodobite CLI rdc v sistemih Linux, macOS in Windows ali se vrnite na prejšnjo različico."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: sl
sourceHash: "9f70969f6bd1600f"
---

# Namestitev

`rdc` je edino orodje, ki ga namestite ročno, in teče na delovni postaji. Agenta Rediacc na strežniku namesti `rdc machine setup`. Spodaj izberite enega od načinov namestitve in namestitev nato preverite z `rdc --version`.

## Namestitveni skript

Linux in macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Izvršljiva datoteka se namesti v `$HOME/.local/bin`. Če ta mapa manjka v `PATH`, jo dodajte v profil lupine.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Izvršljiva datoteka se namesti v `%LOCALAPPDATA%\rediacc\bin`, namestitveni program pa ponudi, da mapo doda v `PATH`.

## Upravljalniki paketov

Vsi repozitoriji so pod `releases.rediacc.com/<format>/<channel>/`. Za kanal edge zamenjajte `stable` z `edge`.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, združljivi z RHEL)**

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

**npm** potrebuje Node.js 24.15 ali novejšo različico:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Ti upravljalniki paketov namestijo samo CLI. Strežniški operacijski sistemi so navedeni na strani [Zahteve](/sl/docs/requirements); na Rocky in Alma 10 CLI deluje, kot strežnika pa ju ni mogoče uporabiti.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Oznake: `:stable` (tudi `:latest`), `:edge` in `:<version>` za nespremenljivo določeno različico.

## Posodobitev in vrnitev na prejšnjo različico

| Naloga | Ukaz |
|------|---------|
| Posodobitev | `rdc update` |
| Preverjanje brez namestitve | `rdc update --check-only` |
| Prikaz različice, kanala in stanja | `rdc update --status` |
| Vrnitev na prejšnjo različico | `rdc update --rollback` |

## Kanali izdaj

`stable` prejme izdajo po sedmih dneh v kanalu `edge`; `edge` prejme vsako združitev v main. Predogledne gradnje uporabljajo kanal `pr-N`. Kanal velja enako za namestitvene skripte, repozitorije paketov, oznake Docker in `rdc update`. Prednosti in slabosti so opisane na strani [Kanali izdaj](/sl/docs/release-channels).

Namestitveni skripti privzeto uporabijo `edge` ali kanal, ki je že shranjen v obstoječi konfiguraciji. Drug kanal izberete tako, da nastavite spremenljivko v lupini, ki zažene skript:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

CLI, nameščen s predoglednega mesta za zahtevo za združitev (pull request), je samodejno nastavljen za ta predogled: posodobitve in ukazi za uporabniški račun sledijo kanalu in strežniku `pr-N`.

## Posodobitve izvršljive datoteke na strežniku

Ukazi, ki spreminjajo stroj, kot so uvedbe, varnostne kopije in `rdc machine setup`, nanj najprej namestijo ustrezno različico agenta Rediacc. Posodobitev ne prekine prometa: poti še naprej delujejo po zadnji konfiguraciji, obstoječe povezave niso prizadete in vsebniki aplikacij ostanejo nedotaknjeni. Ukazi, ki samo berejo, agenta nikoli ne zamenjajo in ob razliki v različicah izpišejo opozorilo.

Osvežitev poti posredniškega strežnika po posodobitvi preskočite s `--skip-router-restart` ali `REDIACC_SKIP_ROUTER_RESTART=1`.

## Podatki o uporabi

`rdc` pošilja podatke o uporabi, na primer kateri ukaz je tekel, koliko časa je trajal in ali je spodletel, šele, ko oseba v to privoli. Vpraša enkrat v terminalu, med `rdc auth login` ali `rdc config init`. Vse podatke navaja [Politika telemetrije](/sl/telemetry-policy). Odgovor lahko kadar koli spremenite:

| Naloga | Ukaz |
|------|---------|
| Zavrnitev | `rdc telemetry off` |
| Ponovni prikaz vprašanja in odgovor | `rdc telemetry on` |
| Prikaz, ali je vklopljeno ali izklopljeno, in zakaj | `rdc telemetry status` |

Odgovor velja za vsako konfiguracijo in vsak ukaz `rdc` istega uporabniškega računa v sistemu. Shranjen je samo na napravi in se nikoli ne sinhronizira. Če odgovora ni ali ga ni mogoče prebrati, velja kot ne: `rdc` takrat ne odpre nobene povezave za podatke o uporabi. Skripta, opravila CI ali agenta UI nikoli ne vpraša, `rdc telemetry on` pa jih zavrne. Spremenljivki okolja `REDIACC_TELEMETRY_DISABLED=1` in `CI` pustita podatke o uporabi izklopljene tudi po privolitvi.

Agent Rediacc na strežniku pošilja podatke o uporabi samo, če je lastnik organizacije to dovolil v nastavitvah organizacije v portalu. Kadar agenta zažene `rdc`, mora biti tudi odgovor na napravi pritrdilen. Na isti strani z nastavitvami se izklopijo podatki o uporabi za vse računalnike organizacije in statistika gostovane konzole.

Stikalo na napravi ne vpliva na:

- Druge ljudi, druge uporabniške račune in druge naprave. Za vsakega velja njegov lastni odgovor.
- Ukaze, ki tečejo v gostovani konzoli ali prek proxyja. Politika telemetrije navaja, kaj se tam beleži.
- Delo, ki že teče. Opravilo na stroju obdrži nastavitev, s katero se je začelo, in ukaz, ki teče, lahko še pošlje svoj zadnji profil zmogljivosti.

Načrtovane varnostne kopije in drugi časovniki na stroju tečejo brez `rdc` in ne pošiljajo podatkov o uporabi.

## Zaprte države

Po pravu Evropske unije je ta programska oprema zaprta za Rusijo, Belorusijo in Severno Korejo. Preverjanje upošteva državo omrežnega naslova v tistem trenutku. Nikogar ne sprašuje po državljanstvu in ne išče omrežja VPN ali Tor.

| Kraj | Prenos in posodobitve | Nov uporabniški račun | Brezplačna licenca | Plačano naročilo |
|------|------|------|------|------|
| Rusija, Belorusija, Severna Koreja | Ne | Ne | Ne | Ne |
| Iran, Sirija, Kuba, zasedeni deli Ukrajine | Da | Da | Da | Ne |

Zavrnjena zahteva dobi odgovor s statusom HTTP 451 in kratkim besedilom. Dokumentacija in javna izvorna koda ostaneta povsod dostopni.

Za stranko, ki potuje v Rusijo, Belorusijo ali Severno Korejo:

- Aplikacije, ki tečejo, tečejo naprej. Nameščene licence veljajo do svojega datuma poteka, strežniki v drugih državah pa svoje podaljšujejo kot običajno.
- Prijava v obstoječi uporabniški račun deluje.
- `rdc update` in nova ali podaljšana licenca so zavrnjeni s sporočilom, ki navede razlog.

Če ste bili zavrnjeni pomotoma, na primer zaradi napačnega omrežnega naslova, pišite na contact@rediacc.com.

## Povezane strani

- [Zahteve](/sl/docs/requirements)
- [Hitri začetek](/sl/docs/quick-start)
- [Kanali izdaj](/sl/docs/release-channels)
- [Orodja](/sl/docs/tools)
