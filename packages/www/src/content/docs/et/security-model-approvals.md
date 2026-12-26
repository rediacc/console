---
title: "Turvamudel: kinnitused, võtmevahetus ja taaste"
description: "Pääsuvõtmete rollid, kuidas ohtlikke käske kinnitatakse, mis juhtub organisatsiooni võtme muutumisel ja mis on taastatav."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: et
sourceHash: "ed66a23f2d519ccb"
sourceCommit: "5bbb7a8901ea687511414fefd623064bf57d00b6"
---

# Turvamudel: kinnitused, võtmevahetus ja taaste

See leht katab pääsuvõtmeid, mis avavad ja kinnitavad, ohtlike käskude kinnitusrežiimid, võtmevahetuse ja taaste. Laiem mudel on lehel [Turvamudel](/et/docs/security-model).

## Pääsuvõtmete rollid

| Roll | Pääsuvõti | Otstarve |
|---|---|---|
| Avamisvõti | Pääsuvõti koos PRF-iga: turvavõti, telefon, iCloud Keychain, Google Password Manager, 1Password | Avab konfiguratsiooni |
| Kinnitusvõti | Mis tahes pääsuvõti, Bitwarden kaasa arvatud | Allkirjastab kinnitusi; ei ava kunagi konfiguratsiooni |

Üks pääsuvõti teeb vaikimisi mõlemat, kui see saab avada. Liige või organisatsioon võib nõuda eraldi kinnitusvõtit. Iga liige hoiab taastekoodi ja teist avamisvõtit.

## Kinnitused

- **Ohutu režiim (vaikimisi).** Üks puudutus ohtliku käsu kohta. Iga kinnitus allkirjastab täpselt selle käsu ja kehtib üks kord.
- **Ohtlik lubamine.** Organisatsioon lülitab selle sisse (vaikimisi väljas). Liige lülitab selle sisse 15 minutiks kuni 8 tunniks, sees olles on näha bänner ning see lõpeb, kui konfiguratsioon lukustub.
- **Ei ole hõlmatud.** Grand-hoidlad ja terve hoidla kustutamised küsivad ka siis, kui Ohtlik lubamine on sisse lülitatud, ning Ohtlik lubamine ei hõlma käske, mida AI pakub. Tehisintellekt küsib sinult enne mõnda sammu, teised sammud võivad käivituda ilma küsimata.
- **Ajastatud rutiinid.** Turvakontrollid, varukoopiad ja tervisekontrollid rakendavad ainult parandusliike, mille administraator on eelnevalt heaks kiitnud, heakskiidetud masinatel ja hoidlatel. Kõik muu ootab inimest.

## Millised käsud küsivad pääsuvõtit

Veebikonsoolis küsivad need käsud pääsuvõtit. Iga muu käsk käivitub ilma selleta. Eelvaade (`--dry-run` või käsk, mis näitab ainult eelvaadet, kuni antakse `--apply`) ei muuda midagi ega vaja pääsuvõtit.

| Valdkond | Käsud |
|---|---|
| Hoidlad | `repo delete`, `repo down`, `repo gc`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete` |
| Varukoopiad | `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup strategy remove`, `backup toc-key sync` |
| Masinad | `machine access push`, `machine access remove`, `machine deprovision`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `plan machines remove`, `plan retire` |
| Klastrid ja andmehoidlad | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfiguratsioon ja seif | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Muu | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Mõned käsud küsivad seda ainult teatud juhtudel:

- **Algse hoidla, mitte koopia puhul:** `repo merge` ja `repo pull`.
- **Valikuga, mis ostab masina:** `repo push --provision` ja `repo migrate --provision`.
- **Valikuga, mis kustutab andmed:** `ops up --discard-snapshots` ja `ops up --discard-disks`.
- **Parooliga masinasse esmakordseks sisselogimiseks:** `machine add --password`.

Loend näitab, kuidas käsku kinnitatakse, mitte seda, et iga käsku saab veebikonsoolis käivitada.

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
| Kaotatud seade | Ava teise avamisvõtmega ja lisa seejärel asendus |
| Kaotatud avamisvõtmed | Ava taastekomplektiga ja registreeri seejärel uus avamisvõti |
| Kaotatud komplekt | Loo see uuesti töötavast avamisvõtmest; vana väljaprint lakkab töötamast |
| Kõik kaotatud | Omanik või administraator lisab liikme uuesti |
| Viimane võtmehoidja kaotab kõik | Taastamatu, mistõttu küsitakse teist avamisvõtit ja teist võtmehoidjat |
| Liige eemaldatud | Tema võtmed ja tokenid kaovad kohe |

Server keeldub avamisvõtme kustutamisest, liikme eemaldamisest või liikme lahkumisest, mis jätaks alles vähem kui kaks võtmehoidjat ja taastekoodi pole.

## Seotud

- [Turvamudel](/et/docs/security-model)
- [Turvanõuanded](/et/docs/security-advisories#approvals)
- [AI agendi ohutus](/et/docs/ai-agents-safety)
