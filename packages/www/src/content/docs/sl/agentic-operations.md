---
title: Agentske operacije
description: Ugotovitve, varuh ekipe, samodejni klepeti, oznake sklada in Deli mnenje v spletnem portalu Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: sl
sourceHash: "65ce84b8bfcd76de"
---

Agentske operacije težave na strojih ekipe spremenijo v delo, ki ga ekipa vidi in se ga lahko loti. Vsaka težava, ki jo najdejo preverjanja, na primer ustavljen vsebnik ali zamujena varnostna kopija, odpre en skupen klepet. Varnostno obvestilo namesto tega odpre zadevo, njen klepet pa se začne, ko član izbere **Popravi z UI**. Preverjanja, ki najdejo težave, so deterministična in ne kličejo nobenega modela. Model se zažene šele, ko nekdo klikne.

## Ugotovitve

Vsaka težava je ugotovitev z virom (varnostno obvestilo, stanje, varnostna kopija, forenzika ali povratne informacije), kodo, resnostjo (info, warning, error ali critical) in predmetom. Ugotovitev je odprta, v postopku popravljanja, popravljena, odložena ali opuščena. Ko težava izgine, se njen klepet označi kot razrešen in ostane shranjen.

Vsaka koda spada v razred popravkov, ki omejuje samostojnost agenta:

- **Samodejno varno.** Popravki z nizkim tveganjem, na primer ponovni zagon vsebnika ali brisanje neuporabljenih slik. Izvajajo se, kadar je prisoten član ekipe, pa tudi v [oknu za delo brez nadzora](/sl/docs/agentic-operations-unattended).
- **Samodejno z varnostno kopijo.** Izvede se samo po uspešnem posnetku stanja in ko nekdo odgovori na kartico z vprašanjem.
- **Samo operater.** Klepet izpiše natančen ukaz in ga nikoli ne zažene.

Popravki iz varnostnih obvestil niso nikoli samodejni ([Varnostna obvestila](/sl/docs/security-advisories)).

Strežnik hrani samo kode, resnosti, stanja in zgoščene predmete. Imena repozitorijev, imena vsebnikov in vrstice dnevnikov ostanejo v šifrirani vsebini klepeta, ki jo je mogoče prebrati samo z odklenjeno konfiguracijo. Neuspelo varnostno kopiranje se sporoči kot koda razloga, podrobnosti v prostem besedilu pa se šifrirajo na stroju.

## Vklopite varuha ekipe

1. Skrbnik ekipe odpre nastavitve ekipe.
2. Nastavite interval preverjanja: izklopljeno (privzeto), 15 minut, 30 minut, 1 ura ali 4 ure.

Preverjanja tečejo v brskalniku enega člana ekipe, ki ima konzolo odprto in odklenjeno, brez takega člana pa se ne izvede nič. Pri intervalu 1 ure vsebnik, ki se je ustavil ob 09:10, odpre klepet najpozneje ob 10:10. Preverjanja naenkrat izvaja samo ena odklenjena seja.

## Samodejni klepeti

Vsaka nova ali spremenjena odprta ugotovitev odpre ali posodobi en klepet, ki se začne z determinističnim besedilom, na primer z vsebnikom, izhodno kodo in zadnjimi vrsticami dnevnika. Samodejni klepeti so v skupni rabi z ekipo in navedeni v razdelku **Samodejno** v zgodovini klepetov, nad razdelkom Pripeto.

Odgovor je klik privolitve, ki zažene model pri ponudniku UI, ki je v uporabi. Pri samodejno varnem popravku **Popravi** za vso ekipo označi, da se ugotovitev popravlja, in odpre njen klepet. Pomočnik pred nekaterimi koraki vpraša člana, drugi koraki pa se lahko izvedejo brez vprašanja ([Klepet s pomočnikom](/sl/docs/ai-console#assistant-chat)).

## Oznake sklada

Oznake sklada poimenujejo komponente, ki jih repozitorij poganja, na primer nginx, postgres ali php. Varnostna opozorila usmerjajo k pravi ekipi. Shranjene so nešifrirane in izhajajo iz stalnega seznama komponent.

1. V repozitoriju izberite **Predlagaj oznake**. Kratek pogovor z agentom prebere datoteke compose, slike in tekoče procese. Vsaka oznaka mora imeti dokaz (tekoč proces, plast slike ali nameščen paket) in vsebuje eno njegovo vrstico.
2. Vsako oznako odobrite, uredite ali zavrnite. Pred tem se nič ne shrani.
3. Lahko pa komponente s seznama dodajate in odstranjujete ročno, brez agenta.

## Deli mnenje

**Deli mnenje** je v meniju s plusom v polju za sporočilo. Po zrušitvi izvajalnika, neuspelem odgovoru ali napaki strani klepet pokaže tudi kartico, ki to ponuja, in dokler kartice ne kliknete, se model ne kliče. Agent postavi nekaj vprašanj, nato pripravi osnutek poročila, iz katerega odstrani občutljive podrobnosti. Nič se ne pošlje, dokler osnutka ne odobrite.

Vrstica pod poljem za klepet se glasi »Rediacc uporablja UI in se lahko zmoti.« in vodi na to stran.

## Povezane strani

- [Okno brez nadzora in ključ stroja](/sl/docs/agentic-operations-unattended)
- [Varnostna obvestila](/sl/docs/security-advisories)
- [UI v spletnem portalu](/sl/docs/ai-console)
