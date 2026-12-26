---
title: Az AI-ügynökök műveleteinek auditnaplója
description: Olvassa és ellenőrizze a manipulációt jelző helyi auditnaplót, amely az rdc-n keresztüli minden konfigurációmódosítást, elutasítást és felfedést rögzít.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: hu
sourceHash: "e4ad9668090b51c9"
---

Az `rdc`-n keresztül a konfiguráción végzett minden módosítás, minden elutasítás és minden engedélyezett `--reveal` egy sort ír a helyi auditnaplóba. Minden sor tartalmazza az előző sor hash értékét, így bármelyik sor szerkesztése vagy törlése megszakítja a láncot az összes utána következő sornál. A napló sosem tartalmaz titkos értékeket, ezért biztonságosan átadható egy biztonsági ellenőrnek, vagy csatolható egy hibajelentéshez. A láncnak van egy korlátja: a napló egy fájl azon a számítógépen, amelyen az `rdc` fut, így aki azt a számítógépet irányítja, továbbra is lecserélheti az egész fájlt.

## Mit rögzít egy sor

Minden sor JSON, amely tartalmazza az időpontot, a végrehajtót (`human`, vagy `agent` az azonosításhoz használt jelekkel), a parancsot, az érintett konfigurációs útvonalakat, az eredményt és az előző sor hash értékét. Az eredmény `ok`, `refused` (indoklással) vagy `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

A napló a felhasználó Rediacc konfigurációs könyvtárában található, csak az adott felhasználó olvashatja, és 10 MB elérésekor új fájlba vált. A titkosított konfigurációtárat használó szervezeteknél a kiszolgáló szervezetenként és naponként egy második láncot is vezet.

## A napló olvasása

1. A legutóbbi bejegyzések listázása: `rdc config audit log --since 24h`.
2. Szűkítés útvonal szerint: `rdc config audit log --path '/credentials/*'`.
3. Csak az ügynökök műveleteinek megjelenítése: `rdc config audit log --actor agent`.
4. Az új bejegyzések élő követése: `rdc config audit tail` (a Ctrl+C leállítja).

## A lánc ellenőrzése

Futtassa az `rdc config audit verify` parancsot. Vagy azt jelzi, hogy a lánc N bejegyzésen keresztül ép, vagy megadja az első sort, ahol a fájlt szerkesztették vagy megsérült.

## Amit a napló sosem tartalmaz

- Titkos értékek, jelmondatok, tokenek és SSH-kulcsok nyílt szövegben.
- Egy sikertelen `--current` ellenőrzés régi és új értéke. Csak a 8 karakteres kivonat-előtag jelenik meg.

## Kapcsolódó oldalak

- [AI-ügynökök biztonsága](/hu/docs/ai-agents-safety)
- [Titkok, kitakarás és forkok](/hu/docs/ai-agents-safety-secrets)
- [Biztonsági modell](/hu/docs/security-model)
