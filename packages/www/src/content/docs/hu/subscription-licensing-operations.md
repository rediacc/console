---
title: "Mi kell az egyes műveletekhez"
description: "Mely adattárműveletekhez kell érvényes licenc, mi működik tovább az előfizetés vége után, és hogyan háríthatók el a licenchibák."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: hu
sourceHash: "2aae94fb62c6febe"
---

# Mi kell az egyes műveletekhez

Az adattárlicenc egy adattárat egy géphez és egy előfizetéshez köt. A műveleteket a rendszer négy szint egyikén ellenőrzi, és a szint dönti el, mit állít le egy lejárt licenc vagy megszűnt előfizetés.

| Szint | Műveletek | Lejárat ellenőrzése |
|---|---|---|
| Kiépítés | `repo create`, `repo fork`, `repo commit` | Igen, és a rendszer előbb licencet ad ki |
| Teljes | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, ütemezett biztonsági mentések | Igen |
| Üzemeltetés | `repo up`, `repo up --all`, `repo exec`, automatikus indítás újraindításkor | Nem |
| Nincs | `repo down`, `repo delete`, listázó és csak olvasó parancsok | Nem kell licenc |

Az aláírást, a géphez kötést és az adattárhoz kötést a rendszer minden szinten megköveteli. Az üzemeltetési szinten csak az időkorlátok enyhébbek, így egy lejárt licenc soha nem akadályozhatja meg, hogy egy adattár fusson vagy leálljon.

A csomag korlátját túllépő gép nem vállal új műveleteket; ami fut, az tovább fut. Lásd: [Gépek és fürtök](/hu/docs/subscription-licensing-slots).

## Az előfizetés vége után

A futó adattárak tovább működnek. Minden másra két szabály érvényes:

- **A fiókkiszolgálót igénylő műveletek** azonnal leállnak, mert a kiszolgáló nem hajlandó aláírni: `create`, `fork`, valamint bármilyen frissítés vagy megújítás.
- **A csak érvényes telepített licencet igénylő műveletek** annak végleges lejáratáig folytathatók: `resize`, `expand` és a mentések átvitele. Az adattár licence 60 nappal az előfizetés vége után jár le véglegesen. A fork licence legfeljebb 7 napig érvényes, ezért a sok forkot használó gépek az [önmegújításra](/hu/docs/subscription-licensing-renewal) támaszkodnak.

A megszűnt előfizetés tehát a gépállomány bővülését azonnal, a meglévő adattárak növekedését pedig 60 nap után állítja le.

## Offline gépek

Az ellenőrzés a gépen történik, ezért a parancsok futtatásához nem kell kapcsolat a fiókkiszolgálóval. Az aláírás ellenőrzése nem kapcsolható ki. A lejárt licencet a `resize` vagy az `expand` előtt le kell cserélni, akár a munkaállomásról, akár a gép saját megújításával.

## Virtuális gép áthelyezése

A gépazonosító a hardverazonosítókból származik, és megváltozik, amikor a szolgáltató áthelyez egy virtuális gépet. A licencet a rendszer a kiadás napjától számított 40 napig elfogadja, akkor is, ha a gépazonosító már nem egyezik. Az ezen az időn belüli frissítés az új azonosítóhoz köti. Ha a csomagot díjmentesen kapta egy olyan szervezet, amely még soha nem fizetett, ez a türelmi idő 72 óra. Ezen az időn belül az adattárak kézi lépés nélkül tovább futnak, és a frissítés után az áthelyezett gép a [gépek száma](/hu/docs/subscription-licensing-slots) szempontjából ugyanannak a gépnek számít. Ellenőrzés: `rdc machine status <machine> --system --licenses`.

## Helyreállás a hibák után

| Eredmény | Viselkedés |
|---|---|
| `missing` | Az `rdc` szükség esetén engedélyezést végez, frissíti a licenceket, és egyszer újrapróbálja. Frissen forkolt datastore-on az első használatkor ez normális |
| `expired` | Az `rdc` frissíti a licenceket, és egyszer újrapróbálja |
| `machine_mismatch` | Sikertelen; adja ki újra a jelenlegi gépről |
| `repository_mismatch` | Sikertelen; frissítse külön a licenceket az `rdc plan refresh` paranccsal |
| `identity_mismatch` | Sikertelen; az adattár nem egyezik a telepített licenccel, például másik datastore-ról másolt fájl esetén |
| `invalid_signature`, `sequence_regression` | Sikertelen, sértetlenségi problémaként |
| `cert_expired` | A Kiépítés és a Teljes szint minden művelete sikertelen, a `repo up` és az automatikus indítás tovább működik. Újítsa meg a delegációs tanúsítványt |
| `cert_invalid` | Sikertelen; a korláttúllépés megszüntetése után adja ki újra a tanúsítványt |

A sikertelen esetek nem használnak el fiókoldali frissítési vagy kiadási hívást.

## Kapcsolódó oldalak

- [Előfizetés és licencelés](/hu/docs/subscription-licensing)
- [Licenclánc és delegáció](/hu/docs/license-chain)
- [Adattárak](/hu/docs/repositories)
