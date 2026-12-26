---
title: "Installazione"
description: "Installa, aggiorna ed esegui il rollback della CLI rdc su Linux, macOS e Windows."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: it
sourceHash: "9f70969f6bd1600f"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Installazione

`rdc` è l'unico strumento da installare a mano, e gira sulla workstation. L'agente Rediacc sul server viene installato da `rdc machine setup`. Scegli uno dei metodi di installazione qui sotto, poi verifica con `rdc --version`.

## Script di installazione

Linux e macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Il binario viene collocato in `$HOME/.local/bin`. Aggiungi quella directory al `PATH` nel profilo della shell se manca.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Il binario viene collocato in `%LOCALAPPDATA%\rediacc\bin`, e l'installer propone di aggiungerlo al `PATH`.

## Gestori di pacchetti

Tutti i repository si trovano sotto `releases.rediacc.com/<format>/<channel>/`. Sostituisci `stable` con `edge` per il canale edge.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, compatibili con RHEL)**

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

**npm** richiede Node.js 24.15 o successivo:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Questi gestori di pacchetti installano solo la CLI. Per i sistemi operativi supportati come server vedi [Requisiti](/it/docs/requirements); Rocky e Alma 10 eseguono la CLI ma non come server.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Tag: `:stable` (anche `:latest`), `:edge` e `:<version>` per un blocco immutabile.

## Aggiornare ed eseguire il rollback

| Operazione | Comando |
|------|---------|
| Aggiornare | `rdc update` |
| Controllare senza installare | `rdc update --check-only` |
| Mostrare versione, canale e stato | `rdc update --status` |
| Tornare alla versione precedente | `rdc update --rollback` |

## Canali di rilascio

`stable` riceve una release dopo sette giorni su `edge`; `edge` riceve ogni merge su main. Le build di anteprima usano un canale `pr-N`. Il canale vale allo stesso modo per gli script di installazione, i repository dei pacchetti, i tag Docker e `rdc update`. Vedi [Canali di rilascio](/it/docs/release-channels) per i compromessi.

Gli script di installazione usano `edge` per impostazione predefinita, oppure il canale già memorizzato in una configurazione esistente. Per selezionare un altro canale, imposta la variabile nella shell che esegue lo script:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

Una CLI installata da un sito di anteprima di una pull request viene configurata automaticamente per quell'anteprima: aggiornamenti e comandi dell'account seguono il canale e il server `pr-N`.

## Aggiornamenti remoti del binario

Ogni comando che modifica una macchina, come deploy, backup e `rdc machine setup`, vi installa prima l'agente Rediacc corrispondente. L'aggiornamento non interrompe il traffico: le route continuano a servire dall'ultima configurazione, le connessioni esistenti non sono influenzate e i container applicativi non vengono toccati. Un comando di sola lettura non sostituisce mai l'agente e stampa un avviso quando le versioni differiscono.

Salta l'aggiornamento delle route del proxy dopo un aggiornamento con `--skip-router-restart` oppure `REDIACC_SKIP_ROUTER_RESTART=1`.

## Dati di utilizzo

`rdc` invia dati di utilizzo, per esempio quale comando è stato eseguito, quanto è durato e se è fallito, solo dopo che una persona ha detto sì. Lo chiede una volta in un terminale, durante `rdc auth login` o `rdc config init`. La [Politica di telemetria](/it/telemetry-policy) elenca tutto. La risposta si può cambiare in qualsiasi momento:

| Attività | Comando |
|------|---------|
| Dire di no | `rdc telemetry off` |
| Rivedere la domanda e rispondere | `rdc telemetry on` |
| Mostrare se sono attivi e perché | `rdc telemetry status` |

La risposta vale per ogni configurazione e ogni comando `rdc` dello stesso account utente. È salvata solo sul dispositivo e non viene mai sincronizzata. Nessuna risposta, o una illeggibile, conta come un no: in quel caso `rdc` non apre alcuna connessione per i dati di utilizzo. A uno script, un job CI o un agente IA non viene mai chiesto nulla, e `rdc telemetry on` li rifiuta. Le variabili d'ambiente `REDIACC_TELEMETRY_DISABLED=1` e `CI` tengono i dati di utilizzo disattivati anche dopo un sì.

L'agente Rediacc su un server invia dati di utilizzo solo quando il proprietario dell'organizzazione lo ha consentito nelle impostazioni dell'organizzazione del portale. Quando è `rdc` ad avviare l'agente, anche la risposta sul dispositivo deve essere sì. La stessa pagina disattiva i dati di utilizzo di tutti i computer dell'organizzazione e le statistiche della console ospitata.

L'interruttore di un dispositivo non raggiunge:

- Altre persone, altri account utente e altri dispositivi. Ognuno ha la propria risposta.
- I comandi eseguiti nella console ospitata o tramite un proxy. La Politica di telemetria dice che cosa viene registrato lì.
- Il lavoro già in corso. Un job su una macchina mantiene l'impostazione con cui è partito, e un comando in esecuzione può ancora inviare il suo ultimo profilo delle prestazioni.

I backup pianificati e gli altri timer su una macchina funzionano senza `rdc` e non inviano dati di utilizzo.

## Paesi chiusi

Il diritto dell'Unione Europea chiude Russia, Bielorussia e Corea del Nord a questo software. Il controllo guarda il Paese dell'indirizzo di rete in quel momento. A nessuno viene chiesta la nazionalità e non si cercano VPN o Tor.

| Luogo | Download e aggiornamenti | Nuovo account | Licenza gratuita | Ordine a pagamento |
|------|------|------|------|------|
| Russia, Bielorussia, Corea del Nord | No | No | No | No |
| Iran, Siria, Cuba, le parti occupate dell'Ucraina | Sì | Sì | Sì | No |

Un accesso chiuso risponde con lo stato HTTP 451 e un breve testo. La documentazione e il codice sorgente pubblico restano aperti ovunque.

Per un cliente che viaggia in Russia, Bielorussia o Corea del Nord:

- Le app in esecuzione continuano. Le licenze installate restano valide fino alla propria data di fine e i server in altri Paesi rinnovano le loro come sempre.
- L'accesso a un account esistente funziona.
- `rdc update` e una licenza nuova o rinnovata vengono rifiutati con un messaggio che indica il motivo.

Dopo un rifiuto per errore, per esempio a causa di un indirizzo di rete sbagliato, scrivere a contact@rediacc.com.

## Correlati

- [Requisiti](/it/docs/requirements)
- [Quick Start](/it/docs/quick-start)
- [Canali di rilascio](/it/docs/release-channels)
- [Strumenti](/it/docs/tools)
