---
title: Spletna konzola
description: Celoten CLI rdc zaženite iz brskalnika z obrazci, izbirniki virov, odobritvami in zgodovino zagonov
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: sl
sourceHash: "e6ce3d4fb23bbd02"
---

# Spletna konzola

Spletna konzola je brskalniški vmesnik za CLI `rdc` na `/account/console`. Ustvari se iz pogodbe CLI, zato ima vsak ukaz obrazec s preverjanjem vnosa in izbirniki virov, novi ukazi pa se pojavijo samodejno. Vsak ukaz, ki lahko [teče prek proxyja](/sl/docs/proxy-and-executor#what-can-run-through-a-proxy), ima tudi gumb Zaženi.

Konzola je plačljiva funkcija, v brezplačnem paketu je skrita, dostop pa je vezan na vloge, zato skrbnik organizacije določa, kdo jo vidi.

## Odklenite konfiguracijo

Konzola bere stroje, repozitorije in druge vire iz šifrirane [shrambe konfiguracij](/sl/docs/config-storage) in jih dešifrira v brskalniku.

- **Zaklenjena**: po katalogu ukazov in vseh obrazcih lahko brskate.
- **Odklenjena**: ukazi se izvajajo, izbirniki pa se polnijo iz konfiguracije. Odklenite s ključem za odklepanje ali z obnovitveno kodo.

Eno odklepanje velja za vse odprte zavihke, po ponovnem nalaganju strani pa ostane odklenjeno. Skrivnosti so zakrite, razkrije pa se po ena vrednost naenkrat za 2 minuti. Konfiguracija se zaklene na zahtevo, ob odjavi ali po času nedejavnosti, ki ga izbere član (od 5 minut do 4 ur, privzeto 30 minut) in ga omejuje organizacija. Če ima ekipa več konfiguracij, konzola odpre privzeto konfiguracijo ekipe. Glejte [Konfiguracije po ekipah](/sl/docs/config-storage#configs-per-team).

## Zaženite ukaz

1. Poiščite ukaz v katalogu ali z ukazno paleto (Cmd-K ali Ctrl-K).
2. Izpolnite obrazec. Izbirniki naštejejo stroje, repozitorije, shrambe podatkov, shrambe, gruče, ponudnike v oblaku in strategije varnostnega kopiranja, sprejme pa se tudi ročno vnesena vrednost.
3. Kliknite **Zaženi**. Če ukaz najprej vpraša, se vprašanje prikaže na strani pod obrazcem ([Odobritve](#approvals)). Ukaz in ključi delov konfiguracije, ki jih storitev zanj odpre, gredo šifrirani do ukazne storitve, izpis pa teče nazaj. Glejte, [kaj gostovana ukazna storitev odpre in za koliko časa](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Enakovredno ukazno vrstico CLI, prikazano na obrazcu, kopirajte v terminal ali skript.

Zagon je prikazan kot kartica, s koraki in rezultatom pod **Zagon** ter z izpisanim besedilom pod **Izpis**. Dolg ukaz teče naprej v ozadju in stran lahko zapustite. Če se medtem konfiguracija zaklene, kartica zahteva odklep in nato nadaljuje.

Izbirniki so med seboj povezani: če izberete stroj, se izbirnik repozitorijev zoži nanj, graditelj referenc pa sestavi `name:tag@machine`. Nekateri izbirniki sproti zaženejo ukaz, na primer za vsebnike na stroju.

Tudi mnogi ukazi, ki spreminjajo konfiguracijo, na primer `config set` ali `machine add`, tečejo na ukazni storitvi. Storitev vrne spremembo, brskalnik pa jo preveri in shrani. Ukazi, ki tam ne morejo teči, na primer `config edit`, gredo v urejevalnik konfiguracije v konzoli, kjer se sprememba šifrira in pošlje. Kateri ukazi tečejo oddaljeno, opisuje stran [Proxy in izvajalnik](/sl/docs/proxy-and-executor).

## Vpis ukaza

Besedilno polje pomočnika sprejema tudi ukaze, na njegovi lastni strani in na plošči ob vsaki drugi strani. Vrstica, ki se začne z `rdc`, se zažene neposredno in noben model ni vprašan. Vnos `/` odpre meni z ukazi in recepti. Glejte [Ukazi v besedilnem polju](/sl/docs/ai-console#commands-in-the-text-box).

## Recepti

Recept vodi skozi opravilo z enim vprašanjem naenkrat, na primer prvi strežnik, kopija aplikacije ali varnostna kopija s preizkusom. Recepti so nad seznamom vseh ukazov, pod **Začnite**, v praznem klepetu in v meniju za `/`.

1. Izberite recept. Kartica pove, kaj naredi, katere ukaze tukaj zažene in kaj ostane za njim.
2. Na vsako vprašanje odgovorite **Da** ali **Ne zdaj**. Vpraša se le po tem, česar v tem sistemu manjka, vsak ukaz pa zahteva odobritve, ki jih vedno potrebuje.
3. Na koncu recept ponudi, da izbriše, kar je ustvaril, ali to ohrani.

Recept teče naprej, ko odprete drugo stran. **Ne zdaj** ga konča in našteje, kaj je bilo do takrat ustvarjeno.

## Odobritve

Nevaren ukaz spremeni ali izbriše podatke na stroju ali v repozitoriju in zahteva odobritev.

- **Varni način (privzeto).** Konzola prikaže celoten ukaz in zahteva en dotik ključa za odobritve, ki velja za ta ukaz enkrat. Ukaz, ki nekaj uniči, zahteva tudi ročno vpisano ime cilja.
- **Nevarno dovoli.** Ko ga organizacija omogoči, ga član vklopi za čas od 15 minut do 8 ur. Pasica prikazuje čas konca, način pa se konča prej, ko se konfiguracija zaklene.
- **Ni zajeto.** Glavni repozitoriji in brisanja celotnih repozitorijev zahtevajo odobritev tudi takrat, ko je vklopljen način Nevarno dovoli, ta način pa ne zajema ukazov, ki jih predlaga UI. UI pred nekaterimi koraki vpraša člana, drugi koraki pa se lahko izvedejo brez vprašanja.

Privzeto ključ za dostop, s katerim odklepate, tudi odobrava. Glejte [Ključi za odklepanje in ključi za odobritve](/sl/docs/config-storage#unlock-keys-and-approval-keys).

## Dodajte stroj

Ukazna storitev se povezuje samo s stroji z zabeleženo identiteto gostitelja. Pri novem stroju konzola prikaže prstni odtis, skrbnik pa ga enkrat potrdi. Spremenjen ključ gostitelja se zavrača, dokler skrbnik ne potrdi novega.

## Krmarjenje

- **Ukazi** v meniju vsebujejo recepte, po eno ploščico za vsako vrsto virov in vse ukaze.
- **Strani virov** naštejejo stroje, repozitorije in opravila, ukazi pa so jim pripeti kot dejanja.
- **[Zagoni](/sl/docs/portal-runs)** hranijo ukaze zadnjih 30 dni, da lahko pregledate rezultat in ukaz znova zaženete.

## Povezane strani

- [Shramba konfiguracij](/sl/docs/config-storage)
- [Proxy in izvajalnik](/sl/docs/proxy-and-executor)
- [Varnostni model](/sl/docs/security-model)
