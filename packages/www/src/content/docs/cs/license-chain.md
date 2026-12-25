---
title: "Řetězec licencí a delegace"
description: "Jak Rediacc zajišťuje, že vydávání licencí nelze nepozorovaně pozměnit, a jak funguje delegované podepisování v nasazeních on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: cs
sourceHash: "b022967ff67ec012"
---

# Řetězec licencí a delegace

Každá licence vydaná serverem účtů se zapisuje do evidence, do které lze jen přidávat, a každý záznam je kryptograficky svázán s předchozím. Manipulaci, opakované použití i sdílení licencí tak lze odhalit přímo na stroji. Nasazení on-premise to rozšiřují o delegační certifikát, který místnímu serveru umožňuje podepisovat licence v mezích předplatného.

## Proti čemu řetězec chrání

- **Vynechané nebo přeřazené záznamy.** Pořadová čísla v rámci předplatného jen rostou.
- **Pozměněná historie.** Každý záznam se váže na všechny předchozí, takže změna starší licence zneplatní všechny následující.
- **Vrácení serveru do dřívějšího stavu.** Agent Rediacc na každém serveru si pro každý repozitář pamatuje nejvyšší pořadové číslo, které viděl, takže server, který se vrátí v čase, je odmítnut.

Stroj odmítne licenci, která neprojde některou z těchto kontrol, a ohlásí důvod. Opětovné ověření už nainstalované licence je přijato, takže se repozitáře pokaždé spouštějí normálně.

## Co stroj kontroluje

| Kontrola | Selhání znamená |
|---|---|
| Podpis je platný | Licence byla padělána nebo pozměněna |
| Pořadové číslo není nižší než poslední viděné | Server vrátil řetězec zpět |
| Opakované pořadové číslo má stejný hash řetězce | Rozdvojený řetězec použil číslo znovu |
| Hash řetězce odpovídá obsahu licence | Záznam v řetězci byl upraven |

Zaznamenaný stav řetězce čtou nebo posouvají jen operace, které ověřují na plné úrovni. Spuštění repozitáře ho nikdy neposune. Viz [Co která operace potřebuje](/cs/docs/subscription-licensing-operations).

## Jak se licence vydává a prodlužuje

Pracovní stanice si po ověření vyžádá licenci a server ji podepíše s dalším pořadovým číslem. Prodloužení probíhá ze stroje, který nemá žádné přihlašovací údaje k účtu: dokladem nároku je samotná nainstalovaná licence. Prodloužená licence si zachová identitu repozitáře a dostane nová období platnosti. Prodloužení se nikdy neodmítá kvůli počtu strojů, kdežto nová licence odmítnuta být může. Viz [Prodlužování licencí na strojích](/cs/docs/subscription-licensing-renewal).

Prodloužení může být odmítnuto s některým z těchto kódů. Odmítnutí ponechá nainstalovanou licenci beze změny.

| Kód | Význam |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Podpis nebo hash řetězce neodpovídá záznamu serveru |
| `INVALID_LICENSE_PAYLOAD` | Licence má chybný formát |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Připojený delegační certifikát neprošel ověřením, vypršel nebo byl odvolán |
| `LICENSE_IDENTITY_MISMATCH` | Stroj není ten, pro který je licence vydána, a 40denní ochranná lhůta uplynula |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | Předplatné vyžaduje pozornost |
| `MACHINE_REMOVED` | Stroj byl z účtu odebrán. Viz [Proč je prodloužení odmítnuto](/cs/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Repozitář patří k jinému předplatnému |
| `LICENSE_RENEWAL_FAILED` | Jakékoli jiné selhání |

## Delegace pro on-premise
<!-- proof: delegated-key, one-active -->

Server on-premise podepisuje licence vlastním klíčem, k čemuž ho opravňuje delegační certifikát od nadřazeného serveru účtů. Agent Rediacc ověřuje obě úrovně: certifikát vůči Rediacc a potom licenci vůči certifikátu. Stroj odmítne licenci, která překračuje tarif, velikost repozitáře nebo celkový počet vydání uvedené v certifikátu, nebo která se použije po vypršení certifikátu. Server on-premise sám počítá stroje a měsíční vydání. Každé předplatné má jeden aktivní certifikát a zákazníci ho spravují v portálu na adrese **/account/delegation-certs**.

Platnost, výchozí hodnoty tarifů, vynucení jediného aktivního certifikátu a postup v portálu popisuje stránka [Delegační certifikáty](/cs/docs/license-chain-delegation). Prodlužování offline, odhalování rozdvojení řetězce a audity popisuje stránka [Prodlužování a audit v izolovaném prostředí](/cs/docs/license-chain-air-gapped).

## Související

- [Delegační certifikáty](/cs/docs/license-chain-delegation)
- [Prodlužování a audit v izolovaném prostředí](/cs/docs/license-chain-air-gapped)
- [Instalace on-premise](/cs/docs/on-premise)
- [Předplatné a licencování](/cs/docs/subscription-licensing)
- [Kanály vydání](/cs/docs/release-channels)
