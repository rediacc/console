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
sourceHash: "61018da1d104095c"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Turvamudel: agendid ja poliitika

AI agent ühendub Rediacciga kaug-MCP URL-i kaudu. See leht kirjeldab, milleni see URL ulatub ja millised poliitikad seda piiravad. Laiem mudel on lehel [Turvamudel](/et/docs/security-model).

## Agendid ja kaug-MCP

![Kaug-MCP voog](/img/security-remote-mcp-flow.svg)

Agendi luba on kaug-MCP URL-i taga olev võtmehoidja. See avab ühe konfiguratsiooni või ainult need masinad ja hoidlad, mida luba nimetab. Luba, mis nimetab masinaid, kuid mitte ühtegi hoidlat, ulatub nendes masinates asuvate hoidlateni. See ei kanna kunagi organisatsiooni võtit. Agent loeb kõige rohkem seda, mida loeb tema inimene. Majutatud käsuteenus võib hoida avatud osi oma töömälus kutsete vahel, kuni luba lõpeb ([üksikasjad](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Eluiga.** URL kehtib vaikimisi 7 päeva ja kõige rohkem 30 päeva, seejärel aegub või tühistatakse. Aegunud lubaga klient suunatakse uuesti autoriseerima.
- **Ulatus.** Luba ulatub ühe seadistuseni ühes regioonis (eu, us või asia). Teisele regioonile esitatud URL lükatakse tagasi, nimetades õige regiooni, ning seda ei edastata kunagi. Kohapealsed paigaldused on üks regioon.
- **Kinnitus.** Agent tegutseb ainult seal, kus inimese nõusolek ja poliitika lagi mõlemad seda lubavad. Mõned sammud ootavad inimese kinnitust, teised sammud võivad käivituda ilma küsimata.
- **Piirangud.** Agent ei saa poliitikat muuta, saladuste väärtusi lugeda ega oma luba laiendada.
- **Kahju ulatus.** URL üksi ei ava midagi. Lekkinud juurdepääsumandaat tegutseb selle kasutajana oma ühel konfiguratsioonil, kuni luba aegub või tühistatakse. Tühista luba konto portaalist.

Tööriista väljund jõuab mudelipakkujani, kelle kasutaja ühendab ja keda Rediacc ei vali. Vaata [AI agendi ohutus](/et/docs/ai-agents-safety).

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
- **Poliitikat pole.** Seadistus ilma poliitikakirjeta kasutab rollipõhist vaikimisi: omanikud ja administraatorid võivad tegutseda, liikmed mitte. Käsuteenuse kaudu muudab isegi omanik või administraator originaalrakendust ainult selle ühe sammu jaoks antud pääsuvõtmega. Seda küsitakse veebikonsoolis, ka assistendi kaardil. Ühendatud tehisaru ei muuda ühtegi originaali ja `rdc --proxy` ei saa pääsuvõtit edasi anda.

## Seotud

- [Turvamudel](/et/docs/security-model)
- [AI agendi ohutus](/et/docs/ai-agents-safety)
- [Turvamudel: konsool ja brauser](/et/docs/security-model-console)
