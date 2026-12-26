---
title: "Studené snímky"
description: "Zastavení repozitáře kolem zmrazení, aby byl uložený obraz konzistentní z pohledu aplikace, a co studený běh odmítne."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: cs
sourceHash: "2836918c2216fdac"
---

# Studené snímky

Horký snímek je konzistentní jako po pádu: odpovídá stavu po výpadku napájení a vzniká bez odstávky. Většina databází a front se z něj dokáže zotavit. Studený snímek zastaví kontejnery repozitáře před zmrazením, takže aplikace otevře obraz, aniž by se musela nejprve zotavovat. Cenou za tuto záruku je krátká odstávka.

```bash
rdc backup snapshot my-app --cold
```

## Co dělá studený běh

Pro každý vybraný repozitář:

1. Zastaví jeho kontejnery přes hook `down()` v Rediaccfile.
2. Zapíše repozitář na disk.
3. Ověří, že se kontejnery zastavily.
4. Vytvoří okamžitou kopii repozitáře k danému okamžiku.
5. Kontejnery znovu spustí.

Nahrávání začne až poté, co všechny repozitáře znovu běží. Odstávka odpovídá zastavení a spuštění a neroste s velikostí repozitáře, protože kopie trvá stejný okamžik při jakékoli velikosti. U repozitáře bez běžících kontejnerů vzniká snímek bez odstávky.

Obvyklé zastavení a spuštění na repozitář: 5-15 s u malého, 20-45 s u webové aplikace s mezipamětí, 60-120 s u databáze s frontami a poštou. Repozitáře se restartují souběžně, takže celková doba běhu závisí na hostiteli.

## Co studený běh odmítne

Studený běh se nikdy potichu nezmění na horký.

- **Kontejnery, které se nezastavily.** Repozitář je odmítnut. Když zastavení nelze potvrdit, považují se kontejnery za nezastavené.
- **Nečitelná licence.** Takový repozitář se přeskočí a nezastaví se. Pokud není čitelná žádná, běh je odmítnut dřív, než se cokoli zastaví.
- **Druhý studený běh na stejném datovém úložišti.** Obsazený zámek ho rovnou odmítne.

Je-li běh přerušen ve chvíli, kdy jsou kontejnery zastavené, před ukončením se znovu spustí, a pokud běh už neexistuje, znovu je spustí obnova stroje.

## Zkontrolujte výsledek

Pokud `up()` po snímku selže, kontejnery se restartují přímo a watchdog to opakuje, dokud neběží, bez ohledu na jejich zásady restartu.

1. Spusťte `rdc machine status <machine> --containers` a porovnejte s očekávanou sadou.
2. Přečtěte poslední řádek logu běhu, `Cold backup: post-snapshot restart summary`. Neprázdné `failed_repos` uvádí repozitáře, které je třeba prověřit.

## Překrývající se plány

Běh, který trvá déle než interval plánu, další do fronty nezařadí. Spuštění časovače během běhu se zahodí bez upozornění a bez dohánění a `Persistent=true` je nezopakuje. U služby, která se aktivuje déle, než byste čekali, zkontrolujte `systemctl show <unit> -p ActiveEnterTimestamp`. Chcete-li, aby proběhl každý cyklus, použijte `OnUnitInactiveSec` místo `OnCalendar`: každý běh se pak spustí po skončení předchozího a denní doba se postupně posouvá.

## Volba mezi horkým a studeným

| | Horký | Studený |
|---|-----|------|
| Konzistence | Jako po pádu | Z pohledu aplikace |
| Odstávka | Žádná | Zastavení a spuštění po repozitářích |
| Četnost | Každou hodinu nebo častěji | Denně nebo týdně |

Oba zapisují do stejného úložiště bloků a data, která mají oba společná, se ukládají jen jednou. Repozitář může mít hodinovou horkou strategii i týdenní studenou. Strategie popisuje stránka [Plánované zálohy](/cs/docs/backup-restore-schedules).

## Související

- [Snímky záloh](/cs/docs/backup-restore-snapshots)
- [Automatické spouštění a obnova](/cs/docs/autostart-recovery)
