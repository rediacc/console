---
title: "Az adattárak erőforráskorlátai"
description: "Korlátozza egy adattár memóriáját, CPU-ját, lemez-I/O-ját és folyamatainak számát, és adjon neki RAM-kötetet."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: hu
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Az adattárak erőforráskorlátai

Az adattárnak alapértelmezetten nincs memória-, CPU- vagy I/O-korlátja, ezért egy leterhelt adattár elveheti az erőforrásokat a gazdagéptől és a rajta lévő összes többi adattártól. A korlát az adattár egészére vonatkozik: a konténereire, a Rediaccfile `up()` és `down()` függvényeire és a RAM-kötetére.

## Korlátok beállítása

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Kapcsoló | Jelentése |
|---|---|
| `--memory-max` | Memóriakorlát (`10G`). A korlát elérésekor a rendszer memóriahiány (OOM) miatt leállítja az adattár egyik konténerét, az adattáron kívül viszont semmit |
| `--memory-high` | A korlát alatti fékezési pont, amely felett a rendszer erőteljesebben szabadít fel memóriát |
| `--cpu-max` | CPU-korlát magokban (`4`, `2.5`) vagy százalékban (`250%`) |
| `--io-max` | Lemezkorlát: az `rbps=`, `wbps=` (bájt másodpercenként), `riops=`, `wiops=` (művelet másodpercenként) tetszőleges részhalmaza |
| `--pids-max` | Folyamatkorlát |
| `--ram-volume` | A RAM-kötet mérete (lásd alább) |
| `--clear-limits` | Eltávolít minden korlátot és a RAM-kötetet |
| `--force` | Engedélyezi az adattár jelenlegi használatánál alacsonyabb memóriakorlátot |

- A `max` érték egyetlen korlátot távolít el, például `--memory-max max` vagy `--io-max wbps=max`.
- A módosítás újraindítás nélkül érvényesül a futó adattáron.
- A korlát elérésekor csak a legnagyobb folyamatot tartalmazó konténer áll le. A többi konténer és az összes többi adattár tovább fut.
- Az `rdc machine status` mutatja a memóriahasználatot a korláthoz képest, az OOM-leállításokat és a RAM-kötetet, és megnevezi a memóriakorlát nélküli adattárakat.

## Ki módosíthatja a korlátokat

Az adattár konténerei, Rediaccfile-ja és terminálmunkamenetei nem olvashatják és nem módosíthatják a saját korlátait. Annak az AI-ügynöknek, amely egy grand (éles) adattár korlátait módosítja, `REDIACC_ALLOW_GRAND_REPO` szükséges, ugyanúgy, mint útvonal-engedélynél. A forkhoz semmi nem kell.

A fork örökli a szülője korlátait és RAM-kötetét, így egy korlátozott adattár forkja soha nem fut korlát nélkül.

## RAM-kötet

A `--ram-volume 8G` RAM-lemezt ad az adattárnak a csatolási pontján belüli `.ram` alatt. A konténerek a benne lévő útvonalakat bármely adattárútvonalhoz hasonlóan köthetik be, például `./.ram/data:/var/lib/data`.

A lapjai beleszámítanak a memóriakorlátba, ezért a korlátnak legalább 1 GB-tal a kötet mérete felett kell maradnia. A `--memory-max 10G --ram-volume 8G` beállítást a rendszer elfogadja, a `--memory-max 8G --ram-volume 8G` beállítást elutasítja.

| Esemény | Mi vész el |
|---|---|
| `repo down --unmount`, tervezett újraindítás | Amit a `down()` nem ment el |
| Összeomlás, áramszünet, nem tervezett újraindítás | Minden a legutóbbi `down()` óta |
| Biztonsági mentés vagy fork | A kötet nem része a lemezképnek. A fork `up()` függvénye a szülő legutóbbi mentéséből állít vissza |

