---
title: "Licencovanie on-premise"
description: "Ako sa server on-premise licencuje delegačným certifikátom a ako ho použiť, predĺžiť a riešiť problémy."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: sk
sourceHash: "1b2e28f4417b433d"
---

# Licencovanie on-premise

Server on-premise vydáva licencie lokálne na základe delegačného certifikátu podpísaného nadradeným serverom. Certifikát oprávňuje vlastný podpisový kľúč servera a udržiava ho v limitoch balíka predplatného. Kryptografický návrh opisuje stránka [Reťaz licencií a delegovanie](/sk/docs/license-chain). Táto stránka sa venuje prevádzke.

## Jedno predplatné, jedna inštalácia

Predplatné má najviac jeden aktívny delegačný certifikát. Každá inštalácia vynucuje limity voči vlastnej lokálnej evidencii, takže druhý certifikát by kvótu znásobil a nedalo by sa to nijako zosúladiť. Samostatné prostredia, napríklad testovacie, pre obnovu po havárii alebo v inom regióne, potrebujú každé vlastné predplatné. Vytvorenie druhého aktívneho certifikátu sa odmietne. Správa uvedie existujúci certifikát a možnosť predĺžiť ho (reťaz sa zachová) alebo ho odvolať a vytvoriť nový (reťaz sa vynuluje).

## Ako sa certifikát dostane na server

Inštalácia vygeneruje podpisové kľúče na stroji a prihlásený účet vydá certifikát presne pre tento kľúč. Inštalácia potrebuje prihlásenie, ktoré smie vydávať delegačné certifikáty. Pri staršom prihlásení alebo u člena bez tohto oprávnenia sa zobrazí výzva spustiť `rdc auth login` znova ako vlastník alebo správca s 2FA. Certifikáty možno vytvoriť aj v portáli v časti **Certifikáty**. Pre stroje bez cesty k serveru účtov pozrite si [On-premise offline a CLI](/sk/docs/on-premise-offline).

## Výmena alebo predĺženie certifikátu

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Príkaz odovzdá certifikát bežiacemu serveru, ktorý ho overí a odpovie. Server s odchádzajúcim HTTPS pripojením k serveru účtov si certifikát pred koncom platnosti predĺži automaticky pomocou tokenu určeného len na predĺženie, ktorý vznikol pri inštalácii. Ak predĺženie zlyhá, súčasný certifikát zostane až do vypršania a pokus sa neskôr zopakuje.

## Keď je certifikát odmietnutý

Server pri štarte odmietne certifikát, ktorý má chybný formát, bol vydaný pre iný kľúč alebo ho nepodpísal Rediacc. Potom ho odloží, beží ďalej a nepodpisuje žiadne licencie: na žiadosť o licenciu odpovie 503 `DELEGATION_CERT_REFUSED` a `rdc server status` zobrazí `cert REFUSED (reason)`. Stav zobrazuje aj bezplatný balík, ale v tomto stave môže server žiadosti o licencie Free len preposielať do Rediacc, na čo potrebuje pripojenie na internet. Opravíte to spustením `rdc server cert apply` s platným certifikátom.

Vypršaný certifikát zostáva načítaný, ale server ním nepodpisuje žiadne licencie. Na žiadosť o licenciu odpovie 503 `DELEGATION_CERT_EXPIRED`. Stroje odmietnu aj licencie vydané skôr pod tým istým certifikátom. Príkazy `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` a plánované zálohy sa zastavia, kým neuplatníte platný certifikát a licencie sa nepredĺžia. `repo up`, `repo exec`, `repo down` a automatické spúšťanie po reštarte fungujú ďalej a bežiace služby pokračujú.

| Dôvod | Príčina |
|---|---|
| `malformed` | Súbor nie je platný certifikát |
| `bad-signature` | Nepodpísaný nakonfigurovaným nadradeným kľúčom |
| `wrong-key` | Vydaný pre iný kľúč, než má tento server |
| `expired` | Platnosť už uplynula |
| `not-newer` | Nie je novší ako platný certifikát |
| `other-subscription` | Patrí k inému predplatnému |
| `chain-ahead`, `chain-fork` | Nezodpovedá lokálnej evidencii vydaní na serveri |
| `no-upstream-key` | Server nemá nadradený kľúč na overenie |

## Bezpečnostné vlastnosti

Model delegovania chráni pred sfalšovanými licenciami (server podpisuje len v limitoch balíka), zdieľaním certifikátu medzi nasadeniami (predĺžený certifikát zapadá len do reťaze servera, ktorý oň požiadal), obchádzaním kvóty viacerými inštaláciami (jeden certifikát na predplatné) a vrátením reťaze späť. Token na predĺženie umožňuje len predĺženie.

Nechráni pred únikom súkromného kľúča servera on-premise, ktorým možno podpisovať licencie až do vypršania certifikátu. Certifikát odvolajte, vydajte nový pre nový kľúč a licencie podpísané starým kľúčom považujte za podozrivé. Koreňom dôvery je nadradený hlavný kľúč.

## Súvisiace

- [Inštalácia on-premise](/sk/docs/on-premise)
- [On-premise offline a CLI](/sk/docs/on-premise-offline)
- [Reťaz licencií a delegovanie](/sk/docs/license-chain)
- [Predplatné a licencovanie](/sk/docs/subscription-licensing)
