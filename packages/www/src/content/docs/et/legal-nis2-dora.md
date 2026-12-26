---
title: "NIS2 ja DORA"
description: "Kuidas Rediacc käsitleb EL-i NIS2 küberturvalisuse direktiivi ja DORA digitaalse operatiivse vastupidavuse nõudeid."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: et
sourceHash: "a0e6498565264559"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

NIS2 ja DORA seavad küberturvalisuse ja operatiivse vastupidavuse nõuded kriitilistele sektoritele ja EL-i finantssektorile. Rediacc pakub tehnilisi kontrolle ja intsidenditõendeid. Põhiüksusena klassifitseerimine, riskihindamised ja esitamised jäävad organisatsioonile.

## NIS2

[Direktiiv (EL) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) katab „olulised“ ja „tähtsad“ üksused.

| Nõue | Rediacci võimekus |
|-------------|--------------------|
| Riskijuhtimine (art. 21) | Hoidlapõhine krüptimine puhkeolekus, hoidlapõhine eraldatus, ainult SSH-masinaligipääs, auditilogi. |
| Intsidentide käsitlemine (art. 21(2)(b)) | Tasulistel pakettidel hoidlapõhised võrguvoo kirjed hoidla kohta valitud tasemel ja uurimise ajajoon. Voogkirjed näitavad mahtu ja sihtkohta, mitte sisu. |
| Tegevuse jätkuvus (art. 21(2)(c)) | `rdc repo push` ja `rdc repo pull` krüptitud varukoopia sihtkohtadesse ning hargnemised tagasipööramiseks. |
| Tarneahel (art. 21(2)(d)) | Hoidla andmed jäävad kliendi masinatesse, välja arvatud majutatud varukoopiad ja see, mida [majutatud käsuteenus](/et/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ja AI-vestlus loevad. Majutatud varukoopiaid hoitakse krüptitult Cloudflare'is, mis on USA ettevõte. Rediacci kontoteenus jääb tarnijaks, välja arvatud juhul, kui klient käitab seda ise. Rediacc AI puhul on Anthropic ahelas veel üks tarnija. |
| Võrguturvalisus (art. 21(2)(e)) | Üks Dockeri deemon ja võrk hoidla kohta. |
| Krüptimine (art. 21(2)(h)) | Iga hoidla on puhkeolekus krüptitud oma võtmega. Konfiguratsioonisalv on kliendis krüptitud. |
| Ligipääsukontroll (art. 21(2)(i)) | SSH-võtmed, IP-ga seotud ulatatud API tokenid, valikuline kaheastmeline autentimine. |
| Intsidendist teatamine (art. 23) | Intsidendi deklareerimine käivitab 24-tunni ja 72-tunni kellad. Lõpparuande kuud arvestatakse teavitusest. |

### Intsidendist teatamine

Intsidendi deklareerimine salvestab teadlikuks saamise hetke ja käivitab sellest kolm kella: 24 tundi varajase hoiatuse jaoks, 72 tundi teavituse jaoks ja üks kalendrikuu pärast teavitust lõpparuande jaoks. Iga etapp valmistatakse ette allkirjastatud aruandena PDF-i, JSON-i ja STIX 2.1 kujul, väljade vastendusega direktiivile.

See, kas intsident on oluline ja mida CSIRT-ile või pädevale asutusele saadetakse, jääb kliendi hinnangule ja esitamisele. Vaata [Intsidentidele reageerimine](/et/docs/incident-response) ja [Intsidendiaruanded](/et/docs/incident-reports).

## DORA

[Määrus (EL) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) katab pangad, kindlustajad, investeerimisühingud ja krüptovaraga seotud teenusepakkujad.

| Nõue | Rediacci võimekus |
|-------------|--------------------|
| IKT riskijuhtimine (art. 6) | Krüptimine, eraldatus, auditilogi ja varukoopia tehnilise kontrollikihina. |
| Kaitse (art. 9) | Hoidlapõhine krüptimine puhkeolekus, hoidlapõhine eraldatus, ainult SSH-ligipääs. |
| Tuvastamine (art. 10) | Anomaaliatuvastajad tõstavad ebatavalise liikluse korral turvateate õpitud hoidlapõhise alusjoone vastu. Need ei tõesta rikkumist ja katavad ainult hoidlaid, millel on tasulisel paketil voojäädvustus. Auditilogi toetab kasutaja- ja meeskonnapõhist ülevaatust. |
| Reageerimine ja taaste (art. 11) | Hargnemised tagasipööramiseks ja taaste testimiseks ning mitme sihtkohaga varukoopia. |
| Kolmanda osapoole IKT risk (art. 28-30) | Hoidla andmed jäävad asutuse infrastruktuurile, välja arvatud majutatud varukoopiad ja see, mida majutatud käsuteenus ja AI-vestlus loevad. Majutatud varukoopiaid hoitakse krüptitult Cloudflare'is, mis on USA ettevõte. Rediacci kontoteenuse kasutamine võib siiski vajada registreerimist IKT-teenusena. |
| Vastupidavuse testimine (art. 24-27) | Testi tootmise asemel hargnemise vastu. |

### Testimine hargnemise vastu

1. Hargne tootmishoidla käsuga `rdc repo fork`.
2. Käivita testid hargnemise vastu.
3. Kustuta hargnemine käsuga `rdc repo delete name:tag`.

Hargnemine on sama masina koopia, mis hoiab tootmisandmeid, seega kehtivad sellele ligipääsukontrollid ja mis tahes puhastus nagu tootmisele.

## Seotud

- [Vastavuse ülevaade](/et/docs/legal-overview)
- [Varunduse sihtkohad](/et/docs/backup-destinations)
- [Turvaintsidentidele reageerimine](/et/docs/security-incident-response)