Amíg a kötet csatolva van, az `up()` és a `down()` megkapja a `REDIACC_RAM_DIR` változót. A minta: az `up()` függvényben csak akkor állítsa vissza az elmentett adatokat a `$REDIACC_RAM_DIR` alá, ha a `$REDIACC_RAM_DIR/.restored` hiányzik, majd hozza létre ezt a jelölőt. A `down()` függvényben állítsa le a szolgáltatásokat, majd másolja ki az adatokat az adattár egy mentési könyvtárába.

## A fork kimenő forgalma

Az `--egress <policy>` adja meg, mit érhet el a fork a hálózaton: `none`, `registry`, `open` vagy vesszővel elválasztott gazdagéplista. A fork lemezképeit a saját Docker-démonja tölti le ismert konténer-nyilvántartókból, a `none` kivételével minden irányelv mellett. Az `--egress-shells bound|exempt` határozza meg, hogy a terminál- és VS Code-shellek követik-e ezt az irányelvet.

Az a fork, amelynek senki nem adott irányelvet, a `registry` irányelvet kapja: maga a fork semmit sem ér el kifelé, és csak a Docker-démonja tölt le lemezképeket. Ha azt szeretné, hogy egy fork kifelé kapcsolódhasson, nevezze meg a szükséges címeket: `rdc repo policy set orders:test --egress api.example.com`. Ha a forkban egy program maga fordul egy registryhez, annak a registrynek a gazdagépét is fel kell venni oda. A fork továbbra is fel tud oldani neveket a gépe névszerverein keresztül, és tokennel kiolvashatja a gép metrikáit. Az `--egress none` a névfeloldást is megszünteti.

A fork az alkalmazás valódi adatait és jelszavait tartalmazza, ezért számít, ki nyithatja meg a hálózatát:

| Mi | Ember a terminálnál | AI-ügynök, szkript |
|---|---|---|
| Egyes nevek és egyes címek a konténereknek | Igen | Igen, legfeljebb 16, kivéve, ha egy ember `none` értéket állított be |
| A teljes internet (`open`) vagy egy tartomány, például `10.0.0.0/8` | Igen | Nem |
| Internet a saját terminálja számára (`--egress-shells exempt`) | Igen | Igen |
| A levélküldők, ütemezett feladatok és workerek futtatásának engedélyezése (`--workers run`) | Igen | Nem |
| A hálózat lezárása, a workerek visszatartása | Igen | Igen |

Egy ügynök egy valódi levelezőszolgáltatás címét is megnevezheti. Az `rdc repo policy get orders:test` és az `rdc machine status <machine>` mutatja, ki melyik címet nevezte meg, és mikor.

A névnek egyetlen gazdagép nevének kell lennie: a `com`, a `github.io` vagy a `127.1` ügynök esetén elutasításra kerül. Egy ügynök által megadott név legfeljebb 32 nyilvános címet nyit meg, és a rendszer néhány percenként újra feloldja. Az irányelv cím szerint működik. Egy közös előtét, például CDN mögött lévő név az ott lévő többi oldalt is megnyitja.

A fork a saját gépe többi részét sem éri el: sem másik adattárat, sem a routert, sem a gazdagép levelezőkiszolgálóját. Ha egy alkalmazás a saját nyilvános nevét hívja, például egy bejelentkező oldalt az `auth-test.example.com` címen, akkor ennek a névnek szerepelnie kell az irányelvben. Ha a név erre a gépre vezet, és egy ügynök adta meg, csak a 80-as és a 443-as port nyílik meg. A saját router (NAT) mögött lévő gép nem ismeri a nyilvános címét, ezért ott annak a címnek minden portja megnyílik. A fork ekkor bármit használhat, amit ezen a gépen bármelyik alkalmazás a weben a nyilvánosságnak kínál, a valódi alkalmazást is beleértve.

Az irányelv a konténerekre terjed ki. A fork termináljának saját beállítása van: az `--egress-shells bound`, amely az alapértelmezés, ugyanazon irányelv alatt tartja. Hagyja így, ha AI-ügynök dolgozik a forkban.

