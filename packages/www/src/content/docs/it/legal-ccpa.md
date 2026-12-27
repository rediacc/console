---
title: "Conformità CCPA"
description: "Come il modello self-hosted di Rediacc risponde ai requisiti del California Consumer Privacy Act per la protezione dei dati dei consumatori."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: it
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Il California Consumer Privacy Act (CCPA) è una legge statale che attribuisce ai consumatori californiani diritti sui propri dati personali, tra cui il diritto di sapere quali dati vengono raccolti, il diritto di cancellarli e il diritto di opporsi alla loro vendita.

Riferimento: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Mappatura dei diritti dei consumatori

Il CCPA si concentra sui diritti dei consumatori relativi alle informazioni personali. Rediacc è uno strumento self-hosted distribuito sulla propria infrastruttura, non un servizio di terze parti che raccoglie o vende dati dei consumatori. La tabella seguente mappa i diritti CCPA alle modalità con cui Rediacc supporta la conformità della propria organizzazione.

| Diritto CCPA | Requisito | Capacità di Rediacc |
|-----------|-------------|-------------------|
| Diritto di conoscere (1798.100) | Comunicare le categorie e le finalità dei dati raccolti | I log di audit tracciano tutte le operazioni sui dati. Self-hosted: la propria organizzazione mantiene piena visibilità sui dati presenti in ciascun repository. |
| Diritto di cancellazione (1798.105) | Cancellare i dati personali del consumatore su richiesta | `rdc repo delete` arresta un'app e rimuove il suo volume cifrato dopo almeno 7 giorni. Per cancellarlo senza questa attesa, una persona aggiunge `--now` in un terminale. Un fork eliminato viene rimosso subito. [Cancellazione](/it/docs/legal-gdpr#erasure) elenca le copie che restano finché non vengono gestite. |
| Diritto di opposizione (1798.120) | Non vendere né condividere le informazioni personali | I dati dei repository rimangono sui propri server. Rediacc li riceve solo come backup cifrati, se si usa il suo spazio di backup ospitato, e come ciò che leggono il servizio di comandi ospitato e la chat IA, se li si usa. Rediacc non vende informazioni personali. Il config store è cifrato sul client, quindi il suo server non può leggerlo. |
| Sicurezza dei dati (1798.150) | Implementare misure di sicurezza adeguate | Cifratura AES-256 a riposo per ogni repository, isolamento di rete, accesso esclusivo via SSH, daemon Docker isolati, log di audit. Il config store è cifrato sul client. |

## Stato di fornitore di servizi

Rediacc non ha accesso ai dati dei consumatori nei repository, tranne ciò che leggono [il servizio di comandi ospitato](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) e la chat IA quando li si usa. Il team IT della propria organizzazione gestisce Rediacc sulla propria infrastruttura. L'azienda Rediacc riceve però dati dell'account, dati delle licenze e telemetria, come indicato nell'[Informativa sulla privacy](/it/privacy-policy), oltre a configurazioni e backup cifrati se si usa il suo spazio ospitato. Le implicazioni:

- Senza il servizio di comandi ospitato e la chat IA, Rediacc non tratta i dati dei repository che si trovano sulle macchine del cliente
- Per i servizi ospitati, come l'archiviazione di configurazioni e backup, il servizio di comandi ospitato e la chat IA, si applica l'[Accordo sul trattamento dei dati](/it/data-processing-agreement)
- Gli obblighi CCPA sussistono tra la propria organizzazione e i propri consumatori

## Inventario dei dati

Ogni repository Rediacc è un'unità di dati discreta e cifrata con un GUID univoco. È possibile inventariare esattamente quali dati esistono e dove:

- `rdc machine status <machine> --repositories` elenca tutti i repository su una macchina con dimensioni e stato di montaggio
- Ogni repository è isolato a livello di filesystem, di rete e di container
- Le relazioni di fork sono tracciate, consentendo di identificare tutte le copie di un dataset

Il CCPA richiede la mappatura dei dati. Il modello a repository di Rediacc la fornisce: un GUID per dataset, enumerabile per macchina, con la derivazione dei fork tracciata.
