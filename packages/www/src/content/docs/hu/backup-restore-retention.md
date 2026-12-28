---
title: "Biztonsági mentések megőrzése és tárhelye"
description: "Adja meg, mennyi pillanatkép-előzményt őrizzen meg a rendszer, késleltesse a törlési kéréseket, és nézze meg az élő és a várakozó tárhelyet."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: hu
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Biztonsági mentések megőrzése és tárhelye

A megőrzést a kiszolgáló érvényesíti a darabtáron (chunk store), ezért kliensoldali takarításra nincs szükség. Az irányelv egy adattár leszármazási vonalához tartozik: az adattár és a forkjai közös előzményeken osztoznak, a névre beállított irányelv pedig az egész családra vonatkozik. Minden mentési folyam (egy adattár egy gépen) külön is védett, így a megőrzés sosem távolítja el egy folyam legújabb pillanatképeit vagy jelenlegi horgonyát, és ha egy fork a saját előzményeit takarítja, azzal nem csökkentheti egy másik folyam védett minimumát.

Ha nincs megadva irányelv, a kiszolgáló vagy a csomag alapértelmezése érvényes.

## Irányelv megadása

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Az érvényes irányelvet és annak forrását az `rdc backup retention my-app` paranccsal olvashatja ki. Név megadása nélkül a parancs csak a beállított irányelveket listázza, egy alkalmazást és forkjait egy sorban.
2. Futtassa a `preview` parancsot, hogy lássa, mit törölne a következő takarítás, és mennyi helyet szabadítana fel. Semmi sem törlődik.
3. Futtassa a `set` parancsot legalább egy szabállyal. A `set` minden szabályt lecserél, ezért mindig a teljes irányelvet adja meg, a szabály nélküli `set` parancsot pedig a kiszolgáló elutasítja.
4. A `clear` parancs visszaállítja az alapértelmezést. Ekkor az alapértelmezés érvényes, amely a régebbi mentéseket is törli. Késleltetett törlési időablak esetén előfordulhat, hogy a módosítás csak később lép hatályba.

| Szabály | Mit őriz meg |
|------|-------|
| `--keep-last <n>` | A legfrissebb pillanatképeket |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Ennyi időszak mindegyikéből a legújabb pillanatképet |
| `--keep-within <duration>` | A folyam legújabb pillanatképétől számított időtartamon belüli összes pillanatképet, például `24h` |
| `--stream <id>` | Az irányelvet egyetlen folyamra alkalmazza |

Egy stratégia is hordozhatja az adattáraira vonatkozó irányelvet: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, a `--retention none` pedig eltávolítja. Az irányelv azokra az alkalmazásokra vonatkozik, amelyeket maga a stratégia lefed. A csak egy forkot lefedő stratégia nem állít be irányelvet, mert a fork osztozik az alkalmazása előzményein. Ugyanezért egy alkalmazás irányelve a forkjai régi mentéseit is eltávolítja.

Ha két eltérő irányelvű stratégia fedi le ugyanazt az alkalmazást, egyik irányelv sem kerül elküldésre, és az `rdc backup schedule` mindkét stratégiát megnevezi. Adja meg mindkettőnek ugyanazt a `--retention` értéket, hagyja ki az alkalmazást az egyikből, vagy állítson be irányelvet magára az alkalmazásra a `retention set` paranccsal. A már hatályban lévő irányelv addig megmarad, az `rdc backup retention clear my-app` pedig visszaállítja az alapértelmezést.

Az ellenőrzésen átment legújabb pillanatképek szintén védettek, lásd: [Ellenőrzés és javítás](/hu/docs/backup-restore-verify).