A forkban futó konténer a `--network host` vagy a `none` beállítást használja. Amíg a fork hálózata korlátozott, a többi Docker-hálózatot a rendszer elutasítja.

## A fork workerei

A fork visszatartja azokat a szolgáltatásokat, amelyek levelet küldenek, ütemezett feladatokat futtatnak vagy várólistát dolgoznak fel. A `renet compose up` kihagyja őket, a Docker pedig minden más indításukat elutasítja. Ha egy `up()` függvénynek szüksége van valamelyikre, például a `renet compose exec worker` paranccsal, akkor hibával leáll, és megnevezi a szolgáltatást. Egy worker lemezképében saját parancs továbbra is futtatható, például egy adatbázis-migráció: `renet compose run worker bin/migrate`. A rendszer kétféleképpen ismer fel egy szolgáltatást:

- Rendelkezik a `rediacc.park` címkével.
- A neve teljes szóként tartalmazza ezek egyikét: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. A többes szám vagy a szó mögött álló szám is számít, mint a `mail-worker-2` vagy a `webhooks` esetében. Ugyanígy számít a `mail`, ha másik szó követi, mint a `mail-sender` esetében. A szó egy része nem számít: a `micronaut` tovább fut.

A fel nem ismert szolgáltatást a rendszer nem tartja vissza, még akkor sem, ha magától küld levelet. A megjelöléséhez adja meg neki a `rediacc.park` címkét. Fordítva is igaz: az a szolgáltatás, amelynek csak a neve workeré, például egy `queue` nevű üzenetközvetítő, az induláshoz a `rediacc.park: none` címkét igényli.

Az `rdc repo policy set orders:test --workers run` a következő indítástól kezdve engedi őket futni abban az egy forkban, a `--workers held` pedig ismét visszatartja őket. A fork hálózata az irányelvének megfelelő marad, ezért a `registry` alatt futó levélküldő továbbra sem ér el egyetlen levelezőkiszolgálót sem. A `run` értéket csak ember rendelheti el a terminálnál. A parancs elutasítja az AI-ügynököt, a szkriptet és a `--yes` kapcsolót.

Kubernetes-fürtön a következő indítás újra elindítja azokat a CronJobokat és workereket, amelyeket a Rediacc állított le. A más által felfüggesztett CronJob felfüggesztve marad, és a parancs megnevezi. A fork hálózati irányelve nem terjed ki a fürtre: az `--egress` nincs hatással a podjaira.

| Mi történik a forkkal | A hálózati irányelve és a workerei |
|---|---|
| Újra forkolják, vagy másik gépre küldik | Az új másolat `registry` és `held` értékkel indul |
| Az `rdc repo migrate` paranccsal átköltöztetik | Mindkettő vele megy. Ha a költöztetést nem ember rendeli el, a workerek visszatartva maradnak, és a nyitott hálózat nem megy vele. Ha egy ember a két gép mindegyikén beállította valamelyiket, a szűkebb beállítás érvényes |
| Előléptetik (promote) | Az alkalmazás eredeti (original) lesz, és futtatja a workereit. A régi adataiból `registry` és `held` értékű fork lesz |

## Régebbi verzióval készült forkok

A régebbi verzióval készült forknak még nincs irányelve, és lehet, hogy valaki naponta dolgozik vele. Amikor egy gépet frissítenek, a rendszer minden forkot egyszer megvizsgál:

| A fork abban a pillanatban | Mi történik |
|---|---|
| Fut | Úgy marad, ahogy van: nyitva, a workereivel együtt |
| Összeomlás vagy újraindítás állította le, és automatikus indítása van | Ugyanaz |
| Le van állítva | A következő indításakor `registry` és `held` értéket kap, és ez az indítás közli, hogy korábban nyitott volt |
| Le van állítva, és a saját licence vagy a gépen lévő bejegyzése szerint alkalmazás | Semmi, kivéve, ha a lemezképe azt mutatja, hogy az alkalmazásról másolták. Az `rdc` megnevezi, és a terminálról végzett következő indításakor rákérdez |

