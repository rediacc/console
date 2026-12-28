---
title: "Skladnost z GDPR"
description: "Kako lastno gostovana arhitektura Rediacc ustreza zahtevam GDPR za varstvo podatkov in zasebnost."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: sl
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Splošna uredba o varstvu podatkov (GDPR) ureja, kako se zbirajo, obdelujejo in hranijo osebni podatki posameznikov v EU. Celotno besedilo: [Uredba (EU) 2016/679](https://gdpr-info.eu/).

Rediacc gostite sami, zato podatki repozitorijev ostanejo na strankinih strojih, stranka pa odloča, kaj vsebujejo. Ta stran ustrezne člene poveže z delovanjem izdelka. Pravna odgovornost ostane pri upravljavcu.

## Preslikava členov

| Člen | Zahteva | Zmožnost Rediacc |
|---------|-------------|--------------------|
| [Čl. 5](https://gdpr-info.eu/art-5-gdpr/), načela | Najmanjši obseg podatkov, celovitost, zaupnost | Forki nastanejo na istem stroju brez prenosa po omrežju. Vsak repozitorij je v mirovanju šifriran z lastnim ključem. |
| [Čl. 17](https://gdpr-info.eu/art-17-gdpr/), izbris | Izbris osebnih podatkov na zahtevo | `rdc repo delete` ustavi aplikacijo, njen stroj pa odstrani disk po vsaj 7 dneh ali takoj, ko oseba doda `--now`. Glejte Izbris spodaj. |
| [Čl. 25](https://gdpr-info.eu/art-25-gdpr/), vgrajeno varstvo | Privzeto varstvo zasebnosti | Šifriranje je vedno vklopljeno. Repozitoriji so izolirani drug od drugega. Shramba konfiguracij se šifrira na odjemalcu. |
| [Čl. 28](https://gdpr-info.eu/art-28-gdpr/), obdelovalec | Obdelava pri tretji osebi | Forki in kloni ostanejo na strankinih strojih. Varnostne kopije gredo na cilje, ki jih izbere stranka; gostovana shramba Rediacc teče pri Cloudflare, ameriškem podjetju, in jih prejme šifrirane. Za tisto, kar prebereta gostovana ukazna storitev in klepet z UI, je obdelovalec Rediacc. |
| [Čl. 30](https://gdpr-info.eu/art-30-gdpr/), evidence | Evidenca dejavnosti obdelave | Revizijski dnevnik zajema preverjanje pristnosti, žetone API, operacije shrambe konfiguracij, licenciranje in operacije na strojih, z izvozom JSON s strani Dejavnost v portalu. |
| [Čl. 32](https://gdpr-info.eu/art-32-gdpr/), varnost | Ustrezni tehnični ukrepi | Šifriranje v mirovanju, izolacija po repozitorijih, dostop do strojev samo prek SSH, žetoni API z omejenim obsegom in neobvezno dvofaktorsko preverjanje pristnosti. |
| [Čl. 33](https://gdpr-info.eu/art-33-gdpr/), uradno obvestilo o kršitvi | Obvestilo v 72 urah | Ure incidenta štejejo 72 ur od seznanitve, postopna poročila pa svoja polja preslikajo na člen 33(3). |

## Izbris

Zahteva se običajno nanaša na eno osebo. Zapise o tej osebi izbrišite v sami aplikaciji. Prej narejene kopije jih še vedno vsebujejo: forki, varnostne kopije in spodaj navedeni diski.

`rdc repo delete` ustavi aplikacijo, njen stroj pa šifrirani nosilec hrani vsaj 7 dni, da je napako mogoče razveljaviti. Za izbris aplikacije brez tega čakanja oseba pri terminalu zažene `rdc repo delete <repo>@<machine> --now`. Isti ukaz konča čakanje pri aplikaciji, ki je že izbrisana. Nosilec forka se odstrani takoj.

Naslednje stvari ostanejo tudi po odstranitvi nosilca, če zanje ne poskrbite:

- **Varnostne kopije v oblaku** potečejo nekaj časa po izbrisu, če je to odobrila oseba. Po izbrisu brez te odobritve, na primer s skriptom ali UI, ostanejo, dokler jih oseba ne izbriše z `rdc backup purge`. Da se izbrišejo prej, oseba doda `--now --purge-backups`: brisanje se začne, ko se izteče [zakasnitev brisanja](/sl/docs/backup-restore-retention#delayed-destruction), ki velja za uporabniški račun, privzeto po 7 dneh. Pri zakasnitvi 0 se brisanje začne takoj.
- **Vnosi konfiguracije.** Konfiguracijski vnos izbrisane aplikacije ali forka ostane skupaj s ključem diska, ki odpira njegove varnostne kopije, dokler ga trajno ne odstranite, na primer z `rdc repo admin archive purge <name>`. Po `--now` ukaz pokaže, kako izbrisati tudi ključ.
- **Stari diski po selitvi.** `rdc repo migrate` pusti stari disk na starem stroju vsaj 7 dni, z `--keep-source` pa, dokler ga oseba ne izbriše. `rdc repo deleted list` prikaže vsak hranjeni disk z najzgodnejšim časom njegove odstranitve.
- **Kopije, umaknjene na stran.** Kopija, ki jo je potiskanje ali vlečenje [umaknilo na stran](/sl/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer), ostane, dokler je oseba ne izbriše.

Kopije na drugih strojih, varnostne kopije na drugih ciljih in izvoze mora odstraniti stranka.

## Obveščanje o kršitvah

Pri plačljivih paketih Odziv na incidente ob razglasitvi incidenta zažene 24-urno in 72-urno uro. Mesec za končno poročilo teče od priglasitve. Zapisi o omrežnih tokovih za izbrane repozitorije so načrtovani in pri uporabniških računih, ki jih gosti Rediacc, še niso na voljo. Pokažejo količino in cilj, ne vsebine. Ali je o kršitvi treba uradno obvestiti in kaj se vloži, še vedno presodi upravljavec. Glejte [Poročila o incidentih](/sl/docs/incident-reports).

## Neprodukcijske kopije

Fork produkcije vsebuje produkcijske podatke. Kljuka `up()` v datoteki Rediaccfile lahko po forku zažene skripte za čiščenje, na primer za odstranitev osebnih podatkov iz podatkovnih zbirk in žetonov iz sej, tako da razvojne kopije ohranijo strukturo brez identitet. Rediacc takih skriptov ne zaganja samodejno; zanje poskrbi stranka.

## Upravljavec in obdelovalec

Za podatke repozitorijev je stranka upravljavec in obdelovalec. Za tisto, kar [gostovana ukazna storitev](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) in klepet z UI prebereta iz repozitorijev, je obdelovalec Rediacc. Če je organizacija sprejela besedilo o Rediacc AI, na klepet kot podobdelovalec družbe Rediacc odgovarja Anthropic Ireland, Limited, Cloudflare, Inc. pa ga posreduje. Rediacc upravlja storitev uporabniških računov, ki obdeluje podatke uporabniških računov, kot so e-poštni naslovi članov, licenčni zapisi in revizijski dogodki, ter hrani konfiguracije in gostovane varnostne kopije, šifrirane s ključi, ki jih ima stranka. Storitev teče pri Cloudflare, ameriškem podjetju, razen če jo stranka poganja na lastnem strežniku. Izbira regije je trajna: glejte [Podatkovne regije](/sl/docs/data-regions).

## Povezane strani

- [Pregled skladnosti](/sl/docs/legal-overview)
- [Podatkovna suverenost](/sl/docs/legal-data-sovereignty)
- [Shramba konfiguracij](/sl/docs/config-storage)
