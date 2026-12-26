---
title: "Suveranitatea datelor"
description: "Cum susține arhitectura găzduită propriu a Rediacc cerințele de rezidență și suveranitate a datelor în diverse jurisdicții din lume."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: ro
sourceHash: "3326dac0ddf1fdf6"
---

Multe țări cer ca datele cu caracter personal să fie stocate și prelucrate în interiorul granițelor naționale sau restricționează transferurile în străinătate. În Rediacc, datele depozitelor rămân pe sistemele alese de client, deci amplasarea acestor sisteme în jurisdicția cerută păstrează datele acolo. Forkurile se fac pe același sistem, iar backupurile ajung în spațiul găzduit de Rediacc sau în destinațiile configurate de client.

Această pagină enumeră legile relevante. Respectarea unei legi depinde de locul în care se află sistemele și destinațiile de backup ale implementării, iar acest loc îl alege clientul.

## Ce schimbă găzduirea proprie

| Caracteristică | SaaS găzduit | Rediacc găzduit propriu |
|----------|-------------|---------------------|
| Locația datelor depozitelor | Centrele de date ale furnizorului | Sistemele clientului |
| Transfer transfrontalier pentru datele depozitelor | Depinde de furnizor | Niciunul pentru datele în uz, cu excepția a ceea ce citesc [serviciul de comenzi găzduit](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) și chatul AI. Cu Rediacc AI, chaturile ajung la Anthropic, care le poate prelucra în Statele Unite, Europa, Asia și Australia și stochează date în Statele Unite. Backupurile ajung în regiunea contului sau în destinația aleasă de client |
| Fraze de acces pentru criptare | Adesea gestionate de furnizor | Păstrate în configurația clientului |
| Copii de testare | Pot ieși de sub controlul clientului | Fork pe același sistem |

## Ce nu este local

Serviciul de conturi Rediacc (portal, licențiere, jurnal de audit, spațiu de configurații opțional) este găzduit de Rediacc în regiunea aleasă la crearea contului. El păstrează datele contului, configurații criptate și, când se folosește stocarea de backup găzduită de Rediacc, backupuri criptate. Nu poate citi datele depozitelor din acestea. [Serviciul de comenzi găzduit](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) și chatul AI sunt diferite: cât timp lucrează, prelucrează în formă lizibilă comenzile, rezultatul lor și ceea ce citesc. Consultați [Regiunile de date](/ro/docs/data-regions) pentru locul fiecărui tip de date și pentru amplasările garantate sau oferite în măsura posibilităților.

Serviciul rulează la Cloudflare, o companie din SUA, cu excepția cazului în care clientul îl rulează pe propriul server. În regiunea UE, configurațiile, backupurile găzduite și fișierele de audit sunt stocate în UE. Configurațiile și backupurile sunt criptate cu chei pe care le deține clientul; datele contului pot fi citite la Cloudflare. Cu orice plan cu cont, serviciul de conturi poate rula în schimb pe propriul server: consultați [Instalare on-premise](/ro/docs/on-premise). Un astfel de server are nevoie de un certificat semnat de Rediacc. După expirarea certificatului, sistemele nu mai acceptă de la acest server licențe noi sau reînnoite. Copierea și mutarea depozitelor așteaptă și ele până la reînnoirea certificatului. Aplicațiile în funcțiune continuă să ruleze.

## Jurisdicții

Fiecare rând numește legea și tipul de regulă la care răspunde găzduirea proprie. Verificați textul în vigoare înainte de a vă baza pe el.

| Jurisdicție | Lege | Regula relevantă |
|--------------|-----|---------------|
| Uniunea Europeană | [GDPR](https://gdpr-info.eu/) | Transferurile în afara UE/SEE au nevoie de un mecanism de transfer. Consultați [Conformitatea cu GDPR](/ro/docs/legal-gdpr). |
| China | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Transferurile transfrontaliere pot necesita o evaluare de securitate. |
| Brazilia | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Măsuri de securitate și transferuri internaționale restricționate. |
| India | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Guvernul poate restricționa transferurile către țările pe care le desemnează. |
| Turcia | [KVKK](https://kvkk.gov.tr/en/) | Transferurile internaționale sunt restricționate. |
| Coreea de Sud | [PIPA](https://www.pipc.go.kr/eng/index.do) | Criptarea datelor cu caracter personal la stocare și la transmitere. |
| Japonia | [APPI](https://www.ppc.go.jp/en/legal/) | Transferurile cer o protecție adecvată la destinatar. |
| Australia | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 privind divulgarea în străinătate și APP 11 privind securitatea. |
| Emiratele Arabe Unite | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Măsuri de securitate și transferuri restricționate. |
| Arabia Saudită | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Restricții de transfer și așteptări privind localizarea datelor. |
| Singapore | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Securitate rezonabilă și limite de transfer. |
| Rusia | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Datele cu caracter personal ale cetățenilor ruși se stochează pe servere din Rusia. |

Pentru legile care cer criptare sau măsuri de securitate, criptarea în repaus a fiecărui depozit și izolarea fiecărui depozit sunt măsurile tehnice pe care le oferă Rediacc.

## Păstrarea datelor în jurisdicție

1. Rulați sistemele în țara sau regiunea cerută.
2. Îndreptați destinațiile de backup către stocare din aceeași jurisdicție. Consultați [Destinații de backup](/ro/docs/backup-destinations).
3. Alegeți regiunea contului care corespunde cerinței legale. Alegerea este definitivă.

## Pagini conexe

- [Prezentare generală a conformității](/ro/docs/legal-overview)
- [Regiunile de date](/ro/docs/data-regions)
- [Conformitatea cu GDPR](/ro/docs/legal-gdpr)
