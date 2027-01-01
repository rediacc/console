---
title: "Turvamudel: kinnitused, võtmevahetus ja taaste"
description: "Miks mõni käsk küsib pääsuvõtme puudutust, kuidas selliseid käske kuni 8 tunniks lubada, mida teeb võtmevahetus ja mida saab taastada."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: et
sourceHash: "5d78d032166fbd28"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Turvamudel: kinnitused, võtmevahetus ja taaste

See leht katab pääsuvõtmeid, mis avavad ja kinnitavad, ohtlike käskude kinnitusrežiimid, võtmevahetuse ja taaste. Laiem mudel on lehel [Turvamudel](/et/docs/security-model).

## Pääsuvõtmete rollid

| Roll | Pääsuvõti | Otstarve |
|---|---|---|
| Avamisvõti | Pääsuvõti koos PRF-iga: turvavõti, telefon, iCloud Keychain, Google Password Manager, 1Password | Avab konfiguratsiooni |
| Kinnitusvõti | Mis tahes pääsuvõti, Bitwarden kaasa arvatud | Allkirjastab kinnitusi; ei ava kunagi konfiguratsiooni |

Üks pääsuvõti teeb vaikimisi mõlemat, kui see saab avada. Liige või organisatsioon võib nõuda eraldi kinnitusvõtit. Iga liige hoiab taastekoodi. Soovitatav on eraldi kinnitusvõti teises seadmes.

## Kinnitused

- **Ohutu režiim (vaikimisi).** Üks puudutus ohtliku käsu kohta. Iga kinnitus allkirjastab täpselt selle käsu ja kehtib üks kord.
- **Ohtlik lubamine.** Organisatsioon lülitab selle sisse (vaikimisi väljas). Liige lülitab selle sisse 15 minutiks kuni 8 tunniks. Selle aja jooksul käivituvad ohtlikud käsud ilma puudutuseta, välja arvatud allpool toodud erandid. Sees olles on näha bänner ning see lõpeb, kui konfiguratsioon lukustub.
- **Ei ole hõlmatud.** Grand-hoidlad ja terve hoidla kustutamised küsivad ka siis, kui Ohtlik lubamine on sisse lülitatud, ning Ohtlik lubamine ei hõlma käske, mida AI pakub. Tehisintellekt küsib sinult enne mõnda sammu, teised sammud võivad käivituda ilma küsimata.
- **Ajastatud rutiinid.** Turvakontrollid, varukoopiad ja tervisekontrollid rakendavad ainult parandusliike, mille administraator on eelnevalt heaks kiitnud, heakskiidetud masinatel ja hoidlatel. Kõik muu ootab inimest.

## Millised käsud küsivad pääsuvõtit

Veebikonsoolis küsivad need käsud pääsuvõtit. Iga muu käsk käivitub ilma selleta. Eelvaade (`--dry-run` või käsk, mis näitab ainult eelvaadet, kuni antakse `--apply`) ei muuda midagi ega vaja pääsuvõtit.

| Valdkond | Käsud |
|---|---|
| Hoidlad | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Varukoopiad | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Masinad | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Klastrid ja andmehoidlad | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfiguratsioon ja seif | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Muu | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Mõned käsud küsivad seda ainult teatud juhtudel:

- **Algse hoidla, mitte koopia puhul:** `repo merge` ja `repo pull`.
- **Valikuga, mis ostab masina:** `repo push --provision` ja `repo migrate --provision`.
- **Valikuga, mis kustutab andmed:** `ops up --discard-snapshots` ja `ops up --discard-disks`.
- **Valikuga, mis lubab masina käsul teha rohkem:** `machine repair --with-backup`, `machine repair --window-override` ja `machine restart-services --include-docker`.
- **Parooliga masinasse esmakordseks sisselogimiseks:** `machine add --password`.

Loend näitab, kuidas käsku kinnitatakse, mitte seda, et iga käsku saab veebikonsoolis käivitada.

### rdc terminalis

