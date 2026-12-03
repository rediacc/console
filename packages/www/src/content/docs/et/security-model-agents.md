---
title: "Turvamudel: agendid ja poliitika"
description: "Milleni agendi luba ja kaug-MCP URL ulatub, kui kaua need kehtivad ning kuidas organisatsiooni ja meeskonna poliitika neid piirab."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: et
sourceHash: "e75f616249e22a30"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Turvamudel: agendid ja poliitika

Tehisintellekti agent ühendub Rediacciga kaug-MCP URL-i kaudu. See leht kirjeldab, milleni see URL ulatub ja millised poliitikad seda piiravad. Laiem mudel on lehel [Turvamudel](/et/docs/security-model).

## Agendid ja kaug-MCP

![Kaug-MCP voog](/img/security-remote-mcp-flow.svg)

Agendi luba on kaug-MCP URL-i taga olev võtmehoidja. See kannab ühe seadistuse võtit ja poliitikavõtmeid, mitte kunagi organisatsiooni võtit, nii et agent loeb täpselt seda, mida tema inimene loeb.

- **Eluiga.** URL kehtib vaikimisi 7 päeva ja kõige rohkem 30 päeva, seejärel aegub või tühistatakse. Aegunud lubaga klient suunatakse uuesti autoriseerima.
- **Ulatus.** Luba ulatub ühe seadistuseni ühes regioonis (eu, us või asia). Teisele regioonile esitatud URL lükatakse tagasi, nimetades õige regiooni, ning seda ei edastata kunagi. Kohapealsed paigaldused on üks regioon.
- **Kinnitus.** Agent tegutseb ainult seal, kus inimese nõusolek ja poliitika lagi mõlemad seda lubavad. Iga ohtlik käsk, mida ta pakub, ootab inimese kinnitust.
- **Piirangud.** Agent ei saa poliitikat muuta, saladuste väärtusi lugeda ega oma luba laiendada.
- **Kahju ulatus.** Lekkinud URL tegutseb selle kasutajana oma ühel seadistusel, kuni see aegub või tühistatakse. Tühista see konto portaalist.

Tööriista väljund jõuab mudelipakkujani, kelle kasutaja ühendab ja keda Rediacc ei vali. Vaata [Tehisintellekti agendi ohutus](/et/docs/ai-agents-safety).

### Kohapeal

Kohapealsetes paigaldustes pole teel hostitud komponenti. Hostiligipääs asendab hostitud teenuse piiri ning tööriistakutsed käivad kliendi enda käsuteenusel.

## Poliitika

![Poliitika lagi](/img/security-policy-ceiling.svg)

Agent tegutseb ainult seal, kus inimese nõusolek ning organisatsiooni ja meeskonna poliitika ühisosa seda lubavad.

Poliitika on eraldi pitseeritud kirje. Server ei saa seda lugeda ning taasesitatud või vahetatud kirje ei läbi terviklikkuse kontrolli.

- **Kes kirjutab.** Organisatsiooni poliitikat kirjutab ainult organisatsiooni omanik või administraator. Meeskonna poliitikat kirjutab meeskonna administraator, omanik või administraator.
- **Kuidas.** Kirjutamine vajab kaheastmelist autentimist, kõrgendatud seanssi ja kinnitust.
- **Kes loeb.** Iga liige ja iga teda teenindav käsuteenus.
- **Lukud.** Seadet, mille organisatsioon lukustab, ignoreeritakse meeskonna poliitikas.
- **Poliitikat pole.** Seadistus ilma poliitikakirjeta kasutab rollipõhist vaikimisi: omanikud ja administraatorid võivad tegutseda, liikmed mitte.

## Seotud

- [Turvamudel](/et/docs/security-model)
- [Tehisintellekti agendi ohutus](/et/docs/ai-agents-safety)
- [Turvamudel: konsool ja brauser](/et/docs/security-model-console)
