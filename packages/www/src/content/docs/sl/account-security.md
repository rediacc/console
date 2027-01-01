---
title: Varnost uporabniškega računa in API
description: Načini prijave, žetoni API, seje, model dovoljenj in preverjanje pristnosti v CLI.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: sl
sourceHash: "a28aac8898e51ee2"
---

# Varnost uporabniškega računa in API

Rediacc pristnost ljudi preverja v portalu, pristnost skriptov in agentov z žetoni API, pristnost CLI pa s kodo naprave. Trije sloji dovoljenj določajo, kaj sme vsak od njih.

## Načini prijave

![Potek preverjanja pristnosti](/img/account-auth-flow.svg)

- **Geslo.** E-poštni naslov in geslo.
- **Povezava za prijavo.** Povezava brez gesla, poslana po e-pošti, velja 15 minut.
- **Dvofaktorsko preverjanje pristnosti.** Aplikacija za preverjanje pristnosti (TOTP) z rezervnimi kodami. Ko je 2FA vklopljen, prijava zahteva geslo ali povezavo za prijavo in 6-mestno kodo.
- **Povezani računi.** Račun Google, GitHub, Microsoft ali GitLab, povezan na strani **Nastavitve**, omogoča prijavo brez gesla. Seja, ki se začne na ta način, mora potrditi lokalni faktor, na primer kodo iz aplikacije za preverjanje pristnosti, preden spremeni poverilnice. Glejte [Enotna prijava in povezani računi](/sl/docs/single-sign-on).

Profil, geslo in 2FA upravljate na strani [Dejavnost, seje in nastavitve](/sl/docs/account-security-activity).

Ko nastavitev dvofaktorskega preverjanja pristnosti prikaže rezervne kode, z gumbom **Kode so shranjene** zabeležite, da ste jih shranili. Isto lahko pozneje storite v nastavitvah uporabniškega računa z gumbom **Potrdi rezervne kode**. Če kode ustvarite znova, potrditev ne velja več, spremeni pa se tudi vrstica Rezervne kode so shranjene na varnostnem kontrolnem seznamu. Lastniki in skrbniki organizacije vidijo stanje dvofaktorskega preverjanja pristnosti članov na strani [Varnost organizacije](/sl/docs/organization-security).

## Žetoni API

Žetoni API preverjajo pristnost pri operacijah med stroji, kot sta aktivacija licence in preverjanje stanja licence.

![Življenjski cikel žetona API](/img/account-api-token-lifecycle.svg)

1. V portalu odprite **Žetoni** in izberite **+ Ustvari žeton**.
2. Izberite obsege in po želji ekipo.
3. Kopirajte žeton. Vrednost se prikaže samo enkrat.

Žeton je vezan na naslov IP svoje prve zahteve, lahko ga omejite na eno ekipo, prekliče pa se, ko njegov ustvarjalec zapusti organizacijo.

### Ko se naslov IP spremeni

Žeton je zavrnjen z vsakega drugega naslova, na primer potem, ko ponudnik interneta dodeli nov naslov.

- **Interaktivni terminal z vklopljenim 2FA.** CLI zahteva 6-mestno kodo, prestavi žeton na novi naslov in ponovi ukaz. Rezervnih kod za prestavitev ne sprejme.
- **Skripti in CI.** Ukaz ne uspe in navede dve rešitvi: enkrat zaženite kateri koli ukaz `rdc` v interaktivnem terminalu, na primer `rdc auth status`, in vnesite kodo ali pa zaženite `rdc auth login`.
- **2FA izklopljen.** Žetona ni mogoče prestaviti. `rdc auth login` izda novega.
- **Napačne kode.** 5 napačnih kod v 15 minutah zaklene prestavitev, najprej za 5 minut, nato vsakič za dvakrat dlje, do 1 ure. Po 4 zaklepih žetona ni mogoče prestaviti do naslednjega `rdc auth login`.

Vsaka prestavitev se prikaže v dnevniku dejavnosti portala s starim in novim naslovom.

## Prijava v CLI

```bash
rdc auth login
```

Ukaz izpiše kodo in naslov, kot je `/account/authorize`. Ko kodo odobrite v brskalniku, je prijava končana, kar deluje tudi na strojih brez grafičnega vmesnika. Za avtomatizacijo podajte žeton z `rdc auth login --token -` ali nastavite `REDIACC_TOKEN`.

[Shramba konfiguracij](/sl/docs/config-storage) uporablja ločeno odobritev, ki je vezana na prijavljeni uporabniški račun in poteče po 10 minutah. [Varnostni model](/sl/docs/security-model) pojasnjuje, kdo lahko kaj vidi.

## Seje

| Seja | Trajanje | Podaljšanje |
|---|---|---|
| Dostopna | 15 minut | Samodejno prek seje za osveževanje |
| Za osveževanje | 7 dni | Zamenja se ob vsaki uporabi |
| S povišanimi pravicami | 10 minut | Zahteva ponovno preverjanje pristnosti |

Seje s povišanimi pravicami varujejo občutljiva dejanja: spremembe gesla in e-poštnega naslova, nastavitev 2FA, prenose lastništva in uničujoča skrbniška dejanja.

## Sloji dovoljenj

![Potek dovoljenj](/img/account-permission-flow.svg)

1. **Sistemska vloga.** Dostop do skrbništva sistema.
2. **Vloga v organizaciji.** Lastnik, skrbnik ali član.
3. **Vloga v ekipi.** Skrbnik ekipe ali član. Lastniki in skrbniki organizacije preskočijo preverjanja ekipe.

Zahteva za dostop do vira ekipe mora prestati vsak sloj, ki zanjo velja.

## Agenti UI

`rdc` vsak klic na podlagi znakov iz okolja in izvora procesa razvrsti kot klic človeka ali klic agenta. Agenti dobijo omejen nabor dovoljenj, vsaka odločitev pa se zapiše v lokalni revizijski dnevnik CLI, datoteko na stroju, na katerem teče `rdc`. Dnevnik preverite z `rdc config audit verify`. Celotna tabela je na strani [Varnost in omejitve za agente UI](/sl/docs/ai-agents-safety).

## Povezane strani

- [Upravljanje uporabniškega računa](/sl/docs/account-management)
- [Dejavnost, seje in nastavitve](/sl/docs/account-security-activity)
- [Enotna prijava in povezani računi](/sl/docs/single-sign-on)
- [Varnostni model](/sl/docs/security-model)
- [Kanali izdaj](/sl/docs/release-channels)
