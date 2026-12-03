---
title: "Installimine"
description: "Paigalda, uuenda ja pööra tagasi rdc CLI Linuxis, macOS-is ja Windowsis."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: et
sourceHash: "eb7deb7b51ab8f8d"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Installimine

`rdc` on ainus tööriist, mis paigaldatakse käsitsi, ja see töötab töökohas. Serveripoolse binaarfaili `renet` laadib üles `rdc machine setup`. Vali allpool üks paigaldusviis ja kontrolli seejärel käsuga `rdc --version`.

## Paigaldusskript

Linux ja macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Binaarfail maandub kausta `$HOME/.local/bin`. Lisa see kataloog kestaprofiilis `PATH`-i, kui see puudub.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Binaarfail maandub kausta `%LOCALAPPDATA%\rediacc\bin` ja paigaldaja pakub selle `PATH`-i lisamist.

## Paketihaldurid

Kõik hoidlad asuvad aadressil `releases.rediacc.com/<format>/<channel>/`. Asenda `stable` sõnaga `edge`, et saada edge'i kanal.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, RHEL-ühilduv)**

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

**npm** vajab Node.js 24.15 või uuemat:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Need paketihaldurid paigaldavad ainult CLI. Serveri operatsioonisüsteemid on loetletud lehel [Nõuded](/et/docs/requirements); Rocky ja Alma 10 käitavad CLI-d, kuid mitte serveritena.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Sildid: `:stable` (ka `:latest`), `:edge` ja `:<version>` muutumatu kinnituse jaoks.

## Uuendamine ja tagasipööramine

| Ülesanne | Käsk |
|------|---------|
| Uuenda | `rdc update` |
| Kontrolli paigaldamata | `rdc update --check-only` |
| Näita versiooni, kanalit ja olekut | `rdc update --status` |
| Naase eelmisele versioonile | `rdc update --rollback` |

## Väljalaskekanalid

`stable` saab väljalaske seitsme päeva pärast kanalil `edge`; `edge` saab iga liitmise harusse main. Eelvaateversioonid kasutavad kanalit `pr-N`. Kanal kehtib võrdselt paigaldusskriptidele, paketihoidlatele, Dockeri siltidele ja käsule `rdc update`. Kompromisside kohta vaata [Väljalaskekanalid](/et/docs/release-channels).

Paigaldusskriptid kasutavad vaikimisi kanalit `edge` või olemasolevas konfiguratsioonis juba salvestatud kanalit. Vali teine kanal, seades muutuja skripti käivitavas kestas:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

Pull-requesti eelvaatesaidilt paigaldatud CLI seadistatakse selle eelvaate jaoks automaatselt: uuendused ja kontokäsud järgivad kanalit `pr-N` ja serverit.

## Kaugbinaarfaili uuendused

Käsud, mis muudavad masinat, näiteks juurutused, varukoopiad ja `rdc machine setup`, paigaldavad sinna esmalt sobiva `renet`. Kui binaarfail muutub, taaskäivitub marsruutimisserver ühe kuni kahe sekundiga. Marsruudid teenindavad edasi oma viimasest konfiguratsioonist, olemasolevad ühendused ei mõjuta ja rakenduse konteinereid ei puututa. Ainult lugemise käsud ei asenda kunagi binaarfaili ja prindivad hoiatuse, kui versioonid erinevad.

Jäta taaskäivitus vahele lipuga `--skip-router-restart` või `REDIACC_SKIP_ROUTER_RESTART=1`.

## Seotud

- [Nõuded](/et/docs/requirements)
- [Kiirjuhend](/et/docs/quick-start)
- [Väljalaskekanalid](/et/docs/release-channels)
- [Tööriistad](/et/docs/tools)
