---
title: Úložiště konfigurací
description: Šifrovaná synchronizace konfigurací CLI mezi zařízeními a členy týmu s odemykacími klíči, schvalováním a konfiguracemi pro jednotlivé týmy
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: cs
sourceHash: "3e4b39aca00657ee"
---

# Úložiště konfigurací

Úložiště konfigurací udržuje konfigurace CLI organizace synchronizované mezi zařízeními a členy týmu. Konfigurace se před nahráním zašifrují v zařízení, takže server uchovává jen šifrovaný text a nikdy nemá klíč, kterým by šla některá otevřít. Proti čemu to chrání a proti čemu ne, uvádí stránka [Zabezpečení](/cs/docs/config-storage-security).

## Jak to funguje

- **Klíč organizace.** Jeden klíč šifruje konfigurace všech týmů, pokud není zapnutá [izolace týmů](#team-isolation). Každý člen má jeho zapečetěnou kopii.
- **Způsoby odemknutí.** Odemykací klíč, což je přístupový klíč, který otevírá trezor, nebo obnovovací kód. Konfiguraci otevře kterýkoli z nich.
- **Schvalovací klíče.** Libovolný přístupový klíč. Podepisuje nebezpečné příkazy a konfiguraci nikdy neotevírá.

Odemykání platí pro jednotlivá zařízení. Po jednom odemknutí už běžná práce s CLI žádné potvrzení přístupovým klíčem nevyžaduje.

## Nastavení

Předpoklady: dvoufaktorové ověřování na účtu, poskytovatel přístupových klíčů s podporou PRF (nebo telefon přes QR kód) a Chrome 133+, Edge 133+, Firefox 130+ nebo Safari 17+.

1. V nastavení portálu otevřete **Trezor** a klikněte na **Nastavit trezor**.
2. Zaregistrujte odemykací klíč a klikněte na **Vytvořit úložiště konfigurací**.
3. Uložte si **obnovovací sadu**. Bez toho se nastavení nedokončí.
4. Přidejte na jiném zařízení samostatný schvalovací klíč, aby schvalování fungovalo i při ztrátě jednoho zařízení.
5. Připojte CLI:

```bash
rdc vault enable
```

Příkaz vypíše odkaz a párovací kód. Otevřete odkaz v prohlížeči přihlášeném ke stejnému účtu, potvrďte kód a odemkněte. Podrobnosti najdete na stránce [Připojení a synchronizace](/cs/docs/config-storage-sync).

## Odemykací a schvalovací klíče

Ve výchozím nastavení zastává obě úlohy jeden přístupový klíč, pokud umí odemykat. Člen nebo celá organizace mohou vyžadovat samostatný schvalovací klíč. Kompatibilitu přístupových klíčů a obnovovací sadu popisuje stránka [Klíče a obnova](/cs/docs/config-storage-keys).

## Schvalování

Nebezpečný příkaz mění nebo odstraňuje data na stroji nebo v repozitáři.

- **Bezpečný režim (výchozí).** Každý nebezpečný příkaz vyžaduje jedno potvrzení schvalovacím klíčem. To platí jen pro daný příkaz a jen jednou.
- **Nebezpečně povolit.** Ve výchozím stavu vypnuto. Vlastník nebo správce ho povolí pro organizaci a člen si ho pak zapne na 15 minut až 8 hodin. Dokud neskončí, zobrazuje se banner.
- **Čeho se to netýká.** Grand repozitáře a odstraňování celých repozitářů vyžadují potvrzení i při zapnutém režimu Nebezpečně povolit a tento režim se nevztahuje na příkazy, které navrhne AI. AI se před některými kroky člena zeptá a jiné kroky mohou proběhnout bez dotazu.

## Konfigurace pro jednotlivé týmy

Nastavení organizace určuje, kolik konfigurací smí mít jeden tým. Vlastník nebo správce ho po potvrzení své totožnosti mění na stránce Trezor.

| Nastavení | Chování |
|---|---|
| **Jedna** (výchozí) | Každý tým má jedinou konfiguraci. |
| **Více** | Tým smí mít více než jednu. |

- Organizace, které už měly u týmu několik konfigurací, začínají s volbou **Více**. Přepnutí zpět na **Jedna** je odmítnuto, dokud má některý tým více než jednu.
- První konfigurace týmu je jeho **výchozí** a konzole otevírá právě ji. Po odstranění výchozí konfigurace se výchozí stane nejstarší zbývající konfigurace týmu.
- Při volbě **Jedna** nabídne `rdc vault enable` u týmu, který už konfiguraci má, připojení k ní. Bez terminálu skončí chybou, která uvádí ID konfigurace. Pro připojení spusťte příkaz znovu s `--config-id <id>`.

## Pojmenování konfigurací

Konfigurace může mít název, například `prod-eu`. Název se před nahráním zašifruje v prohlížeči nebo v CLI, takže server uchovává jen šifrovaný text a nikdy ho nečte. Názvy jsou v rámci týmu jedinečné, porovnávají se bez ohledu na velikost písmen a nadbytečné mezery a mají 1 až 64 znaků. Konfigurace bez názvu zobrazuje své krátké ID.

```bash
rdc vault enable --name prod-eu
```

- **Existující název.** CLI se bez dotazu připojí ke konfiguraci s tímto názvem v týmu.
- **Nový název.** CLI vytvoří konfiguraci s tímto názvem.
- **Obsazený název.** Příkaz skončí a uvede ID existující konfigurace. Zvolte jiný název, nebo se připojte pomocí `--config-id <id>`.
- **Výchozí.** Bez `--name` se použije název místní konfigurace.

V portálu volba **Pojmenovat** přiřadí název nepojmenované konfiguraci a přejmenováním ho změníte. Změna klíče znovu zašifruje všechny názvy.

## Změny od ostatních členů
<!-- proof: config-change-toast -->

Když jiný člen odešle změny, portál se o nové verzi dozví do pěti minut, nebo ihned po přepnutí na jeho okno, a každý, kdo má ke konfiguraci přístup, vidí, kdo ji zapsal.

- **Oznámení.** Odemčený portál novější verzi sám načte a zobrazí oznámení, například `v43, autor <name>, před 2 min: změněno machines/x`, s prvními dvěma změněnými cestami a počtem ostatních. Vlastní změna provedená na jiném počítači nebo přes CLI se zobrazí jako `v43, autor: vy, mimo tuto kartu`. Když jméno není známé, zobrazí se `člen organizace`.
- **Zamčeno.** Zamčený portál nic nenačítá a zobrazí `Konfigurace se změnila (v43, autor <name>). Pro načtení odemkněte.`, jednou pro každou verzi a stejnými slovy i u vlastní změny.
- **Sloučení v editoru.** Editor konfigurace nikdy nepřepíše neuložené změny. Zobrazí upozornění, že existuje novější verze, a sloučí ji při uložení: úpravy různých polí se spojí a pole změněné na obou stranách se vypíše, abyste u každého řádku mohli ponechat svou úpravu, nebo převzít druhou verzi. Uložit nelze, dokud není rozhodnuto o všech řádcích a výsledek neprojde kontrolou schématu.
- **CLI.** `rdc vault status` ukazuje verzi v mezipaměti a verzi na serveru s tím, kdo a kdy ji zapsal. Offline vypíše `serverVersion: unknown`. Odeslání, které je i po třech pokusech v konfliktu, uvede verzi na serveru a jejího autora a odkáže na `rdc vault refresh`.

## Izolace týmů
<!-- proof: config-isolation -->

Ve výchozím stavu sdílejí konfigurace všech týmů jeden klíč organizace a o tom, kdo čte který tým, rozhoduje server. Se zapnutou izolací týmů má každý tým vlastní úložiště konfigurací a vlastní klíč, takže člen jednoho týmu nemá žádný klíč ke konfiguracím jiného týmu.

Přechod organizace na samostatné úložiště pro každý tým není v této verzi dostupný. Organizace, která přešla dříve, si úložiště týmů ponechává a může se vrátit.

### Co vidí členové

- **Portál.** Při dalším odemknutí se otevřou úložiště týmů, do kterých člen patří. Když člen otevírá úložiště poprvé, portál si vyžádá kód trezoru tohoto úložiště, který vlastník nebo správce přečte během hovoru nebo osobně.
- **CLI.** První příkaz po změně oznámí, že se konfigurace přesunula. Pokud už zařízení má přístup k úložišti týmu, stačí příkaz spustit znovu. Jinak zpráva ukáže příkaz `rdc vault enable`, který je potřeba spustit.

### Vypnutí

Udělat to může jen vlastník, v portálu na adrese `/account/config-storage/isolation` pomocí **Vypnout izolaci týmů**. Prohlížeč přesune všechny uložené verze zpět do úložiště organizace a odstraní úložiště týmů. Vlastník nejprve zadá kód každého člena, který měl jen úložiště týmu. Stránka pak zobrazí odkaz, kterým tito členové otevřou úložiště organizace.

Dokud se přesun nedokončí, jsou konfigurace týmů jen pro čtení. Pokud se karta zavře, otevřete stránku znovu: bude pokračovat se zbývajícími týmy.

### Před čím nechrání

- **Dřívější kopie.** Kdo měl klíč organizace před změnou, může stále otevřít kopie vytvořené před ní, například offline mezipaměť nebo zálohu. Izolace chrání to, co se zapíše později.
- **Konfigurace na úrovni organizace.** Není izolovaná, takže do ní nepatří tajemství, které některý tým nesmí vidět.
- **Vlastníci a správci.** Mohou otevřít úložiště každého týmu.
- **Nepřátelský server.** Dodává kód portálu, takže by mohl číst to, co prohlížeč dešifruje.

Po změně [změňte klíč organizace](/cs/docs/config-storage-keys#change-the-organization-key), aby starý klíč bývalých členů už neotevíral konfiguraci na úrovni organizace.

## Zatím není k dispozici

- Výběr jiné výchozí konfigurace z portálu.
- Přechod organizace na samostatné úložiště konfigurací pro každý tým.

## Související

- [Klíče a obnova](/cs/docs/config-storage-keys): přístupové klíče, obnovovací sada, členové a změna klíče
- [Připojení a synchronizace](/cs/docs/config-storage-sync): připojení strojů bez obsluhy, čtení offline, verze
- [Zabezpečení](/cs/docs/config-storage-security): ochrana, omezení a řešení potíží
- [Model zabezpečení](/cs/docs/security-model): kdo co vidí
- [Webová konzole](/cs/docs/web-console): odemykání v prohlížeči
