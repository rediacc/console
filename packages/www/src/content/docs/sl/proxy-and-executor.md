---
title: Proxy in izvajalnik
description: Kako ukazi iz brskalnika in tankega odjemalca tečejo prek ukazne storitve, ki dokaže svojo identiteto, preden se ji karkoli pošlje
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: sl
sourceHash: "fdd407b762b26c62"
---

# Proxy in izvajalnik

Privzeto `rdc` teče na operaterjevem stroju z njegovo konfiguracijo in ključi SSH ter se s strežniki povezuje neposredno. Model s proxyjem to razdeli na dvoje: tankega odjemalca in **ukazno storitev** (izvajalnik), ki opravi delo. Gumb Zaženi v [spletni konzoli](/sl/docs/web-console) in zastavica CLI `--proxy` sta oba tanka odjemalca in govorita isti protokol.

## Namen ukaza

Tanki odjemalec pošlje identifikator ukaza (njegovo pot v pogodbi CLI, na primer `repo up`) in njegove parametre. Ukazna storitev razreši ukaz v isti pogodbi in ga izvede prek lastne povezave SSH. Izpis teče nazaj k odjemalcu.

Ukazna storitev je CLI, zagnan kot strežnik z `rdc serve`, v eni od dveh postavitev:

- **`--mode daemon`** teče na gostitelju, ki ga nadzira organizacija, in se vpiše kot vsak CLI (glejte [Vpis in sinhronizacijo](/sl/docs/config-storage-sync)). SSH nikoli ne zapusti omrežja organizacije in noben sistem Rediacc ne vidi skrivnosti. Potrebuje `REDIACC_TOKEN`, nastavljen na žeton uporabniškega računa z obsegoma `proxy:exec` in `audit:write`, ki ga izda lastnik ali skrbnik, in posluša na `127.0.0.1`, razen če `--host` določa drugače. Naslov, ki ni povratni, se zavrne, razen če sta podana `--tls-cert` in `--tls-key`. V tem primeru demon streže HTTPS, zato prinosni žetoni nikoli ne potujejo po omrežju nešifrirani.
- **`--mode container`** teče v vsebniku, ki ga Rediacc gosti v vsaki regiji, za vsako organizacijo posebej. Ne hrani nobenega konfiguracijskega ključa. Med delom v svojem delovnem pomnilniku odpre dele konfiguracije: [kaj odpre in za koliko časa](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Gostovane seje

Gostovana ukazna storitev nikoli ne prejme ključa organizacije.

1. **Dokazana identiteta.** Storitev podpiše ponudbo seje, brskalnik ali CLI pa podpis preveri s ključi, vgrajenimi v odjemalca. Spremenjena ponudba ne prestane preverjanja in vanjo se ne pošlje nič.
2. **Vezana seja.** Gradivo, poslano za eno sejo, organizacijo in cilj, se v drugi seji, drugi organizaciji ali za drug cilj ne odpre.
3. **Ključi za dele konfiguracije.** Za vsak ukaz odjemalec pošlje ukaz, njegovo odobritev in ključe delov konfiguracije, ki jih storitev zanj odpre. Storitev te dele drži, dokler se ukaz ne konča. Klepet z UI, načrtovani zagoni in oddaljeni MCP imajo [svoja pravila](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Zapečaten izpis.** Izpis se vrača šifriran, zato strežnik uporabniških računov in robno omrežje prenašata samo šifrirano besedilo.
5. **Omejitve.** Seja se konča po 30 minutah nedejavnosti, najpozneje po 8 urah in ko se konfiguracija v brskalniku zaklene.

Seja pripada enemu dovoljenju in eni ekipi. Uporabnik v dveh ekipah dobi dve seji z dvema konfiguracijama, konfiguracija ene ekipe pa se nikoli ne poda drugi. Dovoljenje velja 30 minut od zadnje uporabe. Ko izvajalnik seje ne pozna več (`EXECUTOR_SESSION_UNKNOWN`, na primer po ponovnem zagonu), CLI odpre novo in ukaz enkrat ponovi.

Nevarni ukazi nosijo odobritev, podpisano s članovim ključem za odobritve za natanko ta ukaz, storitev pa vsako odobritev uporabi samo enkrat. Delo brez nadzora, kot so načrtovane rutine in dovoljenja za agente, prejme stroje in repozitorije, odobrene zanj, s ključem SSH, nastavitvami in delom s stanjem iz konfiguracije.

## Spremembe konfiguracije

Ukaz, ki v konfiguracijo doda repozitorij, na primer `repo create` ali `repo fork`, spremembo shrani v shrambo konfiguracij, preden se dotakne stroja. `repo delete` najprej opravi delo na stroju, konfiguracijo pa spremeni potem. Če te spremembe ni mogoče shraniti, vnos ostane, drugi zagon `rdc repo delete` brez `--proxy` pa to uredi. Gostovana storitev nima nobenega ključa, s katerim bi lahko shranila konfiguracijo. Spremembo vrne, brskalnik ali `rdc` pa jo preveri in shrani, v mejah tega, kar sme članova ekipa spreminjati. Sočasna sprememba z druge naprave se združi in poskus se ponovi. Sprememba prek oddaljenega MCP zapečatena počaka, dokler je človek v brskalniku ne odobri. Ko novega repozitorija ni mogoče shraniti, se ukaz ustavi pred vsakim delom na stroju in sporoči `CONFIG_WRITE_UNAVAILABLE` ali `CONFIG_WRITE_FAILED`, zato noben nosilec ali fork ne obstaja brez vnosa v konfiguraciji. Potek časa ali izgubljeni tok nikoli ne odstrani vnosa repozitorija, katerega opravilo morda še teče. Tudi ukaz, ki kaj spreminja, se konča z napako `AUDIT_UNAVAILABLE`, ko njegovega revizijskega dogodka ni mogoče dostaviti.

## Kaj lahko teče prek proxyja

Vsak ukaz v pogodbi ima zastavico `proxyCapable`, ukazna storitev pa jo uveljavlja ne glede na to, kaj pošlje odjemalec.

| Vrsta ukaza | Lahko prek proxyja |
|---|:---:|
| Ravnina strojev, neinteraktivni (uvedba, varnostna kopija, stanje, dnevniki) | Da |
| Ravnina konfiguracije, v pogodbi označeni za oddaljeno uporabo (na primer `config show`, `config set`, `machine add`) | Da |
| Ravnina konfiguracije, neoznačeni (na primer `config edit`; spletna konzola jih pošlje v svoj urejevalnik konfiguracije) | Ne |
| Interaktivni (terminali, seje VS Code) | Ne, ni TTY |
| Prenosi na strani odjemalca, na primer `rdc repo sync` | Ne, izvajalnik nima dostopa do odjemalčevih datotek |

Spletna konzola bere isto zastavico, ko odloča, ali ukaz dobi gumb Zaženi.

## Odobritev s ključem za dostop pri `--proxy`

Kadar ukaz potrebuje ključ za dostop, na primer za spremembo izvirne aplikacije, `rdc --proxy` izpiše povezavo do strani za odobritev, kodo QR in kodo za ujemanje ter počaka. Stran pokaže isto kodo za ujemanje; pred potrditvijo se obe primerjata. Odobritev velja natanko za ta ukaz, ki se nato izvede enkrat. Ukaz, ki postavi vprašanje, se konča, ne da bi kaj spremenil. Pritrdilni odgovor začne nov zagon z lastno odobritvijo. Nekaterih ukazov na ta način ni mogoče odobriti in so zavrnjeni, med njimi tisti, ki ne navedejo strežnika, na primer ukazi za gručo ali shrambo podatkov, ter `rdc repo migrate`. Agent UI ali skript brez terminala ne dobi poziva.

## Znani stroji in dostop

Ukazna storitev zavrne stroj brez zabeležene identitete gostitelja (`SSH_HOST_KEY_UNPINNED`). Zabeležite jo enkrat z `rdc machine scan-keys <machine>` ali potrdite prstni odtis v spletni konzoli. Prepustnice za stroje, omejitve izvornega naslova in pripadajoče napake opisuje stran [Dostop izvajalnika in prepustnice za stroje](/sl/docs/proxy-and-executor-access).

## Opravila

Vsak ukaz ravnine strojev teče na stroju kot opravilo, zato prekinjena povezava nikoli ne ustavi dela. Kratka opravila vrnejo rezultat v isti zahtevi, daljša pa vrnejo ID opravila, ki ga preverjate ali nanj počakate. Glejte [Opravila, listki in preverjanje stanja](/sl/docs/proxy-and-executor-jobs).

## Povezane strani

- [Spletna konzola](/sl/docs/web-console)
- [Shramba konfiguracij](/sl/docs/config-storage)
- [Varnostni model](/sl/docs/security-model)
