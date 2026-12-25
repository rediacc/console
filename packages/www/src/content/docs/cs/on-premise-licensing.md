---
title: "Licencování on-premise"
description: "Jak se server on-premise licencuje delegačním certifikátem a jak certifikát použít, prodloužit a řešit potíže s ním."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: cs
sourceHash: "1b2e28f4417b433d"
---

# Licencování on-premise

Server on-premise vydává licence místně na základě delegačního certifikátu podepsaného nadřazeným serverem. Certifikát opravňuje vlastní podpisový klíč serveru a udržuje ho v mezích limitů tarifu daného předplatného. Kryptografický návrh popisuje stránka [Řetězec licencí a delegace](/cs/docs/license-chain). Tato stránka popisuje provoz.

## Jedno předplatné, jedna instalace

Předplatné má nejvýše jeden aktivní delegační certifikát. Každá instalace vynucuje své limity podle vlastní místní evidence, takže druhý certifikát by kvótu znásobil a evidence by nešlo sladit. Oddělená prostředí, například testovací (staging), obnova po havárii nebo jiný region, potřebují každé vlastní předplatné. Vytvoření druhého aktivního certifikátu je odmítnuto s uvedením existujícího certifikátu a s volbou buď ho prodloužit (řetězec se zachová), nebo ho odvolat a vytvořit nový (řetězec začne znovu).

## Jak se certifikát doručí

Instalace vygeneruje podpisové klíče na stroji a přihlášený účet vydá certifikát přesně pro tento klíč. Instalace potřebuje přihlášení, které smí vydávat delegační certifikáty. Starší přihlášení nebo člen bez tohoto oprávnění dostane pokyn spustit znovu `rdc auth login` jako vlastník nebo správce s 2FA. Certifikáty lze vytvořit i v portálu v části **Certifikáty**. Pro stroje bez spojení se serverem účtů viz [On-premise offline a CLI](/cs/docs/on-premise-offline).

## Výměna nebo prodloužení certifikátu

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Příkaz předá certifikát běžícímu serveru, který ho ověří a odpoví. Server s odchozím spojením HTTPS na server účtů certifikát s blížícím se koncem platnosti prodlužuje automaticky pomocí tokenu jen pro prodlužování, vytvořeného při instalaci. Když se prodloužení nezdaří, ponechá se současný certifikát až do konce platnosti a pokus se později zopakuje.

## Když je certifikát odmítnut
<!-- proof: cert-at-boot, no-signing-without-cert, free-tier-relay -->

Server odmítne certifikát při startu, když má chybný formát, byl vydán pro jiný klíč nebo ho nepodepsal Rediacc. Server ho pak odloží stranou, běží dál a žádné licence nepodepisuje: na žádost o licenci odpoví 503 `DELEGATION_CERT_REFUSED` a `rdc server status` zobrazí `cert REFUSED (reason)`. Stav také ukazuje bezplatný tarif, ale v tomto stavu může server jen předávat žádosti o bezplatné licence do Rediacc, k čemuž je potřeba připojení k internetu. Napravíte to spuštěním `rdc server cert apply` s platným certifikátem.

Prošlý certifikát zůstává načtený, ale server s ním žádné licence nepodepisuje. Na žádost o licenci odpoví 503 `DELEGATION_CERT_EXPIRED`. Stroje také odmítnou licence vydané dříve pod stejným certifikátem. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` a plánované zálohy se zastaví, dokud se nepoužije platný certifikát a licence se neprodlouží. `repo up`, `repo exec`, `repo down` a automatické spouštění po restartu dál fungují a běžící služby pokračují.

| Důvod | Příčina |
|---|---|
| `malformed` | Soubor není platný certifikát |
| `bad-signature` | Nepodepsán nakonfigurovaným nadřazeným klíčem |
| `wrong-key` | Vydán pro jiný klíč, než má tento server |
| `expired` | Platnost už skončila |
| `not-newer` | Není novější než platný certifikát |
| `other-subscription` | Patří k jinému předplatnému |
| `chain-ahead`, `chain-fork` | Neodpovídá místní evidenci vydaných licencí na serveru |
| `no-upstream-key` | Server nemá nadřazený klíč pro ověření |

## Bezpečnostní vlastnosti

Model delegace chrání před padělanými licencemi (server podepisuje jen v mezích limitů tarifu), sdílením certifikátu mezi nasazeními (prodloužený certifikát odpovídá jen řetězci serveru, který o něj požádal), obcházením kvóty pomocí více instalací (jeden certifikát na předplatné) a vrácením řetězce zpět. Token pro prodlužování umožňuje jen prodloužení.

Nechrání před únikem soukromého klíče serveru on-premise, kterým lze podepisovat licence, dokud certifikát nevyprší. Certifikát odvolejte, vydejte nový pro nový klíč a licence podepsané starým klíčem považujte za podezřelé. Kořenem důvěry je nadřazený hlavní klíč.

## Související

- [Instalace on-premise](/cs/docs/on-premise)
- [On-premise offline a CLI](/cs/docs/on-premise-offline)
- [Řetězec licencí a delegace](/cs/docs/license-chain)
- [Předplatné a licencování](/cs/docs/subscription-licensing)