Organisatsioon saab määrata, et `rdc` küsiks pääsuvõtit ka terminalis. Lüliti **Küsi terminalis pääsuvõtit** on lehel Organisatsiooni turve. Alates versioonist 5.0.0 loodud organisatsioonidel on see alguses sisse lülitatud ja vanematel alguses välja lülitatud. Omanik või administraator lülitab selle sisse pärast oma isiku kinnitamist ja välja pääsuvõtmega.

Kui lüliti on sisse lülitatud:

- `rdc` küsib pääsuvõtit samade käskude puhul nagu veebikonsool ning ka siis, kui käsk näitab saladust (`--reveal`) või seob konfiguratsiooni masinasaladusega (`vault enable --machine-secret`).
- `rdc` kuvab lingi ja vastavuskoodi. Ava link brauseris või telefonis, võrdle koodi ja kinnita pääsuvõtmega. Seejärel käsk jätkub.
- Pääsuvõtit küsib ainult seifist pärit konfiguratsioon. Konfiguratsioon, mis on lihtsalt fail arvutis, ei küsi seda kunagi.
- Skript, ajakava ja masinasaladusega seotud arvuti ei saa neid käske käivitada, sest keegi pole vastamas. `rdc` peatub kohe veaga. Nende jaoks on ainus võimalus lülitada lüliti kogu organisatsioonis välja.
- Inimene, kellel pole pääsuvõtit, saab kohe vea. Ta lisab pääsuvõtme lehel Seif ja käivitab käsu uuesti. Kes on organisatsiooni ainus omanik ja kellel pole pääsuvõtit, teeb esmalt sedasama, ka selleks, et lüliti välja lülitada.

Lüliti kaitseb eksimuste eest. See ei peata kedagi, kelle käes on varastatud seade: versioonist 5.0.0 vanem `rdc` ei küsi pääsuvõtit ja muudetud versioon võib küsimuse ära jätta. Kaitse seadmeid kettakrüptimise ja ekraanilukuga ning eemalda kaotatud seade kohe.

## Võtmevahetus

Organisatsiooni võtme muutmisel on neli mõju:

1. Uue võtme saab iga praegune liige, kelle koodi administraator võrdles.
2. Iga konfiguratsioon ja selle ajalugu krüptitakse uue võtmega.
3. Serveri enda saladus asendatakse.
4. Eemaldatud liikmed ei saa midagi.

Kahte koodi võrreldakse telefonis või silmast silma: administraator sisestab iga liikme koodi ja iga liige sisestab seifi koodi enne uue võtme kasutamist. Server ei näita kumbagi koodi. Selle asemel võib organisatsioon pärast võtmevahetust kõik liikmed uuesti kutsuda.

## Mis on taastatav

![Avamise ja taaste teed](/img/security-unlock-recovery.svg)

| Olukord | Taaste |
|---|---|
| Avamisvõti kadunud, eraldi kinnitusvõti käepärast | Ava taastekomplektiga, eemalda kadunud võti kinnitusvõtmega ja lisa seejärel uus avamisvõti |
| Avamisvõti kadunud, kinnitusvõtit pole | Ava taastekomplektiga ja teata võti lehel **Võtmepesad** kadunuks. Selle saab eemaldada 3 kuni 7 päeva pärast, seejärel lisa uus avamisvõti |
| Kaotatud komplekt | Loo see uuesti töötavast avamisvõtmest; vana väljaprint lakkab töötamast |
| Kõik kaotatud | Omanik või administraator lisab liikme uuesti |
| Viimane võtmehoidja kaotab kõik | Taastamatu, mistõttu küsitakse taastekomplekti ja teist võtmehoidjat |
| Liige eemaldatud | Tema võtmed ja tokenid kaovad kohe |

Server keeldub avamisvõtme kustutamisest, liikme eemaldamisest või liikme lahkumisest, mis jätaks alles vähem kui kaks võtmehoidjat ja taastekoodi pole.

## Seotud

- [Turvamudel](/et/docs/security-model)
- [Turvanõuanded](/et/docs/security-advisories#approvals)
- [AI agendi ohutus](/et/docs/ai-agents-safety)
