---
title: "Pravidla živé migrace"
description: "Paměť kontejnerů se v této verzi neukládá: co dělá --checkpoint a co to znamená pro aplikaci."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: cs
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Pravidla živé migrace

> Paměť běžících kontejnerů se v této verzi neukládá ani neobnovuje. Každá aplikace se spustí ze svého disku.

| Příkaz | Účinek |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | V této verzi se odmítá. Aplikace se spustí ze svého disku. |
| `rdc repo push <repo> --to <machine> --checkpoint` | V této verzi se odmítá. Aplikace se spustí ze svého disku. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | V této verzi se odmítá. Aplikace se spustí ze svého disku. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | V této verzi se odmítá. Aplikace se spustí ze svého disku. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | V této verzi se odmítá. Aplikace se spustí ze svého disku. |
| `rdc repo up <repo> --skip-checkpoint` | V této verzi nemá žádný účinek: aplikace se vždy spustí ze svého disku. |
| `renet hub start --checkpoint` a štítek `rediacc.hub.checkpoint` | V této verzi nemá žádný účinek: nečinný kontejner se odstraní a jeho pracovní prostor zůstane. |
| Štítek `rediacc.checkpoint=true` | V této verzi nemá žádný účinek: nic neukládá a nedává kontejneru žádná práva navíc. Start aplikace to oznámí. |

## Co to znamená pro aplikaci

- **Paměť končí zastavením.** Co kontejner drží jen v paměti, je po zastavení, přesunu nebo spuštění na jiném stroji pryč a fork to nedostane. Co musí přežít, ukládejte do svazku.
- **Končí i spojení.** Každé trvalé spojení (pooly databáze, websockety, fronty) se musí samo znovu připojit. Používejte knihovny, které to umějí.
- **Kopie běžící aplikace** obsahuje to, co je v tu chvíli na disku, jako po výpadku proudu. Pokud má kopie obsahovat všechno, aplikaci nejprve zastavte.
- **Práva.** Služba, která sama pro sebe potřebuje capability jako `NET_ADMIN`, ji uvede ve svém souboru compose pomocí `cap_add`. Které se přijímají, popisují [Štítky capabilities](/cs/docs/services-privileges#capability-labels).
- **Zásady restartu** se spravují automaticky. Neměňte je.
- **Adresy.** K ostatním službám se připojujte podle názvu služby, ne podle DNS názvů Dockeru.

## Paměť uložená dřívější verzí

Aplikace může mít stále paměť, kterou uložila dřívější verze. Další start ji nepoužije: odloží ji stranou ve svazku a aplikace se spustí ze svého disku. Při startu se vypíše příkaz, který ji smaže.

## Související

- [Pravidla Rediacc](/cs/docs/rules-of-rediacc)
- [Zálohování a obnova](/cs/docs/backup-restore)
- [Repozitáře](/cs/docs/repositories)
- [Tutoriál živé migrace](/cs/docs/tutorial-live-migration)
