---
title: "Telepítés"
description: "Az rdc CLI telepítése, frissítése és visszaállítása korábbi verzióra Linuxon, macOS-en és Windowson."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: hu
sourceHash: "9f70969f6bd1600f"
---

# Telepítés

Kézzel csak az `rdc` eszközt kell telepíteni, és az a munkaállomáson fut. A kiszolgálóra a Rediacc-ügynököt az `rdc machine setup` telepíti. Válasszon az alábbi telepítési módok közül, majd ellenőrizze az `rdc --version` paranccsal.

## Telepítőszkript

Linux és macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

A bináris a `$HOME/.local/bin` könyvtárba kerül. Ha ez a könyvtár nincs benne a `PATH` változóban, vegye fel a shellprofilban.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

A bináris a `%LOCALAPPDATA%\rediacc\bin` mappába kerül, és a telepítő felajánlja, hogy hozzáadja a `PATH` változóhoz.

## Csomagkezelők

Minden csomagtár a `releases.rediacc.com/<format>/<channel>/` alatt található. Az edge csatornához cserélje a `stable` szót `edge`-re.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, RHEL-kompatibilis)**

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

Az **npm** Node.js 24.15 vagy újabb verziót igényel:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Ezek a csomagkezelők csak a CLI-t telepítik. A kiszolgálók operációs rendszereit a [Követelmények](/hu/docs/requirements) oldal sorolja fel; a Rocky 10 és az Alma 10 rendszeren a CLI fut, de ezek kiszolgálóként nem használhatók.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Címkék: `:stable` (vagy `:latest`), `:edge`, és `:<version>` a változatlan, rögzített verzióhoz.

## Frissítés és visszaállás korábbi verzióra

| Feladat | Parancs |
|------|---------|
| Frissítés | `rdc update` |
| Ellenőrzés telepítés nélkül | `rdc update --check-only` |
| Verzió, csatorna és állapot megjelenítése | `rdc update --status` |
| Visszatérés az előző verzióra | `rdc update --rollback` |

## Kiadási csatornák

Egy kiadás hét nappal azután kerül a `stable` csatornára, hogy megjelent az `edge` csatornán; az `edge` a main ágba kerülő minden módosítást megkap. Az előzetes buildek `pr-N` csatornát használnak. A csatorna egyformán érvényes a telepítőszkriptekre, a csomagtárakra, a Docker-címkékre és az `rdc update` parancsra. Az előnyöket és hátrányokat lásd: [Kiadási csatornák](/hu/docs/release-channels).

A telepítőszkriptek alapértelmezése az `edge`, vagy a meglévő konfigurációban már tárolt csatorna. Másik csatornát a szkriptet futtató shell változójában adhat meg:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

A pull request előnézeti oldaláról telepített CLI automatikusan arra az előnézetre van beállítva: a frissítések és a fiókparancsok a `pr-N` csatornát és kiszolgálót követik.

## Távoli binárisfrissítések

A gépet módosító parancsok (például a telepítések, a biztonsági mentések és az `rdc machine setup`) először a megfelelő Rediacc-ügynököt telepítik a gépre. A frissítés nem szakítja meg a forgalmat: az útvonalak a legutóbbi konfigurációjukkal működnek tovább, a meglévő kapcsolatok megmaradnak, az alkalmazáskonténerek pedig érintetlenek. A csak olvasó parancsok soha nem cserélik le az ügynököt, hanem figyelmeztetnek, ha a verziók eltérnek.

A frissítés utáni proxyútvonal-frissítést a `--skip-router-restart` kapcsolóval vagy a `REDIACC_SKIP_ROUTER_RESTART=1` változóval hagyhatja ki.

## Használati adatok
Az `rdc` csak azután küld használati adatokat (például azt, hogy melyik parancs futott, mennyi ideig tartott, és sikertelen volt-e), hogy valaki igent mondott. Egyszer kérdez rá, terminálban, az `rdc auth login` vagy az `rdc config init` futtatásakor. A [Telemetria-szabályzat](/hu/telemetry-policy) mindent felsorol. A válasz bármikor módosítható:

