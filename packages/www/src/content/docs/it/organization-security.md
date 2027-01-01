---
title: "Sicurezza dell'organizzazione"
description: "Mostra quali membri usano l'autenticazione a due fattori, la richiede a tutta l'organizzazione e ripristina un membro sospeso."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 13.2
language: it
sourceHash: "72a446ccf3fef951"
sourceCommit: "f9bb989b1824d9644c153dc6b7509a8920e4c4ed"
---

# Sicurezza dell'organizzazione

La pagina Sicurezza org del portale imposta protezioni che valgono per tutti i membri di un'organizzazione. Questa pagina tratta lo stato a due fattori dei membri, l'obbligo a due fattori per l'intera organizzazione, i limiti di sessioni del portale, token, deleghe agli agenti e finestre non presidiate, i domini per gli inviti, le email di sicurezza obbligatorie, i tre livelli di sicurezza, la checklist, le modifiche trattenute e l'esportazione per la conformità.

## Stato a due fattori dei membri

Proprietari e admin vedono una colonna 2FA nella pagina Membri. Ogni membro mostra TOTP, Passkey o Nessuno, e il filtro Senza 2FA elenca solo i membri che non hanno né l'uno né l'altro. Un membro che non è proprietario né admin non vede la colonna, e la richiesta dei membri omette il campo.

Una passkey associata a una qualsiasi identità config del membro conta come secondo fattore, come un'app di autenticazione.

## Codici di backup

