---
title: Agentne tegevus
description: Leiud, meeskonna valvur, automatiseeritud vestlused, virnasildid ja „Jaga tagasisidet“ Rediacci veebiportaalis.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: et
sourceHash: "65ce84b8bfcd76de"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

Agentne tegevus muudab meeskonna masinate probleemid tööks, mida meeskond näeb ja mille kallal tegutseda saab. Iga kontrollide leitud probleem, näiteks peatunud konteiner või hilinenud varukoopia, avab ühe jagatud vestluse. Turvateade avab selle asemel juhtumi ja selle vestlus algab, kui liige valib **Paranda tehisintellektiga**. Probleeme leidvad kontrollid on deterministlikud ega kutsu ühtegi mudelit. Mudel käivitub alles pärast inimese klõpsu.

## Leiud

Iga probleem on leid, millel on allikas (nõuanne, tervis, varukoopia, kriminalistika või tagasiside), kood, raskusaste (info, hoiatus, viga või kriitiline) ja subjekt. Leid on avatud, parandamisel, parandatud, edasi lükatud või tagasi lükatud. Leid, mis kaob, märgib oma vestluse lahendatuks ja säilitab selle.

Iga kood vastab parandusklassile, mis piirab agendi iseseisvust:

- **Auto-safe.** Väikese riskiga parandused, näiteks konteineri taaskäivitus või kasutamata tõmmiste trimmimine. Need töötavad, kui meeskonna liige on kohal, ja [järelevalveta akna](/et/docs/agentic-operations-unattended) sees.
- **Auto-with-backup.** Töötab ainult pärast edukat hetktõmmist ja pärast seda, kui inimene on küsimuskaardile vastanud.
- **Operator-only.** Vestlus prindib täpse käsu ega käivita seda kunagi.

Nõuannete parandused ei ole kunagi automaatsed ([Turvanõuanded](/et/docs/security-advisories)).

Server hoiab ainult koode, raskusastmeid, olekuid ja räsitud subjekte. Hoidlate nimed, konteinerite nimed ja logiread jäävad krüptitud vestluse sisusse, loetavaks ainult avatud konfiguratsiooniga. Varukoopia tõrge saabub põhjuskoodina ja selle vabatekstiline üksikasi krüptitakse masinas.

## Meeskonna valvuri sisselülitamine

1. Meeskonna administraator avab meeskonna seaded.
2. Sea kontrolli intervall: väljas (vaikimisi), 15 minutit, 30 minutit, 1 tund või 4 tundi.

Kontrollid töötavad ühe meeskonnaliikme brauseris, kellel on konsool avatud ja lukustamata, ning ilma sellise liikmeta ei tööta midagi. 1-tunnise intervalliga avab konteiner, mis peatus kell 09:10, vestluse kella 10:10 paiku. Korraga käivitab kontrolle ainult üks avatud seanss.

## Automatiseeritud vestlused

Iga uus või muutunud avatud leid avab või uuendab ühe vestluse, mis algab deterministliku tekstiga, näiteks konteiner, väljumiskood ja viimased logiread. Automatiseeritud vestlused jagatakse meeskonnaga ja need on vestlusajaloo jaotises **Automaatsed**, Pinned kohal.

Vastus on nõusolekuklõps, mis käivitab mudeli kasutusel oleva AI pakkuja juures. Auto-safe paranduse puhul märgib **Paranda** leiu kogu meeskonna jaoks parandamisel olevaks ja avab selle vestluse. Assistent küsib sinult enne mõnda sammu, teised sammud võivad käivituda ilma küsimata ([Assistendi vestlus](/et/docs/ai-console#assistant-chat)).

## Virnasildid

Virnasildid nimetavad komponente, mida hoidla käitab, näiteks nginx, postgres või php. Need suunavad turvahoiatused õigele meeskonnale. Need salvestatakse krüptimata ja pärinevad komponentide fikseeritud loendist.

1. Vali hoidlal **Soovita silte**. Lühike agendivestlus loeb compose-faile, tõmmiseid ja töötavaid protsesse. Silt vajab tõendina töötavat protsessi, tõmmise kihti või paigaldatud paketti ning igaüks kannab sellest ühte rida.
2. Kiida iga silt heaks, muuda või lükka tagasi. Enne seda ei salvestata midagi.
3. Või lisa ja eemalda komponente loendist käsitsi, ilma agendita.

## Jaga tagasisidet

**Jaga tagasisidet** asub koostaja plussmenüüs. Pärast käitaja krahhi, ebaõnnestunud käiku või lehe viga näitab vestlus ka seda pakkuvat kaarti ning mudelikutset ei toimu enne kaardi klõpsamist. Agent esitab mõne küsimuse ja koostab seejärel raporti tundlikud üksikasjad eemaldatud kujul. Midagi ei saadeta enne, kui mustand on heaks kiidetud.

Rida vestlusriba all kõlab „Rediacc uses AI and can make mistakes.“ ja viitab sellele lehele.

## Seotud

- [Järelevalveta aken ja masinavõti](/et/docs/agentic-operations-unattended)
- [Turvanõuanded](/et/docs/security-advisories)
- [Tehisintellekt veebiportaalis](/et/docs/ai-console)
