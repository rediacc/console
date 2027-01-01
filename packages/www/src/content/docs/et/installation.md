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
sourceHash: "9f70969f6bd1600f"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Installimine

`rdc` on ainus tööriist, mis paigaldatakse käsitsi, ja see töötab töökohas. Serveris töötava Rediacci agendi paigaldab `rdc machine setup`. Vali allpool üks paigaldusviis ja kontrolli seejärel käsuga `rdc --version`.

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

Käsud, mis muudavad masinat, näiteks juurutused, varukoopiad ja `rdc machine setup`, paigaldavad sinna esmalt sobiva Rediacci agendi. Uuendus ei katkesta liiklust: marsruudid teenindavad edasi oma viimasest konfiguratsioonist, olemasolevaid ühendusi see ei mõjuta ja rakenduse konteinereid ei puututa. Ainult lugemise käsud ei asenda kunagi agenti ja prindivad hoiatuse, kui versioonid erinevad.

Jäta proksi marsruutide värskendamine pärast uuendust vahele lipuga `--skip-router-restart` või `REDIACC_SKIP_ROUTER_RESTART=1`.

## Kasutusandmed

`rdc` saadab kasutusandmeid, näiteks milline käsk käivitati, kui kaua see kestis ja kas see ebaõnnestus, alles siis, kui inimene on jah öelnud. See küsib üks kord terminalis, käsu `rdc auth login` või `rdc config init` ajal. [Telemeetria poliitika](/et/telemetry-policy) loetleb kõik. Vastust saab igal ajal muuta:

| Ülesanne | Käsk |
|------|---------|
| Ütle ei | `rdc telemetry off` |
| Vaata küsimust uuesti ja vasta | `rdc telemetry on` |
| Näita, kas sees või väljas ja miks | `rdc telemetry status` |

Vastus kehtib sama kasutajakonto iga konfiguratsiooni ja iga `rdc` käsu kohta. Seda hoitakse ainult seadmes ja seda ei sünkroonita kunagi. Puuduv või loetamatu vastus loetakse eitavaks: siis ei ava `rdc` kasutusandmete jaoks ühtegi ühendust. Skriptilt, CI töölt ega tehisintellekti agendilt ei küsita kunagi ning `rdc telemetry on` lükkab need tagasi. Keskkonnamuutujad `REDIACC_TELEMETRY_DISABLED=1` ja `CI` hoiavad kasutusandmed väljas ka pärast jah-vastust.

Rediacci agent serveris saadab kasutusandmeid ainult siis, kui organisatsiooni omanik on seda portaali organisatsiooni seadetes lubanud. Kui agendi käivitab `rdc`, peab ka seadmes antud vastus olema jah. Samal lehel saab välja lülitada organisatsiooni kõigi arvutite kasutusandmed ja majutatud konsooli statistika.

Seadme lüliti ei mõjuta:

- Teisi inimesi, teisi kasutajakontosid ega teisi seadmeid. Igaühel on oma vastus.
- Käske, mis töötavad majutatud konsoolis või puhverserveri kaudu. Telemeetria poliitika ütleb, mida seal salvestatakse.
- Tööd, mis juba käib. Masinas töötav töö jätkab seadega, millega see algas, ja töötav käsk võib veel saata oma viimase jõudlusprofiili.

Ajastatud varukoopiad ja muud taimerid masinas töötavad ilma `rdc`-ta ega saada kasutusandmeid.

## Suletud riigid

Euroopa Liidu õigus sulgeb Venemaa, Valgevene ja Põhja-Korea selle tarkvara jaoks. Kontrollitakse võrguaadressi riiki sel hetkel. Kelleltki ei küsita kodakondsust ning VPN-i ega Tori ei otsita.

| Koht | Allalaadimine ja uuendused | Uus konto | Tasuta litsents | Tasuline tellimus |
|------|------|------|------|------|
| Venemaa, Valgevene, Põhja-Korea | Ei | Ei | Ei | Ei |
| Iraan, Süüria, Kuuba, Ukraina okupeeritud alad | Jah | Jah | Jah | Ei |

Suletud koht vastab HTTP olekuga 451 ja lühikese tekstiga. Dokumentatsioon ja avalik lähtekood jäävad kõikjal avatuks.

Kliendile, kes reisib Venemaale, Valgevenesse või Põhja-Koreasse:

- Töötavad rakendused töötavad edasi. Paigaldatud litsentsid kehtivad oma lõppkuupäevani ja teistes riikides asuvad serverid uuendavad enda omi nagu tavaliselt.
- Olemasolevale kontole saab sisse logida.
- `rdc update` ning uus või uuendatud litsents lükatakse tagasi teatega, mis nimetab põhjuse.

Eksliku keeldumise korral, näiteks vale võrguaadressi tõttu, kirjutage aadressil contact@rediacc.com.

## Seotud

- [Nõuded](/et/docs/requirements)
- [Kiirjuhend](/et/docs/quick-start)
- [Väljalaskekanalid](/et/docs/release-channels)
- [Tööriistad](/et/docs/tools)
