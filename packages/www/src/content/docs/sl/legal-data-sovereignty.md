---
title: "Podatkovna suverenost"
description: "Kako lastno gostovanje v arhitekturi Rediacc podpira zahteve glede kraja hrambe in suverenosti podatkov v različnih jurisdikcijah."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: sl
sourceHash: "3326dac0ddf1fdf6"
---

Številne države zahtevajo, da se osebni podatki hranijo in obdelujejo znotraj državnih meja, ali omejujejo njihove prenose v tujino. Podatki repozitorijev v Rediacc ostanejo na strojih, ki jih izbere stranka, zato podatki ostanejo v zahtevani jurisdikciji, če so stroji tam. Forki nastanejo na istem stroju, varnostne kopije pa gredo v gostovano shrambo Rediacc ali na cilje, ki jih nastavi stranka.

Ta stran našteva zadevne zakone. Ali posamezna uvedba izpolnjuje zakon, je odvisno od tega, kje so stroji in cilji varnostnih kopij, o čemer odloča stranka.

## Kaj spremeni lastno gostovanje

| Lastnost | Gostovani SaaS | Rediacc z lastnim gostovanjem |
|----------|-------------|---------------------|
| Kraj podatkov repozitorija | Podatkovni centri ponudnika | Stroji stranke |
| Čezmejni prenos podatkov repozitorija | Odvisno od ponudnika | Za delujoče podatke ga ni, razen za tisto, kar prebereta [gostovana ukazna storitev](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) in klepet z UI. Pri Rediacc AI gredo klepeti k družbi Anthropic, ki jih lahko obdeluje v Združenih državah Amerike, Evropi, Aziji in Avstraliji, podatke pa hrani v Združenih državah Amerike. Varnostne kopije gredo v regijo uporabniškega računa ali na cilj, ki ga izbere stranka |
| Šifrirne poverilnice | Pogosto jih upravlja ponudnik | Shranjene v strankini konfiguraciji |
| Testne kopije | Lahko uidejo nadzoru stranke | Fork na istem stroju |

## Kaj ni lokalno

Storitev uporabniških računov Rediacc (portal, licenciranje, revizijski dnevnik, neobvezna shramba konfiguracij) gostuje pri Rediacc v regiji, izbrani ob registraciji. Hrani podatke uporabniškega računa, šifrirane blobe konfiguracij in, kadar se uporablja gostovana shramba varnostnih kopij Rediacc, šifrirane varnostne kopije. Podatkov repozitorijev v njih ne more prebrati. [Gostovana ukazna storitev](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) in klepet z UI sta drugačna: med delom obdelujeta ukaze, njihov izpis in to, kar prebereta, v berljivi obliki. Kje je posamezna vrsta podatkov in katere umestitve so zagotovljene, katere pa le po najboljših močeh, opisuje stran [Podatkovne regije](/sl/docs/data-regions).

Storitev teče pri Cloudflare, ameriškem podjetju, razen če jo stranka izvaja na lastnem strežniku. V regiji EU so konfiguracije, gostovane varnostne kopije in revizijske datoteke shranjene v EU. Konfiguracije in varnostne kopije so šifrirane s ključi, ki jih ima stranka; podatki uporabniškega računa so pri Cloudflare berljivi. Z vsakim paketom z uporabniškim računom lahko storitev uporabniških računov namesto tega izvajate na lastnem strežniku: glejte [Namestitev na lastni infrastrukturi](/sl/docs/on-premise). Tak strežnik potrebuje potrdilo, ki ga podpiše Rediacc. Ko potrdilo poteče, stroji od tega strežnika ne sprejemajo več novih ali podaljšanih licenc. Tudi kopiranje in premikanje repozitorijev čaka, dokler potrdilo ni podaljšano. Delujoče aplikacije delujejo naprej.

## Jurisdikcije

Vsak vnos navaja zakon in vrsto pravila, pri katerem pomaga lastno gostovanje. Preden se nanj oprete, preverite veljavno besedilo.

| Jurisdikcija | Zakon | Zadevno pravilo |
|--------------|-----|---------------|
| Evropska unija | [GDPR](https://gdpr-info.eu/) | Prenosi zunaj EU/EGP potrebujejo mehanizem za prenos. Glejte [Skladnost z GDPR](/sl/docs/legal-gdpr). |
| Kitajska | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Za čezmejne prenose se lahko zahteva varnostna ocena. |
| Brazilija | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Varnostni ukrepi in omejeni mednarodni prenosi. |
| Indija | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Vlada lahko omeji prenose v države, ki jih določi. |
| Turčija | [KVKK](https://kvkk.gov.tr/en/) | Mednarodni prenosi so omejeni. |
| Južna Koreja | [PIPA](https://www.pipc.go.kr/eng/index.do) | Šifriranje osebnih podatkov pri hrambi in prenosu. |
| Japonska | [APPI](https://www.ppc.go.jp/en/legal/) | Prenosi zahtevajo ustrezno varstvo pri prejemniku. |
| Avstralija | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 o razkritju v tujini in APP 11 o varnosti. |
| Združeni arabski emirati | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Varnostni ukrepi in omejeni prenosi. |
| Saudova Arabija | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Omejitve prenosov in pričakovanja glede lokalizacije. |
| Singapur | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Razumna varnost in omejitve prenosov. |
| Rusija | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Osebni podatki ruskih državljanov se hranijo na strežnikih v Rusiji. |

Za zakone, ki zahtevajo šifriranje ali varnostne ukrepe, sta šifriranje vsakega repozitorija v mirovanju in izolacija vsakega repozitorija tehnična ukrepa, ki ju zagotavlja Rediacc.

## Kako ohraniti podatke v jurisdikciji

1. Stroje uporabljajte v zahtevani državi ali regiji.
2. Cilje varnostnih kopij usmerite v shrambo v isti jurisdikciji. Glejte [Cilje varnostnih kopij](/sl/docs/backup-destinations).
3. Izberite regijo uporabniškega računa, ki ustreza pravni zahtevi. Izbira je trajna.

## Povezane strani

- [Pregled skladnosti](/sl/docs/legal-overview)
- [Podatkovne regije](/sl/docs/data-regions)
- [Skladnost z GDPR](/sl/docs/legal-gdpr)
