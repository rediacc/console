---
title: Konta drošība un API
description: Pierakstīšanās veidi, API pilnvaras, sesijas, atļauju modelis un CLI autentifikācija.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: lv
sourceHash: "a28aac8898e51ee2"
---

# Konta drošība un API

Rediacc autentificē cilvēkus portālā, skriptus un aģentus ar API pilnvarām, bet CLI ar ierīces koda plūsmu. Trīs atļauju līmeņi nosaka, ko katrs no tiem drīkst darīt.

## Pierakstīšanās veidi

![Auth Flow](/img/account-auth-flow.svg)

- **Parole.** E-pasts un parole.
- **E-pasta saite.** Saite e-pastā, ar kuru var pierakstīties bez paroles, derīga 15 minūtes.
- **Divu faktoru autentifikācija.** Autentifikatora lietotne (TOTP) ar rezerves kodiem. Ja 2FA ir ieslēgta, pierakstoties vajadzīga parole vai e-pasta saite un 6 ciparu kods.
- **Piesaistītie konti.** Ar Google, GitHub, Microsoft vai GitLab kontu, kas piesaistīts sadaļā **Iestatījumi**, var pierakstīties bez paroles. Šādi sāktai sesijai pirms piekļuves datu maiņas jāapliecina vietējs faktors, piemēram, autentifikatora kods. Skatiet [Vienotā pierakstīšanās un piesaistītie konti](/lv/docs/single-sign-on).

Profilu, paroli un 2FA pārvaldiet, kā aprakstīts lapā [Aktivitāte, sesijas un iestatījumi](/lv/docs/account-security-activity).

Kad divu faktoru autentifikācijas iestatīšana ir parādījusi rezerves kodus, ar pogu **Kodus saglabāju** apstiprina, ka tie ir noglabāti. To pašu vēlāk var izdarīt konta iestatījumos ar pogu **Apstiprināt rezerves kodus**. Ģenerējot kodus no jauna, apstiprinājums tiek dzēsts, un drošības kontrolsaraksta rinda „Rezerves kodi ir saglabāti” mainās līdzi. Organizācijas īpašnieki un administratori redz dalībnieku divu faktoru autentifikācijas statusu, skatiet [Organizācijas drošība](/lv/docs/organization-security).

## API pilnvaras

API pilnvaras autentificē darbības starp ierīcēm, piemēram, licences aktivizēšanu un statusa pārbaudes.

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. Portālā atveriet **Pilnvaras** un izvēlieties **+ Izveidot pilnvaru**.
2. Izvēlieties tvērumus un, ja vēlaties, komandu.
3. Nokopējiet pilnvaru. Vērtība tiek parādīta tikai vienu reizi.

Pilnvara ir piesaistīta pirmā pieprasījuma IP adresei, to var ierobežot līdz vienai komandai, un tā tiek atsaukta, kad tās izveidotājs pamet organizāciju.

### Ja mainās IP adrese

Pilnvara netiek pieņemta no citas adreses, piemēram, kad interneta pakalpojumu sniedzējs piešķir jaunu.

- **Interaktīvs terminālis ar ieslēgtu 2FA.** CLI pajautā 6 ciparu kodu, pārceļ pilnvaru uz jauno adresi un atkārto komandu. Rezerves kodi pārcelšanai neder.
- **Skripti un CI.** Komanda neizdodas un nosauc divus risinājumus: interaktīvā terminālī vienu reizi izpildīt jebkuru `rdc` komandu, piemēram, `rdc auth status`, un ievadīt kodu vai arī izpildīt `rdc auth login`.
- **2FA izslēgta.** Pilnvaru pārcelt nevar. `rdc auth login` izdod jaunu.
- **Nepareizi kodi.** 5 nepareizi kodi 15 minūtēs bloķē pārcelšanu, vispirms uz 5 minūtēm un pēc tam katru reizi uz divreiz ilgāku laiku, līdz pat 1 stundai. Pēc 4 bloķēšanām pilnvaru nevar pārcelt līdz nākamajai `rdc auth login`.

Katra pārcelšana parādās portāla aktivitāšu žurnālā ar veco un jauno adresi.

## Pierakstīšanās CLI

```bash
rdc auth login
```

Komanda izvada kodu un adresi, piemēram, `/account/authorize`. Apstiprinot kodu pārlūkā, pierakstīšanās tiek pabeigta. Tas darbojas arī ierīcēs bez ekrāna. Automatizācijai nododiet pilnvaru ar `rdc auth login --token -` vai iestatiet `REDIACC_TOKEN`.

[Konfigurāciju krātuve](/lv/docs/config-storage) izmanto atsevišķu apstiprinājumu, kas ir piesaistīts pierakstītajam kontam un beidzas pēc 10 minūtēm. [Drošības modelī](/lv/docs/security-model) ir paskaidrots, kas ko var redzēt.

## Sesijas

| Sesija | Derīguma laiks | Pagarināšana |
|---|---|---|
| Piekļuves (access) | 15 minūtes | Automātiski ar atsvaidzināšanas sesiju |
| Atsvaidzināšanas (refresh) | 7 dienas | Nomainās katrā lietošanas reizē |
| Paaugstinātu tiesību (elevated) | 10 minūtes | Vajadzīga atkārtota autentifikācija |

Paaugstinātu tiesību sesijas aizsargā sensitīvas darbības: paroles un e-pasta maiņu, 2FA iestatīšanu, īpašumtiesību nodošanu un neatgriezeniskas administratora darbības.

## Atļauju līmeņi

![Permission Flow](/img/account-permission-flow.svg)

1. **Sistēmas loma.** Piekļuve sistēmas administrēšanai.
2. **Organizācijas loma.** Īpašnieks, administrators vai dalībnieks.
3. **Komandas loma.** Komandas administrators vai dalībnieks. Organizācijas īpašniekiem un administratoriem komandas pārbaudes netiek piemērotas.

Pieprasījumam komandas resursam jāiztur visi līmeņi, kas uz to attiecas.

## MI aģenti

`rdc` pēc vides pazīmēm un procesu ķēdes nosaka, vai katru izsaukumu veic cilvēks vai aģents. Aģentiem ir ierobežotāks atļauju kopums, un katrs lēmums tiek ierakstīts CLI lokālajā audita žurnālā, failā tajā ierīcē, kurā darbojas `rdc`. Pārbaudiet žurnālu ar `rdc config audit verify`. Pilna tabula ir lapā [MI aģentu drošība un ierobežojumi](/lv/docs/ai-agents-safety).

## Saistītās lapas

- [Konta pārvaldība](/lv/docs/account-management)
- [Aktivitāte, sesijas un iestatījumi](/lv/docs/account-security-activity)
- [Vienotā pierakstīšanās un piesaistītie konti](/lv/docs/single-sign-on)
- [Drošības modelis](/lv/docs/security-model)
- [Laidienu kanāli](/lv/docs/release-channels)
