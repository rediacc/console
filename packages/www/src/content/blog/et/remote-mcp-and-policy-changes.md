---
title: "Kaug-MCP: agent, mis loeb ainult seda, mida tema inimene loeb"
description: "Anna AI agendile terminali asemel URL ja see tegutseb samade õigustega nagu inimene, kes selle lõi: üks konfiguratsioon, üks piirkond, lühiealised tokenid."
author: Rediacc
publishedDate: 2026-11-25
updatedDate: 2026-12-17
category: announcement
tags:
  - mcp
  - ai-agents
  - security
  - policy
featured: false
language: et
audience: "Meeskonnad, kes tahavad, et AI agent haldaks nende servereid, andmata talle shelli või peamandaati"
readerProblem: "Infrastruktuuriga ühendatud agent pärib tavaliselt palju rohkem ligipääsu, kui ülesanne vajab, ja lekkinud agendimandaat võib kõik avada."
benefit: "Agent jõuab ühe konfiguratsioonini, oma looja õigustega ja mitte rohkemaga, ning juurdepääs lõpeb iseenesest."
proofSource:
  - packages/www/src/content/docs/en/ai-agents-mcp-remote.md
  - packages/www/src/content/docs/en/ai-agents-safety.md
  - packages/www/src/content/docs/en/security-model.md
sourceHash: "d449abea6d55334a"
sourceCommit: "68b3981089cc7d0510c6f056c3e436bd850372b5"
translatedFrom: en
---

> **Lühidalt.** Meeskondade jaoks, kes tahavad, et AI agent nende serverites töötaks, on mure lihtne: mida agent pärast ühendamist näha ja muuta saab? Kaug-MCP-ga saab agent URL-i, mis ulatub ühe konfiguratsioonini, tegutseb selle looja õigustega ja hoiab tokeneid, mis kehtivad kõige rohkem 1 tunni.
>
> - Üks luba ulatub **ühe konfiguratsioonini** **ühes piirkonnas**.
> - Ligipääsutokenid kehtivad kõige rohkem **1 tunni**, värskendustokenid kõige rohkem **30 päeva** ja kumbki ei ela loast kauem.
> - Loa URL kehtib vaikimisi **7 päeva** ja kõige rohkem **30 päeva**.

## Probleem

Infrastruktuuri haldav AI agent vajab mingit mandaati. Tavalised valikud on kehvad: shellikonto serveris või API-token, mille ulatus on palju laiem kui ülesanne. Mõlemal juhul saab agent lugeda seda, mida tema operaator ei kavatsenud kunagi jagada, ja kopeeritud mandaat töötab edasi, kuni keegi seda märkab.

Turvajuhi küsimus ei ole see, kuidas agent ühendub. See on, milleni agent pärast ühendamist ulatub ja mida leke maksma läheb.

## Mis muutub

Agent ühendub masina asemel URL-iga. Päringuid kannab MCP (Model Context Protocol, standardne viis, kuidas AI kliendid tööriistu kutsuvad) ja tööriistakutsed töötavad organisatsiooni täituril, mitte sülearvutis.

- **Agenti hinnatakse tema inimese järgi.** Organisatsiooni poliitika, mida meeskonna poliitika kitsendab, seab lae. Agent tegutseb ainult seal, kus seda lubavad nii lagi kui ka inimese nõusolek. Ta ei saa poliitikat muuta, saladuste väärtusi lugeda ega oma luba laiendada.
- **Ulatus on üks konfiguratsioon.** Kolme konfiguratsiooniga kasutaja loob kolm luba. Kutse, mis nimetab teist konfiguratsiooni, lükatakse tagasi enne, kui midagi käivitub.
- **Ulatus on üks piirkond.** Luba elab piirkonnas, mis selle lõi. Päringule, mis jõuab teise piirkonda, vastatakse õige URL-iga ja seda edasi ei suunata.
- **Ligipääs lõpeb graafiku järgi.** Tokenid aeguvad koos loaga, tühistatud luba peatub järgmisel tokeni värskendamisel ja värskendustokeni kahekordne esitamine tühistab loa.

Kuidas luba konfiguratsiooni võtmeid kaitseb, kirjeldab [turvamudel](/et/docs/security-model).

## Kuidas see välja näeb

1. Loo kontoportaalis luba ühe konfiguratsiooni jaoks. Vali aegumisaeg, kas ainult lugemiseks või mitte, lubatud tööriistad ning masinate ja hoidlate nimemustrid.
2. Kleebi loa URL MCP klienti.
3. Interaktiivsed kliendid nagu claude.ai logivad sisse OAuthiga. Liideseta agendid kasutavad loa kandjatokenit.

Kohalik server `rdc mcp serve` jääb kättesaadavaks agendile, mis töötab CLI kõrval. See töötab masina ligipääsuga, millel see käib, sama poliitikalae piires.

Kui luba aegub või võti roteeritakse, ebaõnnestuvad agendi kutsed selge veateate ja uuesti autoriseerimise lingiga, nii et vananenud agent peatub, selle asemel et poolikult töötada.

## Tõendid

Neid piiranguid jõustab teenus ja need on kirjas [kaug-MCP viites](/et/docs/ai-agents-mcp-remote):

| Piirang | Väärtus |
|---|---|
| Konfiguratsioone loa kohta | 1 |
| Piirkondi loa kohta | 1 |
| Ligipääsutokeni eluiga | 1 tund või loa järelejäänud aeg, kumb on lühem |
| Värskendustokeni eluiga | 30 päeva või loa järelejäänud aeg, kumb on lühem |
| Loa eluiga | vaikimisi 7 päeva, kõige rohkem 30 päeva |
| Kiirus | 60 kutset minutis, 5 korraga, loa kohta |

## Piirid

- **Lekkinud juurdepääsumandaat tegutseb oma inimesena.** URL üksi ei ava midagi. Kuni luba aegub või tühistatakse, saab lekkinud juurdepääsumandaat teha seda, mida selle looja sai teha selles ühes konfiguratsioonis. See ei ava ühtegi teist organisatsiooni konfiguratsiooni ega midagi väljaspool oma piirkonna täiturit.
- **Tööriistade väljund jõuab mudelipakkujani.** Mida iganes agent loeb, läheb AI pakkujale, kelle kasutaja ühendab. Rediacc seda pakkujat ei vali.
- **Enne seda väljalaset salvestatud poliitika lükatakse tagasi.** Omanik või administraator kirjutab selle uuesti. Majutatud täituri kaudu tehtud konfiguratsioonikirjutusi kontrollitakse enne salvestamist poliitikalae vastu.
- **Kohalikel agentidel on sama lagi.** `rdc config edit` on igale kohalikule agendile keelatud ja ükski keskkonnamuutuja seda ei luba. Selle käivitab inimene terminalis. Üksikuid välju saab endiselt muuta käsuga `rdc config field set`, salajast välja ainult koos selle praeguse väärtusega.

## Järgmine samm

Seadistamine võtab mõne minuti ja algab lehelt [MCP serveri seadistamine](/et/docs/ai-agents-mcp).
