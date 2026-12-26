---
title: Struttura della configurazione
description: Il file di configurazione della CLI, cosa contiene ogni sezione e come modificarlo in sicurezza
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: it
sourceHash: "498de775a1d24bed"
sourceCommit: "763ba7e1c8a4eadada2d986cd1965b48af26d62d"
---

# Struttura della configurazione

Ogni configurazione è un file JSON in `~/.config/rediacc/`. Quella predefinita è `rediacc.json`, e una configurazione con nome usa il proprio nome come nome del file (`production.json`). Gli elementi sono raggruppati per scopo, e il campo di primo livello `schemaVersion` (attualmente `3`) permette alla CLI di rifiutare i file che non comprende.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## Sezioni

| Sezione | Contenuto |
|---|---|
| `id`, `version` | Un UUID fisso e un contatore che aumenta a ogni modifica, usato per rilevare modifiche concorrenti sull'archivio di configurazione |
| `defaults` | Valori predefiniti non sensibili, come `machine`, `language` e `universalUser` |
| `credentials` | La coppia di chiavi SSH, i known hosts e il token API DNS |
| `resources.machines` | Dettagli di connessione SSH di ogni macchina |
| `resources.repositories` | GUID e chiave del disco di ogni repository |
| `resources.backupStrategies` | Pianificazione, modalità, retention e destinazioni |
| `infra` | Impostazioni di certificati e DNS |
| `encryption.mode` | `plaintext` (predefinito) oppure `master-password` |
| `remote` | Presente solo quando la configurazione si sincronizza con l'[archivio di configurazione cifrato](/it/docs/config-storage) |

Con `master-password`, ogni segreto viene cifrato singolarmente, e la richiesta della password compare solo quando un comando legge un segreto, quindi `rdc machine list` non la chiede mai.

## Modificare in sicurezza

Preferisci la CLI a un editor di testo.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` modifica un singolo valore. Per i campi sensibili serve `--current`, che dimostra di conoscere il vecchio valore.
- Un segreto non sta mai sulla riga di comando. `-` lo legge da stdin, così non finisce nella cronologia della shell né nell'elenco dei processi. Ogni chiamata legge un solo valore, quindi `config field unset` rimuove prima quello vecchio, e `--current null` dice poi che non ce n'è nessuno. Un valore che non è un segreto, come una porta, può restare sulla riga di comando.
- `config edit` apre un editor con i segreti oscurati per le persone. `--dump` stampa una copia in sola lettura, sicura per script e agenti.
- `config audit` elenca ogni modifica, rifiuto e rivelazione.

Il file contiene chiavi SSH, chiavi del disco e token, quindi viene scritto con permessi `0600`. Non condividerlo e non inserirlo in un commit. Per impostazione predefinita i campi sensibili sono [oscurati](/it/docs/ai-agents-safety) e compaiono in chiaro solo con `--reveal` su un terminale interattivo.

## Configurazioni sincronizzate

Una configurazione sincronizzata invia solo contenuto cifrato, e il server rifiuta una scrittura che tenta di modificare un valore sensibile senza dimostrare il vecchio valore, oppure che elimina un campo protetto. Vedi [Sicurezza dell'archivio di configurazione](/it/docs/config-storage-security) e il [Modello di sicurezza](/it/docs/security-model).

## Correlati

- [Architettura](/it/docs/architecture)
- [Archivio di configurazione](/it/docs/config-storage)
- [Registrazione e sincronizzazione](/it/docs/config-storage-sync)
