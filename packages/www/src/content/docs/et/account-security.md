---
title: Konto turvalisus ja API ülevaade
description: Sisselogimisviisid, API tokenid, seansid, õiguste mudel ja CLI autentimine.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: et
sourceHash: "a28aac8898e51ee2"
sourceCommit: "20c819c694791599ccb0a976bf9ab52e60e914fe"
---

# Konto turvalisus ja API

Rediacc autentib portaalis inimesi, skripte ja agente API tokenite kaudu ning CLI-d seadmekoodi voo kaudu. Kolm õigustekihti otsustavad, mida igaüks teha tohib.

## Sisselogimisviisid

![Autentimise voog](/img/account-auth-flow.svg)

- **Parool.** E-post ja parool.
- **Võlulink.** Paroolivaba link e-postiga, kehtib 15 minutit.
- **Kaheastmeline autentimine.** Autentimisrakendus (TOTP) koos varukoodidega. Kui kaheastmeline autentimine on sees, vajab sisselogimine parooli või võlulinki ja 6-kohalist koodi.
- **Lingitud kontod.** Lehel **Seaded** lingitud Google'i, GitHubi, Microsofti või GitLabi konto võimaldab sisse logida ilma paroolita. Nii alanud seanss peab enne mandaatide muutmist tõendama kohalikku tegurit, näiteks autentimisrakenduse koodi. Vaata [Ühekordne sisselogimine ja lingitud kontod](/et/docs/single-sign-on).

Halda profiili, parooli ja kaheastmelist autentimist lehel [Tegevus, seansid ja seaded](/et/docs/account-security-activity).

Kui 2FA seadistus on varukoodid kuvanud, märgib nupp `Olen oma koodid salvestanud`, et need on talletatud. Konto seadetes olev nupp **Kinnita varukoodid** teeb sama ka hiljem. Koodide uuesti loomine tühistab kinnituse ning turvakontrollnimekirja rida Varukoodid on salvestatud järgib seda. Organisatsiooni omanikud ja adminid näevad liikmete kaheastmelise autentimise olekut lehel [Organisatsiooni turvalisus](/et/docs/organization-security).

## API tokenid

API tokenid autentivad masinatevahelisi toiminguid, näiteks litsentsi aktiveerimist ja olekukontrolle.

![API tokeni elutsükkel](/img/account-api-token-lifecycle.svg)

1. Ava portaalis **Märgid** ja vali **+ Loo token**.
2. Vali ulatused ja soovi korral meeskond.
3. Kopeeri token. Väärtus näidatakse üks kord.

Token on seotud oma esimese päringu IP-aadressiga, seda saab piirata ühe meeskonnaga ja see tühistatakse, kui selle looja organisatsioonist lahkub.

### Kui IP-aadress muutub

Token lükatakse tagasi igalt aadressilt peale oma, näiteks kui internetiteenuse pakkuja annab uue.

- **Interaktiivne terminal, kaheastmeline autentimine sees.** CLI küsib 6-kohalist koodi, viib tokeni uuele aadressile ja kordab käsku. Varukoode viimiseks ei aktsepteerita.
- **Skriptid ja CI.** Käsk ebaõnnestub ja nimetab kaks parandust: käivita interaktiivses terminalis mis tahes `rdc` käsk üks kord, näiteks `rdc auth status`, ja sisesta kood, või käivita `rdc auth login`.
- **Kaheastmeline autentimine väljas.** Tokenit ei saa viia. `rdc auth login` annab uue.
- **Valed koodid.** 5 valet koodi 15 minuti jooksul lukustavad viimise, esmalt 5 minutiks ja seejärel iga kord kaks korda pikemaks, kuni 1 tunnini. Pärast 4 lukustust ei saa tokenit viia enne järgmist `rdc auth login`.

Iga viimine ilmub portaali tegevuslogis vana ja uue aadressiga.

## CLI sisselogimine

```bash
rdc auth login
```

Käsk prindib koodi ja aadressi, näiteks `/account/authorize`. Koodi kinnitamine brauseris lõpetab sisselogimise, mis töötab ka peata masinatel. Automatiseerimiseks anna token käsuga `rdc auth login --token -` või sea `REDIACC_TOKEN`.

[Konfiguratsioonisalv](/et/docs/config-storage) kasutab eraldi kinnitust, mis on seotud sisselogitud kontoga ja aegub 10 minuti pärast. [Turvamudel](/et/docs/security-model) selgitab, kes mida näha saab.

## Seansid

| Seanss | Eluiga | Uuendamine |
|---|---|---|
| Ligipääs | 15 minutit | Automaatne värskendusseansi kaudu |
| Värskendus | 7 päeva | Roteeritakse igal kasutamisel |
| Kõrgendatud | 10 minutit | Vajab uuesti autentimist |

Kõrgendatud seansid kaitsevad tundlikke toiminguid: parooli ja e-posti muutmist, kaheastmelise autentimise seadistust, omandi üleandmist ja hävitavaid administraatoritoiminguid.

## Õiguste kihid

![Õiguste voog](/img/account-permission-flow.svg)

1. **Süsteemirollid.** Ligipääs süsteemi haldamisele.
2. **Organisatsiooni roll.** Omanik, administraator või liige.
3. **Meeskonna roll.** Meeskonna administraator või liige. Organisatsiooni omanikud ja administraatorid jätavad meeskonnakontrollid vahele.

Meeskonna ressursile esitatud päring peab läbima iga kehtiva kihi.

## AI agendid

`rdc` liigitab iga väljakutse keskkonnasignaalide ja protsessipõlvnemise põhjal inimeseks või agendiks. Agendid saavad vähendatud õiguste hulga ja iga otsus kirjutatakse CLI kohalikku auditilogisse, mis on fail masinas, kus `rdc` töötab. Kontrolli logi käsuga `rdc config audit verify`. Täielik maatriks on lehel [AI agendi ohutus ja turvamehhanismid](/et/docs/ai-agents-safety).

## Seotud

- [Kontohaldus](/et/docs/account-management)
- [Tegevus, seansid ja seaded](/et/docs/account-security-activity)
- [Ühekordne sisselogimine ja lingitud kontod](/et/docs/single-sign-on)
- [Turvamudel](/et/docs/security-model)
- [Väljalaskekanalid](/et/docs/release-channels)
