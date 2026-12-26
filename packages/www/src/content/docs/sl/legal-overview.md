---
title: "Kaj skladnost dejansko zahteva"
description: "Kako se arhitektura Rediacc z lastnim gostovanjem ujema z glavnimi okviri skladnosti in kje odgovornost ostane pri stranki."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: sl
sourceHash: "3ac5b816ec5cb564"
---

Rediacc teče na lastnih strojih stranke. Podatki repozitorijev ostanejo na teh strojih med forkanjem in uvedbami, stranka pa je hkrati njihov upravljavec in obdelovalec. Za tisto, kar [gostovana ukazna storitev](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) in klepet z UI prebereta, kadar ju stranka uporablja, je Rediacc obdelovalec. Gostovane varnostne kopije so shranjene šifrirane, ključe pa ima stranka. Strani v tem razdelku tehnične zmožnosti Rediacc povezujejo s posameznimi predpisi, s povezavami na uradna besedila.

Te strani opisujejo, kako arhitektura podpira posamezno zahtevo. Nobena ni pravni nasvet ali certifikat. Pravilniki, postopki, usposabljanje in presoje tretjih oseb ostanejo delo stranke.

## Okviri

| Okvir | Obseg | Stran |
|-----------|-------|------|
| GDPR | Varstvo podatkov v EU | [GDPR](/sl/docs/legal-gdpr) |
| SOC 2 | Merila zaupanja za storitve | [SOC 2](/sl/docs/legal-soc2) |
| HIPAA | Zdravstveni podatki v ZDA | [HIPAA](/sl/docs/legal-hipaa) |
| CCPA | Pravice do zasebnosti v Kaliforniji | [CCPA](/sl/docs/legal-ccpa) |
| ISO 27001 | Kontrole informacijske varnosti | [ISO 27001](/sl/docs/legal-iso27001) |
| PCI DSS | Podatki plačilnih kartic | [PCI DSS](/sl/docs/legal-pci-dss) |
| NIS2 in DORA | Kibernetska varnost in finančna odpornost v EU | [NIS2 in DORA](/sl/docs/legal-nis2-dora) |
| Zakoni o hrambi podatkov v državi | PIPL, LGPD, KVKK, PIPA in drugi | [Podatkovna suverenost](/sl/docs/legal-data-sovereignty) |

## Skupne osnove

Vsaka stran o okviru se opira na iste zmožnosti.

- **Šifriranje v mirovanju.** Vsak repozitorij je v mirovanju šifriran z lastnim ključem. Poverilnice repozitorijev so shranjene v strankini konfiguraciji.
- **Izolacija.** Vsak repozitorij teče v lastnem demonu Docker z lastnim omrežjem, zato vsebniki različnih repozitorijev med seboj ne komunicirajo.
- **Lokalni forki.** `rdc repo fork` v nekaj sekundah naredi kopijo na istem stroju, brez prenosa po omrežju.
- **Šifrirane varnostne kopije.** `rdc repo push` in `rdc repo pull` prek SSH prenašata šifrirane nosilce. Glejte [Cilji varnostnih kopij](/sl/docs/backup-destinations).
- **Revizijski dnevnik.** Beležijo se preverjanje pristnosti, žetoni API, operacije shrambe konfiguracij, licenciranje in operacije CLI na strojih. Skrbniki organizacije jih berejo na strani dejavnosti v portalu; izvoz zagotovi podpora na zahtevo.
- **Izbirna shramba konfiguracij.** Konfiguracije se pred nalaganjem šifrirajo pri odjemalcu, strežnik pa hrani samo šifrirano besedilo. Glejte [Shramba konfiguracij](/sl/docs/config-storage).
- **Dokazi o incidentih.** Plačljivi paketi dodajo roke za incidente. Zapisi o omrežnih tokovih za vsak repozitorij so načrtovani in pri uporabniških računih, ki jih gosti Rediacc, še niso na voljo. Glejte [Odziv na incidente](/sl/docs/incident-response).

## Česa to ne zajema

Storitev uporabniških računov (portal, licenciranje, revizijski dnevnik, shramba konfiguracij) upravlja Rediacc pri podjetju Cloudflare iz ZDA in obdeluje podatke uporabniških računov, kot so e-poštni naslovi članov in revizijski dogodki. Izbrana regija določa, kje so ti podatki: glejte [Podatkovne regije](/sl/docs/data-regions).

## Sprejem pogojev

Stran Pogoji uporabe na **/account/terms** zabeleži, da je član sprejel veljavne Pogoje uporabe. Prikaže se, ko začne veljati nova različica. Uporabniški račun, ki je pogoje že sprejel, vidi sprejeto različico z gumbom **Nadaljuj**.

- **Sprejmi in nadaljuj** shrani sprejem veljavne različice in vas vrne na zahtevano stran.
- **Preglej** odpre objavljene Pogoje uporabe in Politiko zasebnosti, iz obvestila o posodobitvi in s kartice Pravne zadeve v nastavitvah uporabniškega računa. Na kartici so navedene tudi vse objavljene različice in datum, ko jih je član sprejel.

## Povezane strani

- [Arhitektura](/sl/docs/architecture)
- [Repozitoriji](/sl/docs/repositories)
- [Varnost uporabniškega računa](/sl/docs/account-security)
