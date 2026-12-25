---
title: "Pravidla živé migrace"
description: "Označte kontejnery pro checkpoint a obnovení a pište aplikace, které obnovení přežijí."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: cs
sourceHash: "2ad4f41271fe5115"
---

# Pravidla živé migrace

Checkpoint a obnovení (CRIU) uloží stav paměti běžících kontejnerů, takže pokračují tam, kde skončily, na stejném nebo na jiném stroji. Zapíná se pro každý kontejner zvlášť a aplikace musí snést přerušená spojení, která obnovení způsobí.

## Zapnutí štítkem

Přidejte `rediacc.checkpoint=true` každému kontejneru, jehož stav procesů se má zachovat. Kontejnery bez štítku, například databáze a mezipaměti, se spustí načisto a zotaví se vlastními mechanismy (write-ahead log nebo append-only soubor). CRIU nainstaluje `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Nenastavujte capabilities pro CRIU ručně. `renet compose` přidá minimum, které označený kontejner potřebuje: malou sadu capabilities navíc, vypnuté omezení AppArmor a uživatelský jmenný prostor hostitele. Kontejnery bez štítku si ponechávají přísnější výchozí nastavení. Výchozí profil seccomp Dockeru zůstává v platnosti.

## Postupy s checkpointem

| Příkaz | Účinek |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Před zastavením uloží stav procesů. Další `repo up` ho obnoví. Jde o hlavní postup na jednom stroji. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Zachytí stav paměti a disku označených kontejnerů a přenese svazek. Obnovení proběhne na cíli. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Naklonuje stav běžícího původního repozitáře do forku. `repo up` na forku ho obnoví, zatímco původní repozitář dál běží. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Přesune repozitář i se stavem procesů. |
| `rdc repo up <repo> --skip-checkpoint` | Uložený stav ignoruje a spustí repozitář načisto. |

`repo up` obnoví data checkpointu automaticky, pokud existují. Obnovení se řídí `depends_on` v compose: nejprve se spustí databáze a počká se, až budou v pořádku, potom se obnoví označené aplikační kontejnery.

Obnovené procesy, které drží adresy původního repozitáře, se dostanou na služby samotného forku, takže používají data forku a nikdy data původního repozitáře.

## Pište aplikace, které obnovení přežijí

- **Spojení TCP jsou po obnovení neplatná.** Žádný podporovaný postup nezachovává navázaná spojení, takže každé trvalé spojení (pooly databáze, websockety, fronty) musí ošetřit `ECONNRESET` a připojit se znovu.
- Používejte knihovny pro pooly spojení, které se připojují znovu automaticky.
- Přidejte pojistku pro chyby zastaralých socketů vyvolané uvnitř knihoven, například obsluhu `uncaughtException` v Node.js.
- Zásady restartu neměňte. Spravují se automaticky.
- K ostatním službám se připojujte podle názvu služby, ne podle DNS názvů Dockeru.

Referenční implementací je [šablona heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat).

## Související

- [Pravidla Rediacc](/cs/docs/rules-of-rediacc)
- [Zálohování a obnova](/cs/docs/backup-restore)
- [Repozitáře](/cs/docs/repositories)
- [Tutoriál živé migrace](/cs/docs/tutorial-live-migration)
