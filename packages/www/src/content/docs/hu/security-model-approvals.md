---
title: "Biztonsági modell: jóváhagyások, kulcscsere és helyreállítás"
description: "Miért kérnek egyes parancsok passkey-érintést, hogyan engedélyezhetők legfeljebb 8 órára, mit okoz a kulcscsere, és mi állítható helyre."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: hu
sourceHash: "5d78d032166fbd28"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Biztonsági modell: jóváhagyások, kulcscsere és helyreállítás

Ez az oldal a feloldó és jóváhagyó passkey-ket, a veszélyes parancsok jóváhagyási módjait, a kulcscserét és a helyreállítást ismerteti. A tágabb modell a [Biztonsági modell](/hu/docs/security-model) oldalon található.

## Passkey-szerepek

| Szerep | Passkey | Cél |
|---|---|---|
| Feloldókulcs | PRF-képes passkey: biztonsági kulcs, telefon, iCloud-kulcskarika, Google Jelszókezelő, 1Password | Megnyitja a konfigurációt |
| Jóváhagyó kulcs | Bármilyen passkey, a Bitwarden is | Jóváhagyásokat ír alá; sosem nyitja meg a konfigurációt |

Alapértelmezés szerint egy passkey mindkettőt ellátja, ha képes feloldani. Egy tag vagy a szervezet megkövetelhet külön jóváhagyó kulcsot. Minden tag megtartja a helyreállítási kódot. Ajánlott egy külön jóváhagyó kulcs egy másik eszközön.

## Jóváhagyások

- **Biztonságos mód (alapértelmezett).** Veszélyes parancsonként egy érintés. Minden jóváhagyás pontosan azt a parancsot írja alá, és egyszer érvényes.
- **Veszélyes engedélyezés.** A szervezet engedélyezi (alapértelmezés szerint ki van kapcsolva). Egy tag 15 perctől 8 óráig bekapcsolhatja. Ez idő alatt a veszélyes parancsok érintés nélkül futnak, az alább felsorolt kivételektől eltekintve. Amíg be van kapcsolva, egy sáv jelzi, és a konfiguráció zárolásakor véget ér.
- **Nem terjed ki rá.** A grand adattárak és a teljes adattárak törlése a Veszélyes engedélyezés bekapcsolt állapotában is kérdez, és a Veszélyes engedélyezés nem terjed ki az AI által javasolt parancsokra. Az AI egyes lépések előtt megkérdezi a tagot, más lépések pedig kérdés nélkül is futhatnak.
- **Ütemezett rutinok.** A biztonsági ellenőrzések, biztonsági mentések és állapotellenőrzések csak az adminisztrátor által előre jóváhagyott javítástípusokat alkalmazzák, a jóváhagyott gépeken és adattárakon. Minden más emberre vár.

## Mely parancsok kérnek passkeyt

A webkonzolban ezek a parancsok passkeyt kérnek. Minden más parancs nélküle fut. Az előnézet (`--dry-run`, vagy olyan parancs, amely csak előnézetet ad, amíg meg nem kapja a `--apply` kapcsolót) semmit sem változtat, és nem kell hozzá passkey.

| Terület | Parancsok |
|---|---|
| Adattárak | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Biztonsági mentések | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Gépek | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Fürtök és datastore-ok | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfiguráció és széf | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Egyéb | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Egyes parancsok csak bizonyos esetekben kérik:

- **Eredeti adattáron, nem másolaton:** `repo merge` és `repo pull`.
- **Gépet vásárló kapcsolóval:** `repo push --provision` és `repo migrate --provision`.
- **Adatot eldobó kapcsolóval:** `ops up --discard-snapshots` és `ops up --discard-disks`.
- **Olyan kapcsolóval, amellyel egy gépre vonatkozó parancs többet tehet:** `machine repair --with-backup`, `machine repair --window-override` és `machine restart-services --include-docker`.
- **Jelszóval egy gépre való első bejelentkezéshez:** `machine add --password`.

A lista azt mondja meg, hogyan erősíthető meg egy parancs, és nem azt, hogy minden parancs futtatható a webkonzolban.

### Az rdc a terminálban

Egy szervezet beállíthatja, hogy az `rdc` a terminálban is passkeyt kérjen. A kapcsoló a **Passkey kérése a terminálban** a Szervezeti biztonság oldalon. Az 5.0.0-s verzió óta létrehozott szervezeteknél bekapcsolva indul, a régebbieknél kikapcsolva. Egy tulajdonos vagy adminisztrátor a személyazonossága megerősítése után kapcsolja be, kikapcsolni pedig passkey-vel tudja.

