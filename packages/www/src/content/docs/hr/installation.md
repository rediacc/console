---
title: "Instalacija"
description: "Instalirajte i ažurirajte rdc CLI ili ga vratite na prethodnu verziju na sustavima Linux, macOS i Windows."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: hr
sourceHash: "9f70969f6bd1600f"
---

# Instalacija

`rdc` je jedini alat koji instalirate ručno, a radi na radnoj stanici. Rediacc agent na poslužitelju instalira naredba `rdc machine setup`. Odaberite jedan od načina instalacije u nastavku, a zatim instalaciju provjerite naredbom `rdc --version`.

## Instalacijska skripta

Linux i macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Izvršna datoteka sprema se u `$HOME/.local/bin`. Ako tog direktorija nema u varijabli `PATH`, dodajte ga u profil ljuske.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Izvršna datoteka sprema se u `%LOCALAPPDATA%\rediacc\bin`, a instalacijski program nudi da je doda u `PATH`.

## Upravitelji paketa

Svi su repozitoriji na adresi `releases.rediacc.com/<format>/<channel>/`. Za kanal edge umjesto `stable` upišite `edge`.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora i sustavi kompatibilni s RHEL-om)**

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

**npm** zahtijeva Node.js 24.15 ili noviji:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Ovi upravitelji paketa instaliraju samo CLI. Operacijski sustavi za poslužitelje navedeni su na stranici [Zahtjevi](/hr/docs/requirements). Na sustavima Rocky i Alma 10 CLI radi, ali ti sustavi ne mogu biti poslužitelji.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Oznake: `:stable` (također `:latest`), `:edge` i `:<version>` za nepromjenjivo fiksiranu verziju.

## Ažuriranje i povratak na prethodnu verziju

| Zadatak | Naredba |
|------|---------|
| Ažuriranje | `rdc update` |
| Provjera bez instalacije | `rdc update --check-only` |
| Prikaz verzije, kanala i stanja | `rdc update --status` |
| Povratak na prethodnu verziju | `rdc update --rollback` |

## Kanali izdanja

`stable` dobiva izdanje nakon sedam dana na kanalu `edge`, a `edge` dobiva svako spajanje u granu main. Verzije za pregled (preview) koriste kanal `pr-N`. Kanal jednako vrijedi za instalacijske skripte, repozitorije paketa, Docker oznake i `rdc update`. Prednosti i nedostatke opisuje stranica [Kanali izdanja](/hr/docs/release-channels).

Instalacijske skripte prema zadanim postavkama koriste `edge`, odnosno kanal već spremljen u postojećoj konfiguraciji. Drugi kanal odaberite tako da postavite varijablu u ljusci koja pokreće skriptu:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

CLI instaliran s web-mjesta za pregled pull requesta automatski se konfigurira za taj pregled: ažuriranja i naredbe za korisnički račun slijede kanal i poslužitelj `pr-N`.

## Ažuriranja izvršnih datoteka na udaljenom stroju

Naredbe koje mijenjaju stroj, poput postavljanja, sigurnosnih kopija i `rdc machine setup`, najprije na njega instaliraju odgovarajućeg Rediacc agenta. Ažuriranje ne prekida promet: rute i dalje rade prema posljednjoj konfiguraciji, postojeće veze ostaju netaknute, a spremnici aplikacija se ne diraju. Naredbe koje samo čitaju nikad ne zamjenjuju agenta, nego ispišu upozorenje kad se verzije razlikuju.

Osvježavanje ruta proxyja nakon ažuriranja preskočite zastavicom `--skip-router-restart` ili s `REDIACC_SKIP_ROUTER_RESTART=1`.

## Podaci o korištenju

`rdc` šalje podatke o korištenju, primjerice koja je naredba pokrenuta, koliko je trajala i je li uspjela, tek nakon što osoba na to pristane. Pita jednom, u terminalu, pri izvođenju naredbe `rdc auth login` ili `rdc config init`. [Politika telemetrije](/hr/telemetry-policy) navodi sve. Odgovor možete promijeniti u svakom trenutku:

| Zadatak | Naredba |
|------|---------|
| Odbijanje | `rdc telemetry off` |
| Ponovni prikaz pitanja i odgovor na njega | `rdc telemetry on` |
| Prikaz je li uključeno ili isključeno i zašto | `rdc telemetry status` |

Odgovor vrijedi za sve konfiguracije i sve naredbe `rdc` istog korisničkog računa na računalu. Sprema se samo na uređaju i nikad se ne sinkronizira. Ako odgovora nema ili ga nije moguće pročitati, to se računa kao odbijanje: `rdc` tada ne otvara nikakvu vezu za podatke o korištenju. Skripta, CI posao ili AI agent nikad ne dobivaju pitanje, a `rdc telemetry on` ih odbija. Varijable okruženja `REDIACC_TELEMETRY_DISABLED=1` i `CI` drže podatke o korištenju isključenima i nakon pristanka.

Rediacc agent na poslužitelju šalje podatke o korištenju samo ako je vlasnik organizacije to dopustio u postavkama organizacije na portalu. Kad agenta pokreće `rdc`, odgovor na uređaju također mora biti potvrdan. Na istoj stranici s postavkama isključuju se podaci o korištenju sa svih računala organizacije, kao i statistika hostirane konzole.

Prekidač na uređaju ne obuhvaća:

- Druge osobe, druge korisničke račune i druge uređaje. Svatko ima svoj odgovor.
- Naredbe koje se izvršavaju u hostiranoj konzoli ili preko proxyja. Što se tamo bilježi, navodi Politika telemetrije.
- Posao koji je već u tijeku. Posao na stroju zadržava postavku s kojom je pokrenut, a naredba koja se izvršava još može poslati svoj posljednji profil performansi.

Zakazane sigurnosne kopije i drugi mjerači vremena na stroju rade bez alata `rdc` i ne šalju podatke o korištenju.

## Države u kojima je pristup zatvoren

Prema pravu Europske unije ovaj softver nije dostupan u Rusiji, Bjelarusu i Sjevernoj Koreji. Provjera gleda državu mrežne adrese u tom trenutku. Nikoga ne pita za državljanstvo i ne traži VPN ili Tor.

| Područje | Preuzimanje i ažuriranja | Novi korisnički račun | Besplatna licenca | Plaćena narudžba |
|------|------|------|------|------|
| Rusija, Bjelarus, Sjeverna Koreja | Ne | Ne | Ne | Ne |
| Iran, Sirija, Kuba, okupirani dijelovi Ukrajine | Da | Da | Da | Ne |

Kad je pristup zatvoren, odgovor je HTTP status 451 s kratkim tekstom. Dokumentacija i javni izvorni kod ostaju svugdje dostupni.

Za kupca koji putuje u Rusiju, Bjelarus ili Sjevernu Koreju:

- Pokrenute aplikacije nastavljaju raditi. Instalirane licence vrijede do vlastitog datuma isteka, a poslužitelji u drugim državama produljuju svoje kao i obično.
- Prijava u postojeći korisnički račun radi.
- `rdc update` te nova ili produljena licenca odbijaju se uz poruku koja navodi razlog.

Ako je odbijanje pogreška, primjerice zbog pogrešne mrežne adrese, pišite na contact@rediacc.com.

## Povezano

- [Zahtjevi](/hr/docs/requirements)
- [Brzi početak](/hr/docs/quick-start)
- [Kanali izdanja](/hr/docs/release-channels)
- [Alati](/hr/docs/tools)
