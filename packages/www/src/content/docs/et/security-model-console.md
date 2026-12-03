---
title: "Turvamudel: konsool, masinad ja brauser"
description: "Kuidas käsuteenus, masinapääsmed ja brauser saladusi kaitsevad ning mida ükski lahendus peatada ei suuda."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: et
sourceHash: "af1132aef1930d98"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Turvamudel: konsool, masinad ja brauser

See leht kirjeldab, mis kaitseb veebikonsoolist käivitatud käsku, kuidas inimesed masinatele ligi pääsevad ja mida brauser kaitseb. Laiem mudel on lehel [Turvamudel](/et/docs/security-model).

## Käsuteenus

Käsuteenus käivitab käske [veebikonsooli](/et/docs/web-console) jaoks ([Proxy ja käitaja](/et/docs/proxy-and-executor)).

- Brauser kontrollib teenuse allkirjastatud võtit, mis on kinnitatud veebirakendusse ja CLI-sse, enne kui talle midagi pitseerib.
- Brauseri pitseeritu on seotud seansi, organisatsiooni ja sihtmärgiga.
- Seansid lõpevad 30 minuti jõudeoleku ja kõige rohkem 8 tunni järel.
- Iga käsk ja selle väljund on pitseeritud otsast otsani. Teenus saab ainult selle, mida iga käsk vajab, ja järelevalveta töö saab ainult sellele heaks kiidetud masinad ja hoidlad.
- Masinat, millel pole salvestatud hostiidentiteeti, ei võeta vastu enne, kui administraator selle ühe korra salvestab: skaneeri ja siis kinnita.

Hostitud teenus näeb ainult seda, mida üks käsk vajab, mõne minuti jooksul. Isehostitud teenus ja CLI töötavad organisatsiooni enda hostidel, seega ükski Rediacci süsteem saladust ei näe.

## Masinale ligipääs

Inimesed pääsevad masinatele ligi lühiajaliste masinapääsmetega: SSH-sertifikaadid, mis kehtivad umbes 8 tundi ja mille annab välja administraatorite hallatav autoriteet. Eemaldatud liige kaotab masinale ligipääsu pääsme aegumisel või kohe hädakatkestuse kaudu.

## Brauseris

- Organisatsiooni võti jääb ühte taustatöölisse ja seda ei saa eksportida.
- Lehed näitavad saladusi maskeeritult ja paljastavad ühe väärtuse korraga 2 minutiks.
- Range sisuturbepoliitika lubab skripte ainult veebirakenduse enda päritolust.

## Mida ükski lahendus peatada ei suuda

- Arendaja tööriistad inimese enda avatud brauseris.
- Lehel töötav skript, kui leht on avatud.
- Pahatahtlik veebirakendus, mida serveerib ebausaldusväärne server.
- Brauserilaiendused, millel on lehele ligipääs.

## Seotud

- [Turvamudel](/et/docs/security-model)
- [Veebikonsool](/et/docs/web-console)
- [Proxy ja käitaja](/et/docs/proxy-and-executor)
