---
title: "Avvisi di sicurezza: controlli e correzioni"
description: "Il controllo di esposizione e le strategie di correzione che l'agente propone per un repository interessato, cosa fa ciascuna ai dati e le domande poste prima di un fork di prova."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: it
sourceHash: "3d13867263b71051"
sourceCommit: "fbaba986ab16064d5a009ec985e70b8ca47ba65d"
---

# Avvisi di sicurezza: controlli e correzioni

Il controllo di esposizione dice se un repository è interessato. Le strategie qui sotto sono le correzioni definite per un repository interessato, ciascuna con la perdita di dati indicata. La scheda di domande che le propone nell'agente e l'approvazione di una correzione da parte di un amministratore del team ([Avvisi di sicurezza](/it/docs/security-advisories#approvals)) sono pianificate e non ancora collegate: oggi una strategia si esegue con i comandi `rdc` che nomina.

## Controllo di esposizione

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Il controllo esegue la sonda dell'avviso sui container, senza alcuna chiamata a un modello. Una sonda legge una versione, un valore d'ambiente, una corrispondenza di configurazione oppure l'esposizione di un container, usando solo binari in allowlist, e la sua firma viene verificata per prima. Ogni container ottiene un verdetto.

| Verdetto | Significato |
|---|---|
| Exposed | Interessato e raggiungibile |
| Vulnerable, unreachable | Interessato ma non raggiungibile |
| Unaffected | Non interessato |
| Unknown | Non è stato possibile leggerlo; mai considerato sicuro |

Il comando termina con `1` quando un repository non è stato leggibile.

## Strategie

| Strategia | Cosa succede | Perdita di dati |
|---|---|---|
| Prova su un fork, poi applica sul posto | La correzione viene eseguita prima su un fork, poi sul repository dopo uno snapshot. Consigliata | Nessuna in caso di successo. Un rollback perde le scritture successive |
| Sul posto con snapshot | Snapshot, applicazione, verifica. Per aggiornamenti a livello di patch | Un rollback perde le scritture successive |
| Correzione su un fork, poi promozione | Il fork viene promosso e i vecchi dati conservati come fork di backup | Le scritture tra il fork e la promozione |
| Promozione con blocco delle scritture | Le scritture si bloccano, un fork finale viene corretto e promosso, poi le scritture riprendono | Nessuna. Il fermo equivale al blocco |
| Promozione con recupero | Le modifiche successive al fork vengono unite prima della promozione | Possibile, perché l'unione opera sui file. Non per i repository con volumi di database; per ora nulla lo impone |
| Blue-green con cambio di route | Il traffico passa al fork corretto e può tornare indietro subito | Le scritture che il fork non ha visto |
| Canary | Una quota ponderata di traffico va prima all'immagine corretta. Solo repository di cluster | Nessuna |
| Prima il backup | Backup, applicazione sul posto, ripristino in caso di errore | Un ripristino perde le scritture successive |
| Mitigazione senza aggiornamento | Una modifica di configurazione rimuove la causa scatenante | Disponibilità, non dati |
| Salta, rimanda o accetta il rischio | Lo stato del caso cambia con un motivo | Nessuna |

## Prima di un fork di prova

Pianificato: l'agente porrà due domande prima di un fork di prova, consigliando la scelta più restrittiva, e mostrerà il prompt della correzione in sola lettura nella chat come "Prompt from Rediacc, revision N". Fino ad allora entrambe si impostano a mano:

1. **Egress di rete** del fork: un nuovo fork riceve `registry`, quindi il fork stesso non raggiunge nulla all'esterno e solo il suo daemon Docker scarica le immagini. Il fork stesso può comunque risolvere i nomi tramite i name server della sua macchina, e `none` mette fine anche a questo. `rdc repo policy set <fork> --egress` imposta `none`, `registry`, `open` o un elenco di host (il fork raggiunge gli host elencati), vedi [Egress dei fork](/it/docs/repositories-limits#fork-egress).
2. **Mount dei dati**: `rdc repo fork --read-only` esegue i container del fork su una vista in sola lettura dei suoi dati.

## Scegliere

- Preferisci la prova quando il repository contiene dati che non si possono ricostruire.
- Usa un blocco delle scritture quando nessuna scrittura può andare persa ed è accettabile un breve fermo.
- Usa la mitigazione quando non esiste ancora una versione corretta.

## Correlati

- [Avvisi di sicurezza](/it/docs/security-advisories)
- [Fork](/it/docs/repositories)
- [Backup e ripristino](/it/docs/backup-restore)
