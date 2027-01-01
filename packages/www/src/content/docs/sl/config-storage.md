---
title: Shramba konfiguracij
description: Šifrirana sinhronizacija konfiguracij CLI med napravami in člani ekipe, s ključi za odklepanje, odobritvami in konfiguracijami po ekipah
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: sl
sourceHash: "3e4b39aca00657ee"
---

# Shramba konfiguracij

Shramba konfiguracij ohranja konfiguracije CLI organizacije usklajene med napravami in člani ekipe. Konfiguracije se šifrirajo na napravi pred nalaganjem, zato strežnik hrani samo šifrirano vsebino in nikoli nima ključa, ki bi katero odprl. Stran [Varnost](/sl/docs/config-storage-security) navaja, pred čim to ščiti in pred čim ne.

## Kako deluje

- **Ključ organizacije.** En ključ šifrira konfiguracije vseh ekip, razen če je vklopljena [izolacija ekip](#team-isolation). Vsak član ima zapečateno kopijo.
- **Načini odklepanja.** Ključ za odklepanje, to je ključ za dostop, ki odpre trezor, ali obnovitvena koda. Konfiguracijo odpre kateri koli od njiju.
- **Ključi za odobritve.** Kateri koli ključ za dostop. Podpisuje nevarne ukaze in nikoli ne odpre konfiguracije.

Odklepanje velja za posamezno napravo. Po enem odklepanju vsakodnevno delo v CLI ne zahteva dotika ključa za dostop.

## Nastavitev

Pogoji: dvofaktorsko preverjanje pristnosti na uporabniškem računu, ponudnik ključev za dostop s podporo PRF (ali telefon prek kode QR) in Chrome 133+, Edge 133+, Firefox 130+ ali Safari 17+.

1. V nastavitvah portala odprite **Trezor** in kliknite **Nastavi trezor**.
2. Registrirajte ključ za odklepanje in kliknite **Ustvari shrambo konfiguracij**.
3. Shranite **komplet za obnovitev**. Brez njega se nastavitev ne dokonča.
4. Na drugi napravi dodajte ločen ključ za odobritve, da odobritve delujejo tudi, če eno napravo izgubite.
5. Povežite CLI:

```bash
rdc vault enable
```

Ukaz izpiše povezavo in kodo za seznanitev. Povezavo odprite v brskalniku, prijavljenem v isti uporabniški račun, potrdite kodo in odklenite. Podrobnosti so na strani [Vpis in sinhronizacija](/sl/docs/config-storage-sync).

## Ključi za odklepanje in ključi za odobritve

Privzeto en ključ za dostop opravlja obe nalogi, kadar zna odklepati. Član ali celotna organizacija lahko zahteva ločen ključ za odobritve. Združljivost ključev za dostop in komplet za obnovitev sta opisana na strani [Ključi in obnovitev](/sl/docs/config-storage-keys).

## Odobritve

Nevaren ukaz spremeni ali izbriše podatke na stroju ali v repozitoriju.

- **Varni način (privzeto).** Vsak nevaren ukaz zahteva en dotik ključa za odobritve, ki velja za ta ukaz enkrat.
- **Nevarno dovoli.** Privzeto izklopljeno. Lastnik ali skrbnik ga omogoči za organizacijo, nato ga član vklopi za čas od 15 minut do 8 ur. Do izteka je prikazana pasica.
- **Ni zajeto.** Glavni repozitoriji in brisanja celotnih repozitorijev zahtevajo odobritev tudi takrat, ko je vklopljen način Nevarno dovoli, ta način pa ne zajema ukazov, ki jih predlaga UI. UI pred nekaterimi koraki vpraša člana, drugi koraki pa se lahko izvedejo brez vprašanja.

## Konfiguracije po ekipah

Nastavitev organizacije določa, koliko konfiguracij sme imeti ekipa. Lastnik ali skrbnik jo spremeni na strani Trezor, potem ko potrdi svojo identiteto.

| Nastavitev | Vedenje |
|---|---|
| **Ena** (privzeto) | Vsaka ekipa ima eno samo konfiguracijo. |
| **Več** | Ekipa jih sme imeti več kot eno. |

- Organizacije, ki so za ekipo že imele več konfiguracij, začnejo z **Več**. Preklop nazaj na **Ena** je zavrnjen, dokler ima katera koli ekipa več kot eno.
- Prva konfiguracija ekipe je njena **privzeta** in konzola jo odpre. Po brisanju privzete postane privzeta najstarejša preostala konfiguracija ekipe.
- Pri **Ena** ukaz `rdc vault enable` za ekipo, ki konfiguracijo že ima, ponudi povezavo z njo. Brez terminala se konča z napako, ki navede ID konfiguracije. Za povezavo ga zaženite znova z `--config-id <id>`.

## Poimenovanje konfiguracij

Konfiguracija ima lahko ime, na primer `prod-eu`. Ime se pred nalaganjem šifrira v brskalniku ali CLI, zato strežnik hrani samo šifrirano vsebino in ga nikoli ne prebere. Imena so znotraj ekipe enolična, primerjajo se brez upoštevanja velikosti črk in odvečnih presledkov ter imajo od 1 do 64 znakov. Konfiguracija brez imena prikaže svoj kratki ID.

```bash
rdc vault enable --name prod-eu
```

- **Obstoječe ime.** CLI se brez poziva poveže s konfiguracijo s tem imenom v ekipi.
- **Novo ime.** CLI ustvari konfiguracijo s tem imenom.
- **Zasedeno ime.** Ukaz se konča in navede ID obstoječe konfiguracije. Izberite drugo ime ali za povezavo z obstoječo podajte `--config-id <id>`.
- **Privzeto.** Brez `--name` se uporabi ime lokalne konfiguracije.

V portalu neimenovani konfiguraciji daste ime z možnostjo **Poimenuj**, s preimenovanjem pa ga spremenite. Menjava ključa znova šifrira vsa imena.

## Spremembe drugih članov

Ko drug član objavi spremembo, portal za novo različico izve v petih minutah ali takoj, ko dobi fokus, vsak bralec pa vidi, kdo jo je zapisal.

- **Obvestilo.** Odklenjen portal novejšo različico naloži sam in prikaže obvestilo, kot je `v43 by <name>, 2 min ago: machines/x changed`, s prvima dvema spremenjenima potema in številom preostalih. Lastna sprememba, narejena na drugem računalniku ali prek CLI, je prikazana kot `v43 by you, outside this tab`. Kadar ime ni znano, je prikazano `a member of the organization`.
- **Zaklenjen.** Zaklenjen portal ne naloži ničesar in prikaže `Config changed (v43 by <name>). Unlock to load.`, enkrat za vsako različico, z enakimi besedami tudi pri lastni spremembi.
- **Združevanje v urejevalniku.** Urejevalnik konfiguracij nikoli ne prepiše neshranjenih sprememb. Prikaže pasico, da obstaja novejša različica, in ob shranjevanju združi: urejanja različnih polj se združijo, polje, spremenjeno na obeh straneh, pa je navedeno, da lahko v vsaki vrstici obdržite svoje urejanje ali vzamete drugo različico. Shranjevanje ostane onemogočeno, dokler niso izbrane vse vrstice in rezultat ne prestane preverjanja sheme.
- **CLI.** `rdc vault status` prikaže različico v predpomnilniku in različico na strežniku ter kdo in kdaj jo je zapisal. Brez povezave izpiše `serverVersion: unknown`. Objava, ki je po treh poskusih še vedno v sporu, navede različico in avtorja na strežniku ter napoti na `rdc vault refresh`.

## Izolacija ekip

Privzeto si konfiguracije vseh ekip delijo en ključ organizacije, strežnik pa odloča, kdo sme brati konfiguracije katere ekipe. Ko je izolacija ekip vklopljena, ima vsaka ekipa svojo shrambo konfiguracij in svoj ključ, zato član ene ekipe nima ključa do konfiguracij druge ekipe.

Prehod organizacije na eno shrambo za vsako ekipo v tej različici ni na voljo. Organizacija, ki je prešla že prej, obdrži shrambe ekip in se lahko vrne nazaj.

### Kaj vidijo člani

- **Portal.** Naslednje odklepanje odpre shrambe ekip, v katerih je član. Ko član neko shrambo odpre prvič, portal zahteva kodo njenega trezorja, ki jo lastnik ali skrbnik prebere po telefonu ali osebno.
- **CLI.** Prvi ukaz po spremembi sporoči, da se je konfiguracija preselila. Če naprava že ima dostop do shrambe ekipe, zadošča, da se ukaz znova zažene. Sicer sporočilo pokaže ukaz `rdc vault enable`, ki ga je treba zagnati.

### Izklop

To lahko naredi samo lastnik, na `/account/config-storage/isolation` v portalu z možnostjo **Izklopi izolacijo ekip**. Brskalnik vse shranjene različice premakne nazaj v shrambo organizacije in izbriše shrambe ekip. Lastnik najprej vnese kodo vsakega člana, ki je imel samo shrambo ekipe. Stran nato pokaže povezavo, s katero ti člani odprejo shrambo organizacije.

Dokler selitev ni končana, so konfiguracije ekip samo za branje. Če se zavihek zapre, znova odprite stran: nadaljuje s preostalimi ekipami.

### Česa ne ščiti

- **Starejše kopije.** Kdor je imel pred spremembo ključ organizacije, lahko še vedno odpre kopije, narejene pred njo, na primer predpomnilnik brez povezave ali varnostno kopijo. Izolacija ščiti, kar je zapisano pozneje.
- **Konfiguracija na ravni organizacije.** Ni izolirana, zato vanjo ne spada skrivnost, ki je ena ekipa ne sme videti.
- **Lastniki in skrbniki.** Odprejo lahko shrambo vsake ekipe.
- **Sovražen strežnik.** Streže kodo portala, zato bi lahko prebral, kar dešifrira brskalnik.

Po spremembi [zamenjajte ključ organizacije](/sl/docs/config-storage-keys#change-the-organization-key), da stari ključ nekdanjih članov ne bo več odpiral konfiguracije na ravni organizacije.

## Še ni na voljo

- Izbira druge privzete konfiguracije v portalu.
- Prehod organizacije na eno shrambo konfiguracij za vsako ekipo.

## Povezane strani

- [Ključi in obnovitev](/sl/docs/config-storage-keys): ključi za dostop, komplet za obnovitev, člani in menjava ključa
- [Vpis in sinhronizacija](/sl/docs/config-storage-sync): vpis brez grafičnega vmesnika, branje brez povezave, različice
- [Varnost](/sl/docs/config-storage-security): zaščita, omejitve in odpravljanje težav
- [Varnostni model](/sl/docs/security-model): kdo lahko kaj vidi
- [Spletna konzola](/sl/docs/web-console): odklepanje v brskalniku