Egyetlen pillanatképet az `rdc backup snapshots delete my-app <snapshot-id>` paranccsal törölhet. A csak általa használt adatok a [törlési késleltetés](#delayed-destruction) után 7 nappal törlődnek. Egy fork pillanatképének törlését az alkalmazás neve alatt a parancs elutasítja, ezért a forkot nevezze meg, például `my-app:test`. Ha egy pillanatkép adattára már nem szerepel a konfigurációban, akkor egy ember törli terminálon, az azonosítója begépelésével.

## Egy adattár törlése után

| Törölt elem | A felhőben lévő mentései |
|---------|-------------------|
| Alkalmazás, ha egy ember törli, és passkey-vel hagyja jóvá | Úgy maradnak, ahogy vannak, addig, amíg 7 nap el nem telik azután, hogy a gép elengedte a lemezt, vagy a [törlési késleltetés](#delayed-destruction) végéig, ha az későbbi. Ezután minden folyam 3 legújabb pillanatképe 90 napig megmarad, majd lejár |
| Alkalmazás, ha szkript vagy AI törli, vagy e jóváhagyás nélkül | Megmaradnak, és beleszámítanak a csomag kvótájába, amíg egy ember nem törli őket |
| Alkalmazás, az `rdc repo delete my-app --now --purge-backups` paranccsal | A késleltetés leteltekor mind törlődik, a forkjaié is. Ezt csak ember teheti meg. Szkriptben az alkalmazás törlődik, a mentései megmaradnak, a parancs pedig olyan hibával ér véget, amely megnevezi azt a parancsot, amellyel egy ember törölheti őket |
| Fork | Megmaradnak, és beleszámítanak a csomag kvótájába, amíg egy ember nem törli őket, vagy az alkalmazás megőrzési irányelve el nem távolítja őket |

A gép az alkalmazás lemezét legalább 7 napig megőrzi, a `--now` kapcsolóval viszont egyáltalán nem.

Egy törölt fork pillanatképei az alkalmazásának pillanatképeivel együtt tárolódnak. Ezeket embernek kell egyenként törölnie, a fent leírt módon. Az `rdc backup purge my-app` a törlési késleltetés leteltekor egyszerre törli mindet, az alkalmazás összes mentésével együtt.

### Az alkalmazás már törölve van

A `--now` kapcsolóval végzett törlés után az `rdc backup purge my-app` továbbra is működik. Minden más törlés után az alkalmazás neve már nem szerepel a konfigurációban, ezért a mentéseit az azonosítója alapján lehet törölni:

```bash
rdc backup purge --lineage <id>
```

1. Vegye ki az azonosítót tartalmazó parancsot a törlés kimenetéből, vagy futtassa az `rdc backup purge my-app` parancsot, amely megadja. Az azonosítókat az `rdc backup usage` is listázza.
2. Amikor a parancs kéri, gépelje be még egyszer az azonosítót.
3. Ha a késleltetés letelte előtt vissza szeretné vonni, futtassa ugyanezt a parancsot a `--cancel` kapcsolóval.

Ha az alkalmazás forkjai még szerepelnek a konfigurációban, azok mentései is törlődnek, és ezt csak egy ember teheti meg terminálon. Egy alkalmazás a mentései nélkül is visszahozható az `rdc repo undelete` paranccsal, amíg a gépe megtartja a lemezt.

## Késleltetett törlés

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

`D` napos ablak esetén (0–30, alapértelmezés szerint 7) a pillanatkép törlése, az adattár kiürítése (`rdc backup purge`) és a megőrzés szűkítése mind `D` napot vár, és addig visszavonható az `undelete` vagy a `purge --cancel` paranccsal. A törölt pillanatkép várakozás közben is visszaállítható, a tulajdonos és az adminisztrátorok pedig azonnal értesítést kapnak. A megőrzés bővítése azonnal érvénybe lép. A kiürítés (purge) az ablak leteltekor törli az adatokat. Pillanatkép törlése vagy a megőrzést szűkítő módosítás után az adatok a kérés után `D + 7` nappal törlődnek.

Korlátok: az ablakot a fiókkiszolgáló érvényesíti, nem az objektumtár, tehát ez nem WORM tárhely. Nem véd az olyan tulajdonos vagy adminisztrátor ellen, aki kivárja, és egyetlen célhely esetén magának a tárhelynek az elvesztése ellen sem.

## Élő és várakozó tárhely

Az `rdc backup usage` két értéket ad. Az élő az, amit a megőrzött pillanatképek vissza tudnak állítani, és csak ez számít a csomag kvótájába. A várakozó az a tárhely, amelyre már egyetlen megőrzött pillanatkép sem hivatkozik; törlés előtt 7 napos türelmi ideig megmarad, és nem kerül pénzbe.

A várakozó tárhely legfeljebb a csomag kvótájának kétszerese lehet. A korlát felett az a folyam, amely 60 percnél rövidebb ideje mentett, nem tölthet fel újat, amíg a várakozó mennyiség le nem csökken, és a futás nem teljesíti a [védelmi célját](/hu/docs/backup-restore-critical). Az óránként vagy ritkábban futó folyamot a kiszolgáló sosem utasítja el. Az `rdc backup reconcile --check` összeveti a tárolt bájtok nyilvántartását a tárral, és eltérés esetén 1-es kóddal lép ki.

## Kapcsolódó oldalak

- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
- [Takarítás](/hu/docs/pruning)
- [Mentési célhelyek](/hu/docs/backup-destinations)
