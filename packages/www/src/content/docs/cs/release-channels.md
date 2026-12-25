---
title: "Kanály vydání"
description: "Čím se liší Edge a Stable a který kanál provozovat."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: cs
sourceHash: "ae269d80d87b7991"
---

Rediacc vydává aktualizace CLI dvěma kanály, **Stable** a **Edge**. Oba se připojují ke stejnému produktu, takže účet, jeho tarif a limity jsou v obou totožné. Kanály se liší jen tím, jak brzy se vydání dostane do instalace.

## Porovnání kanálů

| | Stable | Edge |
|---|---|---|
| **Četnost nasazení** | Po 7 dnech ověřování na Edge | Každé sloučení do main |
| **Vhodné pro** | Produkci a placené úlohy | Brzký přístup a vyzkoušení |
| **Kompromis** | Nejnovější funkce přicházejí až o 7 dní později | Novější, méně otestovaný kód |
| **Tarify, limity, účet a data** | Stejné | Stejné |

Výchozí je Edge: instalační skripty a `rdc update` ho použijí, pokud není zvolený kanál nebo už není uložený v konfiguraci. Pro produkci a placené úlohy se volí Stable. Kritické opravy lze vydat do Stable bez čekání na ověřovací dobu.

## Jak probíhá povýšení

1. Každé sloučení do main se ihned vydá do Edge.
2. Po 7 dnech v Edge se vydání povýší do Stable.
3. Kritická oprava může jít do obou kanálů najednou.

Stable tedy za Edge zaostává nejvýše o 7 dní a ověřovací doba zachytí regrese dřív, než se do něj dostanou.

## Jeden produkt, dva kanály

Účet sídlí ve svém datovém regionu (`eu.rediacc.cloud`, `us.rediacc.cloud` nebo `asia.rediacc.cloud`) bez ohledu na to, který kanál běží. Přepnutí kanálu se účtu, jeho dat ani předplatného nedotkne. Viz [Datové regiony](/cs/docs/data-regions).

## Přepnutí kanálu

CLI používá kanál zvolený při instalaci. Instalační příkazy, nastavení správce balíčků a tagy Docker pro jednotlivé kanály popisuje [Instalace](/cs/docs/installation). Nainstalované CLI přepnete takto:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Pravidla verzí

Hlavní správce nasazení nastavuje na adrese **/account/admin/version-policy** nejstarší verze klientů, které služba přijímá, takže lze vydání vyřadit, aniž by se čekalo na aktualizaci všech instalací. Každý typ klienta (CLI, desktop a web) má vlastní řádek.

1. **Add** s názvem typu klienta vedle textu **Add policy for:** otevře nový řádek pro typ klienta, který ho nemá.
2. **Edit** nastaví **Min Version**, pod kterou služba klienta odmítne, a **Warn Version**, pod kterou klientovi oznámí, aby se aktualizoval.
3. **Save**, v novém řádku **Add**, zaznamená změnu s časem a správcem, který ji provedl.

## Související

- [Instalace](/cs/docs/installation)
- [Datové regiony](/cs/docs/data-regions)
