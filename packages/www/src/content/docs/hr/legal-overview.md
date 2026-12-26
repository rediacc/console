---
title: "Što usklađenost zapravo zahtijeva"
description: "Kako arhitektura sustava Rediacc s vlastitim hostingom odgovara glavnim okvirima usklađenosti i gdje odgovornost ostaje na kupcu."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: hr
sourceHash: "3ac5b816ec5cb564"
---

Rediacc radi na strojevima samog kupca. Podaci repozitorija ostaju na tim strojevima tijekom forkova i postavljanja, a kupac je i voditelj obrade i izvršitelj obrade tih podataka. Za ono što [hostirana usluga naredbi](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) i AI razgovor čitaju kada ih kupac koristi izvršitelj obrade je Rediacc. Hostirane sigurnosne kopije pohranjuju se šifrirane, a ključeve drži kupac. Stranice u ovom odjeljku povezuju tehničke mogućnosti sustava Rediacc s konkretnim propisima, uz poveznice na službene tekstove.

Ove stranice opisuju kako arhitektura podupire neki zahtjev. Nijedna od njih nije pravni savjet ni certifikacija. Pravila, postupci, obuka i revizije trećih strana ostaju posao kupca.

## Okviri

| Okvir | Područje | Stranica |
|-----------|-------|------|
| GDPR | Zaštita podataka u EU-u | [GDPR](/hr/docs/legal-gdpr) |
| SOC 2 | Kriteriji usluga povjerenja | [SOC 2](/hr/docs/legal-soc2) |
| HIPAA | Zdravstveni podaci u SAD-u | [HIPAA](/hr/docs/legal-hipaa) |
| CCPA | Prava na privatnost u Kaliforniji | [CCPA](/hr/docs/legal-ccpa) |
| ISO 27001 | Kontrole informacijske sigurnosti | [ISO 27001](/hr/docs/legal-iso27001) |
| PCI DSS | Podaci platnih kartica | [PCI DSS](/hr/docs/legal-pci-dss) |
| NIS2 i DORA | Kibernetička sigurnost i financijska otpornost u EU-u | [NIS2 i DORA](/hr/docs/legal-nis2-dora) |
| Zakoni o mjestu pohrane podataka | PIPL, LGPD, KVKK, PIPA i drugi | [Suverenitet podataka](/hr/docs/legal-data-sovereignty) |

## Zajednički temelji

Svaka stranica o okviru oslanja se na iste mogućnosti.

- **Šifriranje u mirovanju.** Svaki repozitorij šifriran je u mirovanju vlastitim ključem. Vjerodajnice repozitorija čuvaju se u konfiguraciji kupca.
- **Izolacija.** Svaki repozitorij radi u vlastitom Docker daemonu s vlastitom mrežom, pa spremnici različitih repozitorija ne komuniciraju.
- **Lokalni forkovi.** `rdc repo fork` za nekoliko sekundi stvara kopiju na istom stroju, bez mrežnog prijenosa.
- **Šifrirane sigurnosne kopije.** `rdc repo push` i `rdc repo pull` premještaju šifrirane volumene putem SSH-a. Pogledajte [Odredišta sigurnosnih kopija](/hr/docs/backup-destinations).
- **Revizijski dnevnik.** Bilježe se autentikacija, API tokeni, operacije spremišta konfiguracija, licenciranje i CLI operacije na strojevima. Administratori organizacije čitaju ih na stranici Aktivnost na portalu; izvoz se dobiva na zahtjev putem podrške.
- **Neobavezno spremište konfiguracija.** Konfiguracije se šifriraju na klijentu prije prijenosa, a poslužitelj drži samo šifrirani sadržaj. Pogledajte [Pohrana konfiguracija](/hr/docs/config-storage).
- **Dokazi o incidentima.** Plaćeni paketi dodaju rokove za incidente. Zapisi o mrežnom toku po repozitoriju planirani su i još nisu dostupni na korisničkim računima koje hostira Rediacc. Pogledajte [Odgovor na incident](/hr/docs/incident-response).

## Što nije obuhvaćeno

Uslugom korisničkih računa (portal, licenciranje, revizijski dnevnik, spremište konfiguracija) upravlja Rediacc kod američke tvrtke Cloudflare. Ta usluga obrađuje podatke korisničkog računa kao što su adrese e-pošte članova i revizijski događaji. Odabrana regija određuje gdje se ti podaci nalaze: pogledajte [Regije podataka](/hr/docs/data-regions).

## Prihvaćanje uvjeta

Stranica Uvjeti korištenja na adresi **/account/terms** bilježi da je član prihvatio važeće Uvjete korištenja. Pojavljuje se kada nova verzija stupi na snagu. Korisnički račun koji je već prihvatio uvjete vidi prihvaćenu verziju i gumb **Nastavi**.

- **Prihvati i nastavi** sprema prihvaćanje trenutačne verzije i vraća vas na traženu stranicu.
- **Pregledaj** otvara objavljene Uvjete korištenja i Politiku privatnosti, iz obavijesti o ažuriranju i s kartice Pravne informacije u postavkama korisničkog računa. Kartica navodi i svaku objavljenu verziju te datum prihvaćanja člana.

## Povezano

- [Arhitektura](/hr/docs/architecture)
- [Repozitoriji](/hr/docs/repositories)
- [Sigurnost korisničkog računa i API](/hr/docs/account-security)
