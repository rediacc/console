---
title: "NIS2 in DORA"
description: "Kako Rediacc obravnava zahteve direktive EU NIS2 o kibernetski varnosti in uredbe DORA o digitalni operativni odpornosti."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: sl
sourceHash: "8703b08bc5497725"
---

NIS2 in DORA določata zahteve glede kibernetske varnosti in operativne odpornosti za kritične sektorje in finančni sektor EU. Rediacc zagotavlja tehnične kontrole in dokaze o incidentih. Za razvrstitev med bistvene subjekte, ocene tveganja in prijave ostaja odgovorna organizacija.

## NIS2

[Direktiva (EU) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) zajema »bistvene« in »pomembne« subjekte.

| Zahteva | Zmožnost Rediacc |
|-------------|--------------------|
| Obvladovanje tveganj (člen 21) | Šifriranje v mirovanju za vsak repozitorij, izolacija vsakega repozitorija, dostop do strojev samo prek SSH, revizijski dnevnik. |
| Obvladovanje incidentov (člen 21(2)(b)) | Zapisi o omrežnih tokovih za vsak repozitorij in z njimi časovnica preiskave so načrtovani za plačljive pakete in pri uporabniških računih, ki jih gosti Rediacc, še niso na voljo. Zapisi o tokovih pokažejo količino in cilj, ne vsebine. |
| Neprekinjeno poslovanje (člen 21(2)(c)) | `rdc repo push` in `rdc repo pull` na šifrirane cilje varnostnih kopij ter forki za povrnitev. |
| Dobavna veriga (člen 21(2)(d)) | Podatki repozitorija ostanejo na strojih stranke, razen gostovanih varnostnih kopij in tistega, kar prebereta [gostovana ukazna storitev](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) in klepet z UI. Gostovane varnostne kopije so shranjene šifrirane pri podjetju Cloudflare iz ZDA. Storitev uporabniških računov Rediacc ostane dobavitelj, razen če jo poganja stranka. Pri Rediacc AI je Anthropic še en dobavitelj v verigi. |
| Varnost omrežij (člen 21(2)(e)) | En demon Docker in eno omrežje za vsak repozitorij. |
| Šifriranje (člen 21(2)(h)) | Vsak repozitorij je v mirovanju šifriran z lastnim ključem. Shramba konfiguracij je šifrirana pri odjemalcu. |
| Nadzor dostopa (člen 21(2)(i)) | Ključi SSH, žetoni API z obsegom in vezavo na IP, izbirno dvofaktorsko preverjanje pristnosti. |
| Poročanje o incidentih (člen 23) | Razglasitev incidenta sproži 24-urni in 72-urni rok. Mesec za končno poročilo teče od priglasitve. |

### Poročanje o incidentih

Gumb »Razglasi incident« zabeleži trenutek seznanitve in sproži tri roke: 24 ur za zgodnje opozorilo, 72 ur za priglasitev in en koledarski mesec po priglasitvi za končno poročilo. Podpisano poročilo za vsako stopnjo v PDF, JSON in STIX 2.1, s preslikavo polj na direktivo, je načrtovano in pri uporabniških računih, ki jih gosti Rediacc, še ni na voljo.

Ali je incident pomemben in kaj se pošlje skupini CSIRT ali pristojnemu organu, presodi in prijavi stranka. Glejte [Odziv na incidente](/sl/docs/incident-response) in [Poročila o incidentih](/sl/docs/incident-reports).

## DORA

[Uredba (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) zajema banke, zavarovalnice, investicijska podjetja in ponudnike storitev v zvezi s kriptosredstvi.

| Zahteva | Zmožnost Rediacc |
|-------------|--------------------|
| Obvladovanje tveganj IKT (člen 6) | Šifriranje, izolacija, revizijski dnevnik in varnostne kopije kot plast tehničnih kontrol. |
| Zaščita (člen 9) | Šifriranje v mirovanju za vsak repozitorij, izolacija vsakega repozitorija, dostop samo prek SSH. |
| Zaznavanje (člen 10) | Detektorji anomalij za neobičajen promet so načrtovani in pri uporabniških računih, ki jih gosti Rediacc, še niso na voljo. Revizijski dnevnik omogoča pregled po uporabnikih in ekipah. |
| Odziv in obnovitev (člen 11) | Forki za povrnitev in preizkus obnovitve ter varnostne kopije na več ciljev. |
| Tveganja IKT pri tretjih osebah (členi 28-30) | Podatki repozitorija ostanejo na infrastrukturi ustanove, razen gostovanih varnostnih kopij in tistega, kar prebereta gostovana ukazna storitev in klepet z UI. Gostovane varnostne kopije so shranjene šifrirane pri podjetju Cloudflare iz ZDA. Uporabo storitve uporabniških računov Rediacc je morda še vedno treba registrirati kot storitev IKT. |
| Preizkušanje odpornosti (členi 24-27) | Preizkušajte na forku namesto na produkciji. |

### Preizkušanje na forku

1. Forkajte produkcijski repozitorij z `rdc repo fork`.
2. Zaženite preizkuse na forku.
3. Fork izbrišite z `rdc repo delete name:tag`.

Fork je kopija na istem stroju, ki vsebuje produkcijske podatke, zato zanj veljajo nadzor dostopa in morebitno čiščenje podatkov enako kot za produkcijo.

## Povezane strani

- [Pregled skladnosti](/sl/docs/legal-overview)
- [Cilji varnostnih kopij](/sl/docs/backup-destinations)
- [Odziv na varnostne incidente](/sl/docs/security-incident-response)