Amíg a kapcsoló be van kapcsolva:

- Az `rdc` ugyanazoknál a parancsoknál kér passkeyt, mint a webkonzol, továbbá akkor is, amikor egy parancs titkot jelenít meg (`--reveal`), vagy egy konfigurációt gépi titokkal kapcsol össze (`vault enable --machine-secret`).
- Az `rdc` kiír egy hivatkozást és egy egyeztető kódot. Nyissa meg a hivatkozást böngészőben vagy telefonon, hasonlítsa össze a kódot, és erősítse meg passkey-vel. Ezután a parancs folytatódik.
- Csak a széfből származó konfiguráció kér passkeyt. Az a konfiguráció, amely csupán egy fájl egy számítógépen, soha nem kér.
- Egy szkript, egy ütemezett feladat és egy gépi titokkal összekapcsolt számítógép nem tudja futtatni ezeket a parancsokat, mert nincs, aki válaszoljon. Az `rdc` azonnal hibával leáll. Számukra az egyetlen mód, hogy a kapcsolót az egész szervezetre kikapcsolják.
- Akinek nincs passkeyje, azonnal hibát kap. A Széf oldalon hozzáad egy passkeyt, és újra futtatja a parancsot. Aki a szervezet egyetlen tulajdonosa, és nincs passkeyje, előbb ugyanezt teszi, a kapcsoló kikapcsolásához is.

A kapcsoló a tévedések ellen véd. Nem állítja meg azt, akinél egy ellopott eszköz van: az 5.0.0-s verzió előtti `rdc` nem kérdez, egy módosított változat pedig kihagyhatja a kérdést. Védje az eszközöket lemeztitkosítással és képernyőzárral, az elveszett eszközt pedig azonnal távolítsa el.

## Kulcscsere

A szervezeti kulcs cseréjének négy hatása van:

1. Minden jelenlegi tag megkapja az új kulcsot, akinek a kódját az adminisztrátor összehasonlította.
2. Minden konfiguráció és az előzményei új kulcsot kapnak.
3. A kiszolgáló saját titka lecserélődik.
4. Az eltávolított tagok semmit sem kapnak.

Két kódot hasonlítanak össze telefonon vagy személyesen: az adminisztrátor beírja minden tag kódját, és minden tag beírja a széfkódot, mielőtt az új kulcsot használná. A kiszolgáló egyik kódot sem mutatja. A szervezet ehelyett minden tagot újra meg is hívhat a kulcscsere után.

## Mi állítható helyre

![Feloldási és helyreállítási útvonalak](/img/security-unlock-recovery.svg)

| Helyzet | Helyreállítás |
|---|---|
| Elveszett feloldókulcs, a külön jóváhagyó kulcs kéznél van | Oldja fel a konfigurációt a helyreállítási készlettel, távolítsa el az elveszett kulcsot a jóváhagyó kulccsal, majd adjon hozzá új feloldókulcsot |
| Elveszett feloldókulcs, nincs jóváhagyó kulcs | Oldja fel a konfigurációt a helyreállítási készlettel, és a **Kulcshelyek** oldalon jelentse a kulcsot elveszettként. 3–7 nap múlva távolítható el, utána adjon hozzá új feloldókulcsot |
| Elveszett készlet | Hozza létre újra egy működő feloldókulccsal; a régi kinyomtatott példány ezután nem működik |
| Minden elveszett | Egy tulajdonos vagy adminisztrátor újra felveszi a tagot |
| Az utolsó kulcsbirtokos mindent elveszít | Nem állítható helyre, ezért kér a rendszer helyreállítási készletet és második kulcsbirtokost |
| Eltávolított tag | A kulcsai és tokenjei azonnal megszűnnek |

A kiszolgáló elutasítja azt a feloldókulcs-törlést, tageltávolítást vagy kilépést, amely után kettőnél kevesebb kulcsbirtokos maradna, és helyreállítási kód sem lenne.

## Kapcsolódó oldalak

- [Biztonsági modell](/hu/docs/security-model)
- [Biztonsági közlemények](/hu/docs/security-advisories#approvals)
- [AI-ügynökök biztonsága](/hu/docs/ai-agents-safety)