Dopo che la configurazione della 2FA ha mostrato i codici di backup, il pulsante `Ho salvato i miei codici` registra che il membro li ha conservati. La conferma viene cancellata quando i codici vengono rigenerati. La riga I codici di backup sono salvati della checklist di sicurezza segue la conferma. Vedi [Sicurezza dell'account e API](/it/docs/account-security).

## Richiedere i due fattori

Un proprietario o un admin attiva Richiedi l'autenticazione a due fattori nella pagina Sicurezza org, oppure lo conferma con una passkey su una scheda nella [chat dell'assistente](/it/docs/ai-console#portal-settings-in-the-chat). La modifica richiede tre cose:

- Chi la esegue ha la 2FA attiva. Senza, la richiesta viene rifiutata.
- Una sessione elevata.
- Un periodo di tolleranza da 1 a 30 giorni, 14 per impostazione predefinita. Cambiare la tolleranza più tardi non sposta una scadenza già in corso.

L'attivazione fissa la scadenza al momento dell'attivazione più il periodo di tolleranza, e la pagina mostra quella data prima della conferma. Un'organizzazione che non ha mai toccato l'impostazione ha l'obbligo disattivato.

Ogni modifica scrive un evento `org.security.setting_changed` con il valore precedente e il nuovo. Attivare l'obbligo o accorciare il periodo di tolleranza vale subito; disattivarlo o allungare il periodo allenta l'organizzazione, quindi la modifica viene trattenuta in attesa di approvazione (vedi [Modifiche trattenute](#held-changes)).

## Tolleranza e sospensione

Finché il requisito è attivo, ogni membro si trova in uno di tre stati:

| Stato | Significato |
|---|---|
| Conforme | Ha TOTP o una passkey, oppure è proprietario. |
| Tolleranza | Non ha né l'una né l'altra, e la scadenza non è passata. |
| Sospeso | Non ha né l'una né l'altra, e la scadenza è passata. |

Chi entra dopo l'attivazione dell'obbligo riceve l'intero periodo di tolleranza dal giorno dell'ingresso. I proprietari non vengono mai sospesi.

La sospensione vale solo per quell'organizzazione. Appartenenza, team e dati vengono conservati, e la stessa persona mantiene l'accesso completo nelle organizzazioni che non richiedono i due fattori. Un membro sospeso riceve `ORG_TWO_FACTOR_REQUIRED` a ogni richiesta verso l'organizzazione: pagine del portale, config, token API e concessioni agli agenti. Restano disponibili l'accesso, le impostazioni dell'account, la configurazione dei due fattori, l'elenco delle organizzazioni, il cambio di organizzazione e l'uscita dall'organizzazione.

Nel portale, un membro sospeso vede una schermata di configurazione con un link alle impostazioni dell'account. Nella CLI, il comando si ferma con una riga che indica l'organizzazione e l'URL di configurazione.

## Mail di promemoria

I membri senza 2FA ricevono una mail quando l'obbligo viene attivato e di nuovo 7, 3 e 1 giorni prima della scadenza. Con una tolleranza di 7 giorni o meno si saltano la mail all'attivazione e i promemoria che cadrebbero prima: la prima mail è quella della finestra in cui cade l'attivazione, cioè il promemoria a 7 giorni con una tolleranza da 4 a 7 giorni, quello a 3 giorni con 2 o 3 giorni e quello a 1 giorno con 1 giorno. Dopo la scadenza arriva un avviso di sospensione. Proprietari e admin ricevono alla scadenza un riepilogo con i membri sospesi. Ogni mail viene inviata una sola volta.

## Ripristinare l'accesso

Un membro sospeso attiva TOTP o aggiunge una passkey nelle impostazioni dell'account. L'accesso torna alla richiesta successiva, senza nuovo accesso. Token e concessioni agli agenti di quel membro funzionano di nuovo nello stesso momento.

Il proprietario di un'organizzazione che richiede i due fattori non può disattivare i propri. Prima va disattivato l'obbligo.

Disattivare l'obbligo cancella la scadenza.

## Limiti di sessione

La scheda Limiti della sessione del portale stabilisce quanto dura una sessione del portale:

- **Timeout di inattività.** Da 15 a 10.080 minuti senza premere un tasto né muovere il puntatore. Il polling in background di una scheda aperta non conta come attività.
- **Durata della sessione.** Da 1 a 8.760 ore dall'accesso, con o senza attività.

Entrambi i limiti sono disattivati per impostazione predefinita, e un campo vuoto ne disattiva uno. Chi fa parte di più organizzazioni è vincolato dal limite più severo tra tutte.

Il portale rinnova la propria sessione al massimo ogni 15 minuti, e ogni rinnovo controlla entrambi i limiti. Una sessione oltre un limite termina, la pagina di accesso ne indica il motivo (inattività o durata) e viene scritto un evento `auth.session.expired`. Gli accessi della CLI sono token API, quindi a loro si applica invece il limite dei token qui sotto.

## Limiti per token, deleghe ed esecuzione non presidiata

La scheda Limiti per token, deleghe ed esecuzione non presidiata fissa la durata massima di ogni credenziale nell'organizzazione:

| Limite | Intervallo | Predefinito |
|---|---|---|
| Massimo dei token API | da 1 a 365 giorni | 365 giorni |
| Ogni token API deve scadere | attivo o disattivo | disattivo |
| Massimo delle deleghe agli agenti | da 1 a 30 giorni | 30 giorni |
| Massimo delle finestre non presidiate | da 0 a 24 ore, 0 le disattiva | 24 ore |

Una richiesta oltre un limite viene rifiutata con `ORG_TTL_FLOOR`, che indica il massimo: un token API troppo lungo, un token senza scadenza quando la scadenza è obbligatoria, una delega troppo lunga o una finestra non presidiata oltre il massimo. Una nuova delega a un agente dura 7 giorni, o il massimo se è più breve. Un massimo di 0 ore rifiuta ogni finestra non presidiata. Un token di accesso della CLI termina al più tardi al massimo dei token API.

Abbassare un limite accorcia anche quanto già emesso. Ogni token API e ogni delega più lunghi terminano al nuovo massimo contato da adesso, e una finestra non presidiata aperta termina al suo inizio più il nuovo massimo. Rendere obbligatoria la scadenza dà a ogni token che ne è privo una fine al massimo contato da adesso. Nulla viene mai allungato.

## Domini per gli inviti

La scheda Domini per gli inviti limita chi può entrare. Con un elenco impostato, l'invito a un indirizzo fuori elenco viene rifiutato, e lo stesso vale per l'accettazione di un invito con un indirizzo simile, in entrambi i casi con `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` ammette solo indirizzi di example.com.
- `*.example.com` ammette sottodomini come `eu.example.com`, ma né example.com stesso né un'imitazione come `example.com.evil.io`.
- Il confronto non distingue maiuscole e minuscole.

Un elenco vuoto ammette qualsiasi dominio, ed è l'impostazione predefinita. I membri già presenti fuori elenco restano membri, e gli inviti dei partner non vengono controllati.

## Email di sicurezza obbligatorie

Cinque email di sicurezza sono facoltative per ogni utente: accesso da un nuovo dispositivo, codice del dispositivo approvato, token API creato, blocco dopo accessi falliti e sessione revocata. Un'organizzazione può rendere obbligatoria ciascuna di esse. Un membro che vi ha rinunciato riceve comunque un'email obbligatoria, e la pagina Notifiche mostra il relativo interruttore bloccato con il nome dell'organizzazione che lo richiede. Chi non appartiene a nessuna organizzazione di questo tipo mantiene la propria scelta.

## Livelli di sicurezza

La scheda Livello di sicurezza offre tre preimpostazioni. Standard è ciò che un'organizzazione ha prima di cambiare qualcosa, tranne che per il periodo di tolleranza dei due fattori, che parte da 14 giorni. Rafforzato e Rigoroso fissano ciascuno una soglia più severa per le impostazioni qui sotto. I valori sono scritti come li scrive l'esportazione per la conformità: `off` significa nessun limite, `none` un elenco vuoto e `≤ 60` un tetto in minuti.

| Impostazione | Chiave di esportazione | Standard | Rafforzato | Rigoroso |
|---|---|---|---|---|
| Richiedi l'autenticazione a due fattori | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Periodo di tolleranza per i due fattori (giorni) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Timeout di inattività della sessione (minuti) | `session.idleMinutes` | `off` | `720` | `60` |
| Durata della sessione (ore) | `session.absoluteHours` | `off` | `168` | `24` |
| Durata massima dei token API (giorni) | `token.apiMaxDays` | `365` | `90` | `30` |
| I token API devono scadere | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Durata massima delle autorizzazioni degli agenti (giorni) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Durata massima della finestra non presidiata (ore) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Email di sicurezza obbligatorie | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Blocco per inattività dell'archivio, massimo (minuti) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Finestra di approvazione, massimo (minuti) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Consenti a proprio rischio | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Reinvita dopo un cambio di chiave | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Livello minimo di verifica aggiuntiva | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Modalità IA disattivate | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| Validità del pass SSH (giorni) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Rilevamento del repository da parte di un'altra organizzazione | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

L'impostazione sul rilevamento del repository stabilisce come un'altra organizzazione a pagamento può rilevare un repository vincolato a questa organizzazione: con una prova della chiave del repository e poi 7 o 30 giorni per opporsi, oppure solo con l'approvazione di un proprietario o del supporto. Il rilevamento con una prova non è ancora disponibile, quindi oggi a ogni livello un trasferimento richiede tale approvazione.

Rafforzato e Rigoroso rendono anche obbligatorie alcune email di sicurezza. Le impostazioni dell'archivio di configurazione valgono solo per un'organizzazione che ne ha uno. Una preimpostazione non tocca mai le protezioni della checklist, come l'obbligo di passkey o il contatto di sicurezza.

## Personalizzato e livello raggiunto

La scheda mostra l'etichetta attuale e il livello che l'organizzazione raggiunge. Il livello raggiunto è il più alto di cui i valori attuali rispettano ogni soglia. L'etichetta è il livello applicato finché ogni sua soglia è rispettata. Un'impostazione portata a un valore più permissivo della soglia del livello applicato fa passare l'etichetta a Personalizzato, mentre rendere un'impostazione più severa di un livello mantiene l'etichetta. In Personalizzato ogni impostazione si cambia singolarmente.

Un'organizzazione che non ha mai applicato un livello riceve una sola volta il livello che raggiunge; nulla di ciò che ha impostato cambia.

## Anteprima e applicazione

La scelta di un livello mostra un'anteprima prima che cambi qualcosa: ogni impostazione che si sposta, con il valore vecchio e quello nuovo, e l'impatto:

- i membri senza autenticazione a due fattori e il periodo di tolleranza che ricevono;
- le sessioni che terminano al rinnovo successivo, e i loro membri;
- i token API e le deleghe agli agenti che vengono accorciati, e le finestre non presidiate che terminano;
- i membri le cui email disattivate diventano obbligatorie;
- le scelte di blocco per inattività dei membri che vengono ridotte.

La conferma applica esattamente il piano dell'anteprima e richiede una sessione elevata. Se un valore è cambiato dopo l'anteprima, l'applicazione viene rifiutata con `LEVEL_PREVIEW_STALE` e serve una nuova anteprima. Ogni impostazione che il piano rende più severa vale subito; quelle che allenta attendono insieme come un'unica modifica trattenuta. Il minimo di verifica aggiuntiva e l'elenco delle modalità IA fanno parte della policy sigillata dell'archivio di configurazione, che il server non può scrivere: l'applicazione li lascia in sospeso finché non vengono salvati da un archivio di configurazione sbloccato. Il livello viene registrato solo quando è applicato per intero: finché un passaggio è in sospeso o una modifica è trattenuta, l'etichetta continua a seguire il livello registrato in precedenza (vedi [Personalizzato e livello raggiunto](#custom-and-meets)), e applicare di nuovo il livello una volta completata quella parte lo registra.

## Checklist di sicurezza

La scheda Checklist di sicurezza elenca le protezioni che nessuna preimpostazione imposta, ciascuna con uno stato e, finché resta aperta, un link per risolverla:

- una passkey obbligatoria per sbloccare l'archivio di configurazione;
- una chiave di approvazione separata;
- l'isolamento dei team e la sua applicazione sulla macchina;
- un contatto di sicurezza;
- il recupero del proprietario: un secondo proprietario o amministratore, oppure uno slot del kit di recupero del proprietario;
- i codici di backup salvati dal proprietario e da ogni amministratore che usa un'app di autenticazione;
- l'autenticazione a due fattori per ogni proprietario e amministratore;
- i domini per gli inviti impostati.

Una riga è completata, da fare, non ancora disponibile (una protezione che Rediacc per ora non offre, come una allowlist di IP o un'esportazione di audit) o non applicabile (una riga dell'archivio di configurazione in un'organizzazione senza archivio, oppure l'isolamento dei team in un'organizzazione che non vi è mai passata, poiché il passaggio non è disponibile in questa versione). L'[accesso unico (SSO)](/it/docs/single-sign-on), SCIM e i domini verificati sono facoltativi: ciascuno è completato quando è in uso, prima non è applicabile e non cambia il punteggio. Il punteggio è il peso raggiunto sul peso applicabile, su 100, tra le righe e ogni impostazione di livello; un'impostazione di livello conta come raggiunta dalla soglia di Rafforzato in su.

## Modifiche trattenute

Una modifica che allenta un'impostazione di livello non vale subito, da qualunque pagina arrivi: le impostazioni dell'organizzazione, le impostazioni di sessione, approvazione e pass SSH dell'archivio di configurazione, Consenti a proprio rischio, l'interruttore di nuovo invito, il record della policy o l'applicazione di un livello. Allo stesso modo sono trattenuti due tipi di impostazioni senza livello: l'interruttore contro le eliminazioni da parte delle IA collegate e i limiti su chi può raggiungere le app. La risposta è HTTP 202 con i valori invariati, e la scheda Modifiche di sicurezza in sospeso mostra la modifica.

- Un secondo proprietario o amministratore, diverso da chi l'ha proposta, la approva con l'autenticazione a due fattori e una sessione elevata, e vale subito.
- Un'organizzazione senza un secondo proprietario o amministratore la applica dopo 24 ore, a meno che un proprietario o un amministratore non la annulli prima.
- Una modifica trattenuta scade dopo 7 giorni e non applica nulla.

Un irrigidimento vale subito. L'obbligo di passkey, la chiave di approvazione separata e i domini per gli inviti valgono subito in entrambe le direzioni. Proporre qualsiasi modifica richiede l'autenticazione a due fattori di chi la propone.

## Avvisi di deriva

Quando si applica un allentamento, o l'etichetta passa a Personalizzato, un evento `org.security.posture_drift` registra l'etichetta vecchia e quella nuova, le impostazioni, chi ha agito e chi ha approvato. Ogni proprietario riceve un avviso, e ogni proprietario e il contatto di sicurezza ricevono un'email. L'avviso è obbligatorio: nessuna preferenza di notifica lo disattiva.

## Esportazione per la conformità

La scheda Esportazione per la conformità scarica, per proprietari e amministratori, un file JSON o CSV: una riga per impostazione con il valore attuale, il valore a ciascun livello, l'etichetta e il livello raggiunto, i controlli SOC 2 e ISO 27001 e l'ultima modifica con chi ha agito e chi ha approvato, poi le righe della checklist e il punteggio. Ogni download scrive un evento `org.security.exported`. Le pagine [SOC 2](/it/docs/legal-soc2) e [ISO 27001](/it/docs/legal-iso27001) collegano ogni chiave di esportazione ai suoi controlli.
