---
title: "Zabezpečení úložiště konfigurací"
description: "Může Rediacc číst uložená hesla a klíče? Co úložiště konfigurací chrání, co chránit nemůže a jak opravit běžné chyby."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: cs
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Zabezpečení úložiště konfigurací

Rediacc nemůže z uložené konfigurace přečíst hesla, klíče ani jiné hodnoty, protože jeho server nemá žádný klíč, který by ji otevřel. U příkazu nebo chatu, který běží v hostované příkazové službě, je to jinak: tato služba si potřebné části otevře ve své operační paměti na omezenou dobu ([co otevírá a na jak dlouho](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Úložiště konfigurací je postavené tak, aby kompromitace dat uložených na serveru neodhalila konfiguraci. Server, který podává změněnou webovou aplikaci, je jiný případ. Tato stránka uvádí, co je chráněno, čemu žádný návrh nezabrání a jak řešit běžné chyby.

## Co je chráněno

Uložené konfigurace zůstávají důvěrné i při kompromitaci serveru: nemá žádný klíč organizace, žádný odemykací tajný údaj ani žádný soukromý klíč. Každá konfigurace je svázána se svým úložištěm, týmem a verzí, takže server ji nemůže nepozorovaně zaměnit ani změnit.

Týmy ve výchozím stavu odděluje **řízení přístupu na straně serveru, ne kryptografická izolace**: jeden klíč organizace šifruje konfigurace všech týmů a server vynucuje, které týmy smí člen číst. Při zapnuté [izolaci týmů](/cs/docs/config-storage#team-isolation) má každý tým vlastní klíč; přechod organizace na ni není v této verzi dostupný.

## Čemu žádný návrh nezabrání

Vývojářským nástrojům ve vlastním odemčeném prohlížeči, skriptu běžícímu na stránce, dokud je odemčená, škodlivé webové aplikaci z nedůvěryhodného serveru a rozšířením prohlížeče s přístupem ke stránce.

## Co server může a nemůže

| Server může | Server nemůže |
|---|---|
| Vidět ID konfigurací, týmy, čísla verzí, časové značky, velikosti blobů, počty a typy polí a IP adresy klientů | Vidět názvy strojů, repozitářů ani úložišť (jsou zaslepené) ani hodnoty z konfigurace |
| Vidět počet zapečetěných částí konfigurace (každý stroj, repozitář a poskytovatel AI je samostatná část, stejně jako nastavení a klíče), a tedy vidět, že nějaká část přibyla nebo byla odstraněna | Vidět název části |
| Odmítnout, zdržet nebo odstranit konfigurace a jejich historii | Vydat obsah jedné konfigurace za jinou nebo ho upravit, aniž to zařízení zjistí |
| Vydat starou verzi zařízení, které novější nikdy nevidělo | Vydat CLI starší verzi, než jakou už vidělo |
| Skrýt před vámi verzi nebo si nechat kopii vámi vymazané verze | Vydat jednu verzi za jinou |

## V prohlížeči

- Klíč organizace zůstává uvnitř jednoho workeru na pozadí prohlížeče a nelze ho exportovat. Jedno odemčení platí pro všechny otevřené karty.
- Tajné údaje se zobrazují skryté a najednou se odkryje jen jedna hodnota na 2 minuty.
- Konfigurace se zamkne na požádání, při odhlášení nebo po době nečinnosti, kterou si člen zvolí (5 minut až 4 hodiny, ve výchozím stavu 30 minut), v mezích daných organizací. Zamčení také ukončí relace příkazů a režim Nebezpečně povolit.

## Další ochrany

- **Odstranění vyžaduje znalost.** Odebrat uloženou hodnotu lze jen s důkazem, že byla známá, takže agent s částečným přístupem nemůže pole potichu zahodit.
- **Střídání tokenů.** Tokeny konfigurace se mění při každém požadavku, jsou vázané na IP adresu prvního použití a po 7 dnech bez použití vyprší.
- **Zapečetění v klidu.** Soubory místní mezipaměti a tokenů obsahují tajné údaje jen jako šifrovaný text pod klíčem v klíčence operačního systému, takže zkopírovaný konfigurační soubor nebo záloha je při zapnutém pečetění neodhalí (`rdc config seal off` a `REDIACC_SECRET_STORE=file` ho vypnou; viz [Připojení a synchronizace](/cs/docs/config-storage-sync)).
- **Odvolání přístupu.** Odebráním člena se okamžitě odstraní jeho klíče i tokeny. Co si už stáhl, zůstává na jeho zařízení a další změna klíče zabrání, aby jeho starý klíč otevřel novější verze.

## Řešení potíží

| Chyba | Příčina | Řešení |
|---|---|---|
| PRF not supported | Přístupový klíč neumí vytvořit tajný údaj PRF | Používejte ho jako schvalovací klíč a odemykejte poskytovatelem PRF nebo telefonem přes QR |
| X25519 not supported | Příliš starý prohlížeč | Aktualizujte na Chrome 133+, Edge 133+, Firefox 130+ nebo Safari 17+ |
| Already configured | Organizace už úložiště má | Spravujte ho na `/account/config-storage` |
| Token expired | 7 dní bez aktivity nebo změna sítě | Spusťte `rdc auth login` nebo `rdc vault enable` |
| Konfigurace se vrátila ve starší verzi | Server vrátil starší kopii, než jakou už zařízení vidělo | Zkuste to znovu, a pokud potíž trvá, nahlaste ji |
| Cannot remove last member | Úložiště by se tím trvale zamklo | Nejprve přidejte dalšího člena |
| Schválení odmítnuto | Příkaz se po schválení změnil, nebo už bylo schválení použito | Spusťte příkaz znovu a schvalte ho |

## Související

- [Úložiště konfigurací](/cs/docs/config-storage)
- [Model zabezpečení](/cs/docs/security-model)
- [Proxy a vykonavatel](/cs/docs/proxy-and-executor)
