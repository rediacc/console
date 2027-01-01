---
title: "Arhitektura"
description: "Što Rediacc daje svakom repozitoriju: CLI i agent na poslužitelju, izolirani Docker daemon i zasebno šifriranje, te gdje se nalazi konfiguracija"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: hr
sourceHash: "0044f3aacab2aaa9"
---

# Arhitektura

Rediacc ima dva dijela koja komuniciraju preko SSH-a: `rdc` CLI na radnoj stanici operatera i Rediacc agent na svakom poslužitelju. Ova stranica opisuje kako dijele posao, kakvu izolaciju dobiva svaki repozitorij i gdje se nalazi konfiguracija.

## Cijeli sustav

Promet s interneta prolazi kroz obrnuti proxy do repozitorija na poslužitelju. Svaki je repozitorij zasebna izolirana cjelina:

- **Vlastiti Docker daemon.** Spremnici, slike, mreže i volumeni pripadaju jednom repozitoriju.
- **Vlastiti raspon privatne mreže.** Svaka usluga dobiva vlastitu adresu, a spremnici različitih repozitorija ne mogu doći jedni do drugih.
- **Vlastiti ključ za šifriranje.** Repozitorij je šifriran u mirovanju, a ključ se čuva u konfiguraciji kupca.

Obrnuti proxy (Traefik) otkriva pokrenute spremnike u svim repozitorijima i usmjerava javni promet prema njima, bez ručnog konfiguriranja proxyja. Pogledajte [Umrežavanje](/hr/docs/networking).

## Dva alata

- **rdc** radi na macOS-u, Linuxu ili Windowsu. Čita lokalnu konfiguraciju, povezuje se s poslužiteljima preko SSH-a i upravlja Rediacc agentom.
- **Rediacc agent** radi na poslužitelju s root ovlastima. Upravlja šifriranim repozitorijima, njihovim Docker daemonima, orkestracijom usluga i obrnutim proxyjem. `rdc` ga instalira i ažurira.

Svaka naredba `rdc` radi preko SSH-a, pa se ne morate ručno prijavljivati na poslužitelj. Okvirno pravilo o dva dijela potražite u [CLI i agent na poslužitelju](/hr/docs/cli-and-server-agent). Za lokalni testni klaster pogledajte [Eksperimentalne virtualne strojeve](/hr/docs/experimental-vms).

## Korisnik rediacc

`rdc machine setup` stvara sistemskog korisnika `rediacc`, koji je vlasnik datoteka repozitorija i pokreće funkcije iz Rediaccfilea. Nitko se ne prijavljuje kao taj korisnik. `rdc` se povezuje kao konfigurirani SSH korisnik (na primjer `deploy`), a posao u repozitoriju izvodi se kao `rediacc`.

1. SSH korisnik treba `sudo` ovlasti.
2. Vlasnik svih podataka repozitorija je `rediacc`, bez obzira na to koji SSH korisnik njima upravlja.
3. `up()` i `down()` u Rediaccfileu izvode se kao `rediacc`.

## Docker izolacija

Kad se repozitorij pokrene, dobiva vlastiti Docker daemon:

- Spremnici različitih repozitorija ne vide se međusobno.
- Svaki repozitorij ima vlastitu predmemoriju slika, mreže i volumene.
- Docker daemon samog hosta, ako postoji, ostaje odvojen.

Funkcije iz Rediaccfilea i ljuske repozitorija automatski dolaze do pravog daemona jer je `DOCKER_HOST` već postavljen. Podaci daemona nalaze se unutar šifriranog repozitorija, pa su izolirani od hosta i od drugih repozitorija.

AI agent koji u repozitorij uđe naredbom `rdc term connect <repo>` dobiva istu izolaciju: neprivilegiranu `rediacc` sesiju ograničenu na taj repozitorij i njegov jedan daemon. Tijek rada koji počinje forkom daje svakom zadatku vlastiti fork, pa agent nikad ne dira grand (produkcijski) repozitorij. Pogledajte [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety).

## Struktura konfiguracije

Sve stanje CLI-ja nalazi se u jednoj JSON datoteci u `~/.config/rediacc/`, na primjer `rediacc.json`. Zadana konfiguracija nastaje pri prvoj upotrebi, a `rdc config init <name>` stvara imenovanu. Izravni SSH ne treba nikakvu vanjsku uslugu. Neobavezna [šifrirana sinkronizacija konfiguracije](/hr/docs/config-storage) sprema istu datoteku za svaki tim. Njezini odjeljci i sigurno uređivanje opisani su na stranici [Struktura konfiguracije](/hr/docs/architecture-config).

## Više pojedinosti

- [Pohrana i šifriranje](/hr/docs/architecture-storage): šifrirani repozitoriji, vrste pohrane i Kubernetes repozitoriji
- [Struktura konfiguracije](/hr/docs/architecture-config): konfiguracijska datoteka i kako je urediti

## Povezano

- [CLI i agent na poslužitelju](/hr/docs/cli-and-server-agent)
- [Referenca za poslužitelj](/hr/docs/server-reference)
- [Sigurnosni model](/hr/docs/security-model)
