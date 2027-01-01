---
title: "Stroji in gruče"
description: "Koliko strojev pokriva licenca, zakaj je nov stroj prvih 7 dni brezplačen, kaj se zgodi nad omejitvijo in kako se štejejo gruče."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: sl
sourceHash: "fe45ab4fe73577b3"
---

# Stroji in gruče

Licenca pokriva do 5 strojev, ki poganjajo aplikacije stranke, vse hkrati. Nov stroj je prvih 7 dni brezplačen, zato kratek preizkus, selitev ali zamenjava na drugem stroju ne potrebuje dodatne licence. Število licenc za posamezen paket je na [strani s cenami](/sl/pricing).

## Kako se stroj šteje


- Stroj se šteje od osmega dne po svoji prvi licenci za aplikacijo, dokler ima katera od aplikacij na njem licenco, katere datum podaljšanja še ni mimo.
- Novih strojev je lahko hkrati toliko, kot jih pokriva paket, in nikoli več kot 100, razen če naročilo določa drugače. Novo delo na še enem novem stroju je zavrnjeno in nič se ne ustvari. Obnovitev lastnih podatkov stranke tam kljub temu deluje; če imate starejši `rdc`, ga najprej posodobite.
- Stroj se šteje po identiteti strojne opreme in sistema. Stroj, preseljen na novo strojno opremo, ostane isti stroj, če se njegova licenca osveži v 40 dneh od njene izdaje, na brezplačnem paketu brez kakršnega koli preteklega plačila pa v 72 urah. Znova nameščen sistem je nov stroj.
- Stroj, ki samo hrani preneseno kopijo, ki ni bila nikoli zagnana, se ne šteje.

| Paket | Pokriti stroji | Novi stroji hkrati |
|---|---|---|
| Brezplačni račun | 2 | 2 |
| Professional, brezplačno za upravičence | 3 (1, dokler odobritev ni končana) | 3 (1) |
| Professional | 5 na licenco | enako število |
| Business | 5 na licenco | enako število, največ 100 |
| Enterprise | 5 na licenco ali število iz naročila | 100 ali število iz naročila |

## Odstranitev stroja


Odstranite stroj, ki se ne uporablja več, in njegovo mesto se takoj sprosti. Vse na njem teče naprej: aplikacije, podaljšanja licenc, varnostne kopije in obnovitev lastnih podatkov stranke. Samo novo delo tam počaka 7 dni. Če je stroj po 7 dneh še v uporabi, se sam vrne in se spet šteje. Stroj, ki je izklopljen, ostane odstranjen. Lastnik ali skrbnik lahko odstrani kateri koli stroj in to v 24 urah razveljavi. V prvih 7 dneh stroja ga lahko odstrani tudi tisti, ki ga je dodal, in to na enak način razveljavi.

## Nad omejitvijo


Če je strojev več, kot jih pokriva paket, se nič delujočega ne ustavi in ni dodatnega plačila.

| Kdaj | Kaj počaka | Kaj teče naprej |
|---|---|---|
| Od dneva, ko se stroj šteje in je paket poln | Novo delo na presežnih strojih: ustvarjanje, kopiranje, selitev nanje, preizkusna obnovitev | Delujoče aplikacije, ponovni zagoni, podaljšanja, varnostne kopije |
| Po 30 dneh | Isto delo na vseh strojih | Enako, pa tudi selitev aplikacije na pokrit stroj |
| Obnovitev lastnih podatkov stranke | Nikoli ne čaka. Če imate starejši `rdc`, ga najprej posodobite | Deluje na vsakem stroju, tudi na odstranjenem |
| Spet znotraj paketa, po odstranitvi stroja ali dodajanju licence | Nič | Vse, takoj |

Presežni stroji so zadnji dodani, razen če lastnik ali skrbnik izbere druge. Lastnik prejme e-sporočilo 5. dan novega stroja, ki bo postal presežni stroj, na dan, ko je paket presežen, ter 7 in 23 dni pozneje. Zadnja tri navajajo presežne stroje in dan, od katerega novo delo čaka na vseh strojih. To obdobje se začne z e-sporočilom o preseženem paketu. Če se štetje zdi napačno, odgovorite na e-sporočilo ali pišite [podpori](/sl/contact): preveri ga človek. Do odgovora nobeno delo ne čaka zaradi štetja, 30-dnevni rok pa miruje.

## Mesečne izdaje licenc repozitorijev

Stran porabe v portalu in `rdc plan status -m <machine>` prikažeta število za tekoči koledarski mesec (UTC). Aplikacija se šteje enkrat na stroj in mesec. Dodatna licenca zanjo na tem stroju, na primer iz `rdc plan refresh`, se ne šteje. Tudi lastna podaljšanja stroja in neuspeli poskusi se ne štejejo.

## Gruče

Postavitev v gručo je del pogodbe Enterprise, sklenjene pri certificiranem lokalnem partnerju ali neposredno pri Rediacc. Ni samopostrežna možnost.

1. **Vozlišče je stroj.** Sama gruča se ne šteje, šteje pa se vsako vozlišče, ki poganja aplikacije.
2. **Gradnja je brezplačna.** Ustvarjanje gruče, pridruževanje vozlišč in postavitev nadzorne ravnine ne potrebujejo licence. Vozlišče se šteje, ko je nanj umeščena aplikacija, njegovih prvih 7 dni pa je brezplačnih kot pri vsakem stroju.
3. **Fork gruče na obstoječih vozliščih** ne doda nobenega stroja. Vsak repozitorij v forkani gruči dobi svojo licenco ob prvi uporabi.
4. **Zmanjšanje gruče** ali njeno uničenje sprosti mesta njenih vozlišč.
5. **Rast ničesar ne ustavi.** Gruča z več vozlišči, kot jih pokriva paket, teče naprej. Novo delo počaka, kot je opisano v razdelku [Nad omejitvijo](#over-the-limit).

Število strojev za gruče se dogovori v naročilu. Za začetek pogovora nam pišite na strani [Stik](/sl/contact).

## Povezane strani

- [Naročnina in licenciranje](/sl/docs/subscription-licensing)
- [Podaljšanje licenc na strojih](/sl/docs/subscription-licensing-renewal)