Az újrainduló gép semmit nem vizsgál meg. A magától elinduló fork úgy fut, ahogyan addig, amíg az `rdc` újra nem dolgozik azzal a géppel.

Amíg egy ember nem dönt egy ilyen forkról, az `rdc machine status` és az `rdc repo list` megnevezi. Döntsön róla egyszer:

- Az `rdc repo policy set orders:test --egress open --workers run` nyitva tartja.
- Az `rdc repo policy set orders:test --egress registry --workers held` lepecsételi.

## Fork vagy visszaállított alkalmazás

Az `rdc repo fork` paranccsal készített adattárról tudható, hogy fork. A biztonsági mentés ugyanúgy néz ki, akár másolat lesz belőle, akár maga az alkalmazás. A másolat korlátozottan indul, mint a fork, és egy fork biztonsági mentéséből mindig másolat lesz. Alkalmazás biztonsági mentése esetén az `rdc backup restore` először megnézi, hogy az alkalmazás még megvan-e a gépén:

| Az alkalmazás | Terminálnál | Szkriptben |
|---|---|---|
| Még a gépén van | Rákérdez. Az Enter másolatot jelent | Másolat, hogy semmi ne küldje el kétszer a leveleit |
| Már nincs rajta | Rákérdez. Az Enter magát az alkalmazást jelenti | Maga az alkalmazás |
| Nem válaszoló gépen van | Rákérdez. Az Enter magát az alkalmazást jelenti | Maga az alkalmazás, figyelmeztetéssel |

A `--lineage fork` vagy a `--lineage original` ezt előre megadja. Ha a gép nem válaszol, a webkonzol bekéri ezt a választást, az AI-ügynököt pedig elutasítja. Az AI-ügynök csak `fork` értéket adhat meg. Maga az alkalmazás nyitott hálózattal és minden workerével indul.

Az az adattár, amelyet korábban egy meglévő alkalmazás címkéjébe, például `orders:old`, állítottak vissza vagy töltöttek fel, bármelyik lehet. Amíg valaki meg nem mondja, mi az, megtartja a hálózatát és a workereit, és minden indítás figyelmeztetést ír ki. Mondja meg egyszer:

- Valódi alkalmazásnál: `rdc repo policy set orders:old --lineage original`.
- Másolatnál: `rdc repo policy set orders:old --lineage fork`.

Ezt csak ember mondhatja meg a terminálnál. A parancs elutasítja az AI-ügynököt, a szkriptet és a `--yes` kapcsolót, és ilyenkor semmit nem változtat. Ha másolatnak nevezi, azzal azt is lehetővé teszi, hogy az AI-ügynökök bármely más forkhoz hasonlóan módosítsák vagy töröljék, ezért a parancs rákérdez, mielőtt ezt megtenné.

Ezt megelőzően egy ember az `--egress` kapcsolóval a hálózatát is korlátozhatja. A forkhoz beállított értékek akkor is érvényben maradnak, ha a gép elveszíti a róluk szóló bejegyzést: az a fork, amely visszatartotta a workereit, továbbra is visszatartja őket.

Az `rdc machine status <machine>` minden forknál mutatja az irányelvet, azt, hogy futnak-e a workerei, valamint azt, hogy ezt ki és mikor mondta meg. Megnevez minden olyan adattárat, amely még válaszra vár. Ezek a szabályok arra érvényesek, amit az `rdc` segítségével rendelnek el. Aki a gépen root, azt nem kötik, ezért root-hozzáférést csak olyanok kapjanak, akik erről dönthetnek.

## Kapcsolódó oldalak

- [Adattárak](/hu/docs/repositories)
- [Tárhely és méretezés](/hu/docs/repositories-storage)
- [Szolgáltatások](/hu/docs/services)
