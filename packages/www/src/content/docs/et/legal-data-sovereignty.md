---
title: "Andmesuveräänsus"
description: "Kuidas Rediacci isehostitud arhitektuur toetab andmete asukoha ja suveräänsuse nõudeid üle ülemaailmsete jurisdiktsioonide."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: et
sourceHash: "3326dac0ddf1fdf6"
sourceCommit: "21963d4f18e02ccb192010cbfe0da54c7bfd291c"
---

Paljud riigid nõuavad isikuandmete salvestamist ja töötlemist riigipiiride sees või piiravad nende edastamist välismaale. Rediacci hoidla andmed jäävad masinatesse, mille klient valib, seega hoiab nende masinate paigutamine nõutavasse jurisdiktsiooni need andmed seal. Hargnemised tehakse samas masinas ja varukoopiad lähevad Rediacci majutatud hoidlasse või sihtkohtadesse, mille klient seadistab.

See leht loetleb asjassepuutuvad seadused. See, kas konkreetne juurutus seadusele vastab, sõltub masinate ja varukoopia sihtkohtade asukohast, mille otsustab klient.

## Mida isehostimine muudab

| Omadus | Hostitud SaaS | Isehostitud Rediacc |
|----------|-------------|---------------------|
| Hoidla andmete asukoht | Pakkuja andmekeskused | Kliendi masinad |
| Piiriülene edastus hoidla andmete jaoks | Sõltub pakkujast | Töötavate andmete puhul puudub, välja arvatud see, mida [majutatud käsuteenus](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja AI-vestlus loevad. Rediacc AI puhul lähevad vestlused Anthropicule, kes võib neid töödelda Ameerika Ühendriikides, Euroopas, Aasias ja Austraalias ning säilitab andmeid Ameerika Ühendriikides. Varukoopiad lähevad konto regiooni või kliendi valitud sihtkohta |
| Krüptimismandaadid | Sageli pakkuja hallatud | Hoitakse kliendi konfiguratsioonis |
| Vaheetapi koopiad | Võivad kliendi kontrolli alt väljuda | Sama masina hargnemine |

## Mis ei ole kohalik

Rediacci kontoteenust (portaal, litsentsimine, auditilogi, valikuline konfiguratsioonisalv) hostib Rediacc registreerimisel valitud regioonis. See hoiab konto andmeid, krüptitud konfiguratsiooniplokke ja, kui kasutad Rediacci majutatud varukoopiaruumi, krüptitud varukoopiaid. Nendes olevaid hoidla andmeid see lugeda ei saa. [Majutatud käsuteenus](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja AI-vestlus on teistsugused: nad töötlevad töötamise ajal käske, nende väljundit ja seda, mida nad loevad, loetaval kujul. Vaata [Andmeregioonid](/et/docs/data-regions), kus iga andmetüüp asub ja millised paigutused on garanteeritud või parima pingutuse alusel.

Teenus töötab Cloudflare'is, mis on USA ettevõte, välja arvatud juhul, kui klient käitab seda oma serveris. ELi regioonis hoitakse konfiguratsioone, majutatud varukoopiaid ja auditifaile ELis. Konfiguratsioonid ja varukoopiad on krüptitud kliendi käes olevate võtmetega; konto andmed on Cloudflare'is loetavad. Iga kontoga pakett saab selle asemel käitada kontoteenust oma serveris: vaata [On-Premise paigaldus](/et/docs/on-premise). Selline server vajab sertifikaati, mille allkirjastab Rediacc. Kui sertifikaat on aegunud, ei võta masinad sellelt serverilt vastu uusi ega uuendatud litsentse. Ka hoidlate kopeerimine ja teisaldamine ootab, kuni see on uuendatud. Töötavad rakendused jätkavad tööd.

## Jurisdiktsioonid

Iga kirje nimetab seaduse ja reegli liigi, mida isehostimine käsitleb. Kontrolli kehtivat teksti enne toetumist.

| Jurisdiktsioon | Seadus | Asjakohane reegel |
|--------------|-----|---------------|
| Euroopa Liit | [GDPR](https://gdpr-info.eu/) | Edastused väljapoole EL-i/EMP-d vajavad edastusmehhanismi. Vaata [GDPR-i vastavus](/et/docs/legal-gdpr). |
| Hiina | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Piiriülesed edastused võivad vajada turvahinnangut. |
| Brasiilia | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Turvameetmed ja piiratud rahvusvahelised edastused. |
| India | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Valitsus võib piirata edastusi riikidesse, mille ta nimetab. |
| Türgi | [KVKK](https://kvkk.gov.tr/en/) | Rahvusvahelisi edastusi piiratakse. |
| Lõuna-Korea | [PIPA](https://www.pipc.go.kr/eng/index.do) | Isikuandmete krüptimine salvestuses ja edastuses. |
| Jaapan | [APPI](https://www.ppc.go.jp/en/legal/) | Edastused vajavad vastuvõtja juures piisavat kaitset. |
| Austraalia | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 välismaa avalikustamise kohta ja APP 11 turvalisuse kohta. |
| Araabia Ühendemiraadid | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Turvameetmed ja piiratud edastused. |
| Saudi Araabia | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Edastuspiirangud ja lokaliseerimisootused. |
| Singapur | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Mõistlik turvalisus ja edastuspiirangud. |
| Venemaa | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Vene kodanike isikuandmed salvestatakse Venemaal asuvates serverites. |

Seaduste puhul, mis nõuavad krüptimist või turvameetmeid, on hoidlapõhine krüptimine puhkeolekus ja hoidlapõhine eraldatus tehnilised meetmed, mida Rediacc pakub.

## Andmete hoidmine jurisdiktsiooni sees

1. Käivita masinad nõutavas riigis või regioonis.
2. Suuna varukoopia sihtkohad samas jurisdiktsioonis asuvasse salvestusse. Vaata [Varunduse sihtkohad](/et/docs/backup-destinations).
3. Vali konto regioon, mis vastab õiguslikule nõudele. Valik on püsiv.

## Seotud

- [Vastavuse ülevaade](/et/docs/legal-overview)
- [Andmeregioonid](/et/docs/data-regions)
- [GDPR-i vastavus](/et/docs/legal-gdpr)
