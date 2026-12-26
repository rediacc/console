---
title: "Zálohy kritické úrovně"
description: "Nastavte cíl ochrany pro repozitář, který smí přijít nanejvýš o minuty, ne o den, pozastavte aplikaci hookem a upravte velikost buňky."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: cs
sourceHash: "ee55e3ed023ec27a"
---

# Zálohy kritické úrovně

Repozitář, který smí přijít nanejvýš o minuty, ne o den, má deklarovaný cíl ochrany. Snímky se pak pořizují v krátkých intervalech, nahrávají se jen změněné buňky a účet cíl hlídá.

## Deklarace cíle

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Změřte, jak moc se repozitář mění, pomocí `rdc backup churn`. Výsledkem je odhad a doporučená velikost buňky.
2. Deklarujte cíl pro jeden repozitář pomocí `--repo-rpo <repo>=<duration>`, nebo pro všechny repozitáře, které strategie pokrývá, pomocí `--rpo <duration>` (nejméně `5m`, hodnota `none` cíl zruší).
3. Přečtěte si odhad měsíčních nákladů, který příkaz vypíše. Repozitář bez měření je odmítnut, dokud neproběhne `churn` nebo nepřidáte `--no-estimate`. `--dry-run` změnu ukáže, ale nezapíše.

Cílem je okno ztráty: doba mezi poslední změnou, kterou obnovení dokáže vrátit, a selháním, včetně doby nahrávání. Běh, který skončí později, než určuje cíl, znamená nesplnění, i když se snímek povedl. `rdc machine health` ukazuje vedle cíle dosaženou hodnotu.

U nezměněného repozitáře se místo nového snímku zaznamená běh `unchanged`. Každý běh má časový limit, takže zaseknutý běh je ukončen a počítá se jako nesplnění. Na jednom stroji běží vždy jen záloha jednoho repozitáře.

## Upozornění na nesplněný cíl

Proud s cílem posílá vlastní upozornění, když je jeho další běh po termínu nebo jeho poslední tři běhy cíl nesplnily, nejvýše jednou za 6 hodin na proud. Upozornění uvádí cíl, dosaženou hodnotu a důvod. Zjišťování běží každou hodinu, takže upozornění se může za nesplněním zpozdit až o hodinu. Proud bez cíle zůstává v denním souhrnu.

## Hook před zálohou

Repozitář může svou aplikaci kolem zmrazení pozastavit pomocí dvou volitelných funkcí v Rediaccfile.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Při horkém běhu se spustí `backup_prepare`, souborový systém se zmrazí a potom se vždy spustí `backup_finish`, i když příprava selhala. Nahrávání začne až po návratu z `backup_finish`, takže aplikace během nahrávání nikdy nečeká. Každá funkce má ve výchozím stavu limit 30 sekund (nejvýše 300) a po jeho překročení je ukončena. Snímek, který hook použil, se zaznamená jako `app-quiesced`, snímek bez hooku jako `crash-consistent`. Studený běh hook nikdy nepoužívá.

Hook je kód z repozitáře a běží bez přihlašovacích údajů k zálohám. Hook, který selže nebo překročí limit, se zaznamená a nahlásí. Když limit překročí funkce `backup_finish`, upozornění se odešle okamžitě, protože aplikace může být stále pozastavená.

## Velikost buňky

Výchozí buňka má 4 MiB. Repozitář s drobnými roztroušenými zápisy, například úložiště pošty, nahraje při 1 MiB mnohem méně bajtů, zatímco velkým souvislým zápisům menší buňka nijak nepomůže. `rdc backup churn` velikost doporučí a `--repo-cell-size mail=1M` ji použije při `strategy set`.

Po změně velikosti buňky se záloha repozitáře zakládá od začátku: každá buňka se nahraje znovu a účtuje se jako aktivní, dokud pravidlo uchovávání neodstraní starý řetězec, a forky se starou mřížkou se přestanou deduplikovat. Naplánovaný běh mřížku sám nikdy nemění. Velikost, která by obraz rozdělila na více než 262 144 buněk, je odmítnuta.

## Související

- [Uchovávání a úložiště](/cs/docs/backup-restore-retention)
- [Plánované zálohy](/cs/docs/backup-restore-schedules)
- [Ověření a oprava](/cs/docs/backup-restore-verify)
