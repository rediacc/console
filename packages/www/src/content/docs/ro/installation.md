---
title: "Instalare"
description: "Instalați și actualizați CLI-ul rdc pe Linux, macOS și Windows sau reveniți la versiunea anterioară."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: ro
sourceHash: "9f70969f6bd1600f"
---

# Instalare

`rdc` este singurul instrument care se instalează manual și rulează pe stația de lucru. Agentul Rediacc de pe server este instalat de `rdc machine setup`. Alegeți mai jos o metodă de instalare, apoi verificați-o cu `rdc --version`.

## Scriptul de instalare

Linux și macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Fișierul binar ajunge în `$HOME/.local/bin`. Dacă directorul lipsește din `PATH`, adăugați-l în profilul shell-ului.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Fișierul binar ajunge în `%LOCALAPPDATA%\rediacc\bin`, iar programul de instalare se oferă să îl adauge în `PATH`.

## Managere de pachete

Toate depozitele de pachete se află sub `releases.rediacc.com/<format>/<channel>/`. Pentru canalul edge, înlocuiți `stable` cu `edge`.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, compatibile RHEL)**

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

**npm** necesită Node.js 24.15 sau mai nou:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Aceste managere de pachete instalează numai CLI-ul. Sistemele de operare pentru servere sunt enumerate în [Cerințe](/ro/docs/requirements). Rocky și Alma 10 rulează CLI-ul, dar nu pot fi folosite ca servere.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Etichete: `:stable` (și `:latest`), `:edge` și `:<version>` pentru o versiune fixată, care nu se schimbă.

## Actualizare și revenire

| Sarcină | Comandă |
|------|---------|
| Actualizare | `rdc update` |
| Verificare fără instalare | `rdc update --check-only` |
| Afișarea versiunii, a canalului și a stării | `rdc update --status` |
| Revenire la versiunea anterioară | `rdc update --rollback` |

## Canale de lansare

`stable` primește o versiune după șapte zile pe `edge`, iar `edge` primește fiecare modificare integrată în main. Versiunile de previzualizare folosesc un canal `pr-N`. Canalul se aplică la fel scripturilor de instalare, depozitelor de pachete, etichetelor Docker și comenzii `rdc update`. Pentru compromisurile fiecăruia, vedeți [Canale de lansare](/ro/docs/release-channels).

Scripturile de instalare folosesc implicit `edge` sau canalul deja salvat într-o configurație existentă. Pentru alt canal, setați variabila în shell-ul care rulează scriptul:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

Un CLI instalat de pe un site de previzualizare al unui pull request este configurat automat pentru acea previzualizare: actualizările și comenzile de cont urmează canalul `pr-N` și serverul respectiv.

## Actualizarea fișierului binar de pe server

Comenzile care modifică un sistem, de exemplu implementările, backupurile și `rdc machine setup`, instalează mai întâi pe el agentul Rediacc potrivit. Actualizarea nu întrerupe traficul: rutele funcționează în continuare după ultima configurație, conexiunile existente nu sunt afectate, iar containerele aplicațiilor rămân neatinse. Comenzile care doar citesc nu înlocuiesc niciodată agentul și afișează un avertisment când versiunile diferă.

Ca să săriți peste reîmprospătarea rutelor din proxy după o actualizare, folosiți `--skip-router-restart` sau `REDIACC_SKIP_ROUTER_RESTART=1`.

## Date de utilizare

`rdc` trimite date de utilizare, de exemplu ce comandă a rulat, cât a durat și dacă a eșuat, numai după ce o persoană a fost de acord. Întreabă o singură dată, într-un terminal, la `rdc auth login` sau `rdc config init`. [Politica de telemetrie](/ro/telemetry-policy) enumeră tot ce se trimite. Răspunsul poate fi schimbat oricând:

| Sarcină | Comandă |
|------|---------|
| Refuz | `rdc telemetry off` |
| Afișarea din nou a întrebării și răspuns | `rdc telemetry on` |
| Afișarea stării, activat sau dezactivat, și a motivului | `rdc telemetry status` |

Răspunsul este valabil pentru toate configurațiile și toate comenzile `rdc` ale aceluiași cont de utilizator. Se păstrează numai pe dispozitiv și nu se sincronizează niciodată. Lipsa unui răspuns sau un răspuns care nu poate fi citit înseamnă refuz: `rdc` nu deschide atunci nicio conexiune pentru date de utilizare. Un script, un job CI sau un agent AI nu este întrebat niciodată, iar `rdc telemetry on` refuză astfel de apeluri. Variabilele de mediu `REDIACC_TELEMETRY_DISABLED=1` și `CI` țin datele de utilizare dezactivate chiar și după un acord.

Agentul Rediacc de pe un server trimite date de utilizare numai dacă proprietarul organizației a permis acest lucru în setările organizației din portal. Când `rdc` pornește agentul, răspunsul de pe dispozitiv trebuie să fie și el afirmativ. Aceeași pagină de setări dezactivează datele de utilizare pentru toate computerele organizației, precum și statisticile consolei găzduite.

Comutatorul de pe un dispozitiv nu are efect asupra:

- altor persoane, altor conturi de utilizator și altor dispozitive. Fiecare are propriul răspuns.
- comenzilor care rulează în consola găzduită sau printr-un proxy. Politica de telemetrie spune ce se înregistrează acolo.
- operațiunilor aflate deja în execuție. Un job de pe un sistem păstrează setarea cu care a pornit, iar o comandă în execuție mai poate trimite ultimul său profil de performanță.

Backupurile programate și alte temporizatoare de pe un sistem rulează fără `rdc` și nu trimit date de utilizare.

## Țări fără acces

Conform legislației Uniunii Europene, acest software nu este accesibil în Rusia, Belarus și Coreea de Nord. Se verifică țara adresei de rețea din acel moment. Nimeni nu este întrebat ce cetățenie are și nu se caută VPN sau Tor.

| Loc | Descărcare și actualizări | Cont nou | Licență gratuită | Comandă plătită |
|------|------|------|------|------|
| Rusia, Belarus, Coreea de Nord | Nu | Nu | Nu | Nu |
| Iran, Siria, Cuba, părțile ocupate ale Ucrainei | Da | Da | Da | Nu |

Un punct de acces blocat răspunde cu codul de stare HTTP 451 și un text scurt. Documentația și codul sursă public rămân accesibile peste tot.

Pentru un client care călătorește în Rusia, Belarus sau Coreea de Nord:

- Aplicațiile pornite continuă să ruleze. Licențele instalate rămân valabile până la data lor de expirare, iar serverele din alte țări și le reînnoiesc ca de obicei.
- Conectarea la un cont existent funcționează.
- `rdc update` și o licență nouă sau reînnoită sunt refuzate, cu un mesaj care spune motivul.

După un refuz din greșeală, de exemplu din cauza unei adrese de rețea greșite, scrieți la contact@rediacc.com.

## Pagini conexe

- [Cerințe](/ro/docs/requirements)
- [Pornire rapidă](/ro/docs/quick-start)
- [Canale de lansare](/ro/docs/release-channels)
- [Instrumente](/ro/docs/tools)
