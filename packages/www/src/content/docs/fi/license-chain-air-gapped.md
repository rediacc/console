---
title: "Verkosta eristetty uusiminen ja auditointi"
description: "Uusi delegointivarmenne ilman lähtevää yhteyttä, tunnista jaetut varmenteet ja määritä sähköposti on-premise-palvelimille."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: fi
sourceHash: "e0bfa479a963d287"
---

# Verkosta eristetty uusiminen ja auditointi

On-premise-asennus, jolla ei ole lähtevää HTTPS-yhteyttä, uusii delegointivarmenteensa käsin siirrettävän allekirjoitetun tiedoston avulla.

## Uusi varmenne ilman verkkoyhteyttä

1. Valitse on-premise-asennuksen ylläpitosivulla **Download renewal request**. Tiedostossa on paikallisen ketjun sijainti, ja asennus on allekirjoittanut sen.
2. Siirrä tiedosto koneelle, jolta on pääsy portaaliin, USB-muistilla tai salatulla sähköpostilla.
3. Avaa portaalissa **/account/delegation-certs**, paina **Upload renewal request** ja valitse tiedosto.
4. Lataa uusi varmenne ja siirrä se takaisin on-premise-palvelimelle.
5. Lähetä se palvelimelle on-premise-asennuksen ylläpitosivulla.

Ylemmän tason tilipalvelin hylkää pyynnön, joka on yli 7 päivää vanha, on allekirjoitettu eri avaimella kuin aktiivinen varmenne tai jolle ei ole uusittavaa aktiivista varmennetta. Ketjun ristiriidan vuoksi hylätty pyyntö on havaittu haarautuma (alla). Hylätty pyyntö jättää nykyisen varmenteen voimaan.

Asennus jatkaa lisenssien myöntämistä, kun tiedosto on matkalla. Kun uusi varmenne lähetetään, asennus hyväksyy sen, jos se liittyy paikallisen kirjanpidon tunnettuun kohtaan. Varmenne, joka on paikallista ketjua edellä tai ristiriidassa sen kanssa, hylätään koodilla `chain-ahead` tai `chain-fork`. Kirjoitusten jäädytystä ei tarvita.

## Haarautuman tunnistaminen
<!-- proof: fork-at-renewal -->

Kaksi palvelinta, jotka toimivat samalla varmenteella, rakentavat kaksi eri ketjua. Uusittu varmenne nimeää sitä pyytäneen palvelimen ketjun sijainnin, ja palvelin, jonka oma ketju ei vastaa sijaintia, hylkää sen koodilla `chain-ahead` tai `chain-fork`. Ylemmän tason tilipalvelin hylkää uusimisen koodilla `CHAIN_FORK_DETECTED`, kun ilmoitettu sijainti on ristiriidassa lisenssin kanssa, jonka se on itse myöntänyt kyseiselle jatkuvalle tilaukselle. Se ei näe on-premise-palvelimen myöntämiä lisenssejä, joten se ei huomaa jokaista jaettua varmennetta.

## Auditointi pyynnöstä
<!-- proof: daily-check -->

Uusimisten välillä ei ole automaattista auditointia. Jos ketjun oikeellisuudesta on epäilyksiä, Rediaccin tuki voi verrata asiakkaan ilmoittamia ketjun sijainteja omiin tietoihinsa. Vastaus on joko ”kelvollinen” tai ensimmäinen järjestysnumero, jossa ne eroavat.

## Sähköpostin siirtotapa

On-premise-palvelin lähettää tilin sähköpostit (kirjautumislinkit, salasanan palautukset, tietoturvailmoitukset) toisella kahdesta siirtotavasta, joka valitaan käynnistyksessä asetuksella `EMAIL_TRANSPORT`.

| Siirtotapa | Asetukset |
|---|---|
| `ses` (oletus) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Mikä tahansa SMTP-palvelin käy, esimerkiksi Exchange, Postfix, SendGrid tai Mailgun. Viestipohjat ovat samat kummallakin siirtotavalla.

## Aiheeseen liittyvää

- [Delegointivarmenteet](/fi/docs/license-chain-delegation)
- [Lisenssiketju ja delegointi](/fi/docs/license-chain)
- [On-premise-asennus](/fi/docs/on-premise)
