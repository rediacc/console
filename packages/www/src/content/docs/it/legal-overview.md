---
title: "Cosa richiede davvero la conformità"
description: "Come l'architettura self-hosted di Rediacc corrisponde ai principali framework di conformità, e dove la responsabilità resta al cliente."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: it
sourceHash: "20643cfc17a35b36"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

Rediacc gira sulle macchine del cliente. Ogni dato dei repository resta su quelle macchine durante fork, backup e distribuzioni, e il cliente ne è sia titolare sia responsabile del trattamento. Le pagine di questa sezione associano le funzionalità tecniche di Rediacc a normative specifiche, con link al testo ufficiale.

Queste pagine descrivono come l'architettura supporta un requisito. Nessuna di esse è una consulenza legale né una certificazione. Policy, procedure, formazione e audit di terze parti restano a carico del cliente.

## Framework

| Framework | Ambito | Pagina |
|-----------|-------|------|
| GDPR | Protezione dei dati nell'UE | [GDPR](/it/docs/legal-gdpr) |
| SOC 2 | Trust Services Criteria | [SOC 2](/it/docs/legal-soc2) |
| HIPAA | Informazioni sanitarie negli USA | [HIPAA](/it/docs/legal-hipaa) |
| CCPA | Diritti alla privacy in California | [CCPA](/it/docs/legal-ccpa) |
| ISO 27001 | Controlli di sicurezza delle informazioni | [ISO 27001](/it/docs/legal-iso27001) |
| PCI DSS | Dati delle carte di pagamento | [PCI DSS](/it/docs/legal-pci-dss) |
| NIS2 e DORA | Cibersicurezza UE e resilienza finanziaria | [NIS2 e DORA](/it/docs/legal-nis2-dora) |
| Leggi sulla residenza dei dati | PIPL, LGPD, KVKK, PIPA e altre | [Sovranità dei dati](/it/docs/legal-data-sovereignty) |

## Fondamenta comuni

Ogni pagina di framework rimanda alle stesse funzionalità.

- **Cifratura a riposo.** Ogni repository è cifrato a riposo con una propria chiave. Le credenziali dei repository sono conservate nella configurazione locale dell'operatore.
- **Isolamento.** Ogni repository gira nel proprio daemon Docker con la propria rete, quindi i container di repository diversi non comunicano.
- **Fork locali.** `rdc repo fork` crea in pochi secondi una copia sulla stessa macchina, senza trasferimento di rete.
- **Backup cifrato.** `rdc repo push` e `rdc repo pull` spostano volumi cifrati via SSH. Vedi [Destinazioni di backup](/it/docs/backup-destinations).
- **Registro di audit.** Vengono registrati autenticazione, token API, operazioni sull'archivio di configurazione, licenze e operazioni sulle macchine dalla CLI. Gli admin dell'organizzazione li leggono dalla pagina delle attività del portale; un'esportazione è disponibile su richiesta tramite il supporto.
- **Archivio di configurazione facoltativo.** Le configurazioni vengono cifrate sul client prima del caricamento, e il server conserva solo testo cifrato. Vedi [Archivio di configurazione](/it/docs/config-storage).
- **Prove sugli incidenti.** Un piano a pagamento aggiunge record dei flussi di rete per repository, una timeline dell'indagine e i timer degli incidenti. Vedi [Risposta agli incidenti](/it/docs/incident-response).

## Cosa non è coperto

Il servizio account (portale, licenze, registro di audit, archivio di configurazione) è gestito da Rediacc presso Cloudflare, un'azienda statunitense, e tratta dati dell'account come le email dei membri e gli eventi di audit. La regione scelta decide dove risiedono quei dati: vedi [Regioni dei dati](/it/docs/data-regions).

## Accettazione dei Termini

La pagina dei Termini su **/account/terms** registra che un membro ha accettato i Termini di servizio attuali. Compare quando entra in vigore una nuova versione. Un account che ha già accettato vede la versione accettata con un controllo **Continue**.

- **Accept and continue** salva l'accettazione della versione attuale e riporta alla pagina richiesta.
- **Review** apre i Termini di servizio e l'Informativa sulla privacy pubblicati, dall'avviso di aggiornamento e dalla scheda Legal nelle impostazioni dell'account. La scheda elenca anche ogni versione pubblicata e la data di accettazione del membro.

## Correlati

- [Architettura](/it/docs/architecture)
- [Repository](/it/docs/repositories)
- [Sicurezza dell'account](/it/docs/account-security)
