---
title: "Pravidla živé migrace"
description: "Co rdc v této verzi dělá s --checkpoint a --skip-checkpoint a co tento přepínač dosud vyžadoval."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: cs
sourceHash: "9bf150bef905c00f"
---

# Pravidla živé migrace

> `--checkpoint` se v této verzi nepřijímá. Aplikace se spustí ze svého disku. Tato stránka popisuje, co se v některé pozdější verzi může vrátit.

| Příkaz | Účinek |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | V této verzi se odmítá. Aplikace se spustí ze svého disku. |
| `rdc repo push <repo> --to <machine> --checkpoint` | V této verzi se odmítá. Aplikace se spustí ze svého disku. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | V této verzi se odmítá. Aplikace se spustí ze svého disku. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | V této verzi se odmítá. Aplikace se spustí ze svého disku. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | V této verzi se odmítá. Aplikace se spustí ze svého disku. |
| `rdc repo up <repo> --skip-checkpoint` | V této verzi nemá žádný účinek: aplikace se vždy spustí ze svého disku. |

## V pozdější verzi

Přepínač se v některé pozdější verzi může vrátit. Dosud vyžadoval následující.

Checkpoint a obnovení (CRIU) uloží stav paměti běžících kontejnerů, takže pokračují tam, kde skončily, na stejném nebo na jiném stroji. Zapíná se pro každý kontejner zvlášť a aplikace musí snést přerušená spojení, která obnovení způsobí.

### Zapnutí štítkem

Přidejte `rediacc.checkpoint=true` každému kontejneru, jehož stav procesů se má zachovat. Kontejnery bez štítku, například databáze a mezipaměti, se spustí načisto a zotaví se vlastními mechanismy (write-ahead log nebo append-only soubor). CRIU nainstaluje `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Nenastavujte capabilities pro CRIU ručně. `renet compose` přidá minimum, které označený kontejner potřebuje: malou sadu capabilities navíc, vypnuté omezení AppArmor a uživatelský jmenný prostor hostitele. Kontejnery bez štítku si ponechávají přísnější výchozí nastavení. Výchozí profil seccomp Dockeru zůstává v platnosti.

### Postupy s checkpointem

`repo up` obnoví data checkpointu automaticky, pokud existují. Obraz paměti se obnoví jen tehdy, když na disku od jeho pořízení nic neběželo. Jinak se aplikace spustí ze svého disku a rdc to oznámí. Obnovení se řídí `depends_on` v compose: nejprve se spustí databáze a počká se, až budou v pořádku, potom se obnoví označené aplikační kontejnery.

Obnovené procesy, které drží adresy původního repozitáře, se dostanou na služby samotného forku, takže používají data forku a nikdy data původního repozitáře.

### Pište aplikace, které obnovení přežijí

- **Spojení TCP jsou po obnovení neplatná.** Žádný podporovaný postup nezachovává navázaná spojení, takže každé trvalé spojení (pooly databáze, websockety, fronty) musí ošetřit `ECONNRESET` a připojit se znovu.
- Používejte knihovny pro pooly spojení, které se připojují znovu automaticky.
- Přidejte pojistku pro chyby zastaralých socketů vyvolané uvnitř knihoven, například obsluhu `uncaughtException` v Node.js.
- Zásady restartu neměňte. Spravují se automaticky.
- K ostatním službám se připojujte podle názvu služby, ne podle DNS názvů Dockeru.

Referenční implementací je [šablona heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat).

### Omezení checkpointů a obnovení

Pro checkpointy platí tato omezení:

- **Jádro.** Linux 6.1 nebo novější na obou strojích.
- **Hostitelská síť.** U kontejnerů s vlastní konfigurací sítě nelze vytvořit checkpoint.
- **Paměť.** Checkpoint je tak velký jako rezidentní paměť procesu. Proces, který drží v mezipaměti 4 GB, vytvoří checkpoint o velikosti 4 GB.
- **Fork za běhu na stejném stroji.** `rdc repo fork <name> --tag <tag> --checkpoint` a následné `rdc repo up` funguje i za běhu původního repozitáře. Obnovené procesy se přesměrují z adres původního repozitáře na vlastní adresy forku a první opětovné použití obnoveného spojení TCP přesto selže.

## Související

- [Pravidla Rediacc](/cs/docs/rules-of-rediacc)
- [Zálohování a obnova](/cs/docs/backup-restore)
- [Repozitáře](/cs/docs/repositories)
- [Tutoriál živé migrace](/cs/docs/tutorial-live-migration)