| Feladat | Parancs |
|------|---------|
| Nemleges válasz | `rdc telemetry off` |
| A kérdés újbóli megjelenítése és megválaszolása | `rdc telemetry on` |
| Annak megjelenítése, hogy be van-e kapcsolva, és miért | `rdc telemetry status` |

A válasz ugyanazon felhasználói fiók minden konfigurációjára és minden `rdc` parancsára vonatkozik. Csak az eszközön tárolódik, és soha nem szinkronizálódik. Ha nincs válasz, vagy nem olvasható, az nemnek számít: az `rdc` ekkor nem nyit kapcsolatot a használati adatokhoz. Szkriptet, CI-feladatot vagy AI-ügynököt soha nem kérdez meg, és az `rdc telemetry on` elutasítja őket. A `REDIACC_TELEMETRY_DISABLED=1` és a `CI` környezeti változó igen válasz után is kikapcsolva tartja a használati adatokat.

A kiszolgálón futó Rediacc-ügynök csak akkor küld használati adatokat, ha a szervezet tulajdonosa a portál szervezeti beállításaiban engedélyezte. Ha az `rdc` indítja az ügynököt, az eszközön adott válasznak is igennek kell lennie. Ugyanezen a beállítási oldalon kikapcsolható a használati adatok küldése a szervezet összes számítógépéről, valamint az üzemeltetett konzol statisztikái.

Az eszközön lévő kapcsoló nem terjed ki a következőkre:

- Más személyek, más felhasználói fiókok és más eszközök. Mindegyiknek saját válasza van.
- Az üzemeltetett konzolban vagy proxyn keresztül futó parancsok. A Telemetria-szabályzat leírja, mit rögzítenek ott.
- A már futó munka. A gépen futó feladat megtartja azt a beállítást, amellyel elindult, és egy futó parancs még elküldheti a legutóbbi teljesítményprofilját.

Az ütemezett biztonsági mentések és a gépen futó egyéb időzítők `rdc` nélkül futnak, és nem küldenek használati adatokat.

## Lezárt országok
Az Európai Unió joga miatt ez a szoftver le van zárva Oroszország, Belarusz és Észak-Korea felé. Az ellenőrzés a hálózati cím adott pillanatbeli országát nézi. Senkinek nem kérdez rá az állampolgárságára, és nem vizsgálja, hogy valaki VPN-t vagy Tort használ-e.

| Hely | Letöltés és frissítések | Új fiók | Free licenc | Fizetős megrendelés |
|------|------|------|------|------|
| Oroszország, Belarusz, Észak-Korea | Nem | Nem | Nem | Nem |
| Irán, Szíria, Kuba, Ukrajna megszállt területei | Igen | Igen | Igen | Nem |

Ahol a hozzáférés le van zárva, a válasz 451-es HTTP-állapotkód és egy rövid szöveg. A dokumentáció és a nyilvános forráskód mindenhol elérhető marad.

Ha egy ügyfél Oroszországba, Belaruszba vagy Észak-Koreába utazik:

- A futó alkalmazások tovább futnak. A telepített licencek a saját lejárati dátumukig érvényesek maradnak, a más országokban lévő kiszolgálók pedig a szokásos módon megújítják a sajátjukat.
- A meglévő fiókba továbbra is be lehet jelentkezni.
- A rendszer elutasítja az `rdc update` parancsot, valamint az új vagy megújított licencet, és az üzenet megnevezi az okot.

Ha az elutasítás téves volt, például hibás hálózati cím miatt, írjon a contact@rediacc.com címre.

## Kapcsolódó oldalak

- [Követelmények](/hu/docs/requirements)
- [Gyors kezdés](/hu/docs/quick-start)
- [Kiadási csatornák](/hu/docs/release-channels)
- [Eszközök](/hu/docs/tools)
