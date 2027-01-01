---
title: "Sigurnosni model: agenti i pravila"
description: "Do čega mogu doći ovlaštenje agentu i udaljeni MCP URL, koliko dugo vrijede i kako ih ograničavaju pravila organizacije i tima."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: hr
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Sigurnosni model: agenti i pravila

AI agent povezuje se sa sustavom Rediacc preko udaljenog MCP URL-a. Ova stranica navodi do čega taj URL može doći i koja ga pravila ograničavaju. Širi model opisan je na stranici [Sigurnosni model](/hr/docs/security-model).

## Agenti i udaljeni MCP

![Tijek udaljenog MCP-a](/img/security-remote-mcp-flow.svg)

Ovlaštenje agentu drži ključ iza udaljenog MCP URL-a. Otvara jednu konfiguraciju, ili samo strojeve i repozitorije koje ovlaštenje navodi. Ovlaštenje koje navodi strojeve, ali ne i repozitorije, doseže repozitorije koji se nalaze na tim strojevima. Nikad ne nosi ključ organizacije. Agent čita najviše ono što čita njegova osoba. Hostirana usluga naredbi može otvorene dijelove držati u svojoj radnoj memoriji između poziva dok ovlaštenje ne završi ([pojedinosti](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Trajanje.** URL zadano vrijedi 7 dana, a najviše 30 dana, nakon čega istječe ili se opoziva. Klijent s isteklim ovlaštenjem mora se ponovno autorizirati.
- **Opseg.** Ovlaštenje doseže jednu konfiguraciju u jednoj regiji (eu, us ili asia). URL predočen drugoj regiji odbija se uz naziv prave regije i nikad se ne prosljeđuje. Instalacije na vlastitoj infrastrukturi čine jednu regiju.
- **Odobrenje.** Agent djeluje samo ondje gdje to dopuštaju i pristanak čovjeka i gornja granica pravila. Neki koraci čekaju odobrenje osobe, a drugi se koraci mogu izvršiti bez pitanja.
- **Ograničenja.** Agent ne može uređivati pravila, čitati vrijednosti tajni ni proširiti vlastito ovlaštenje.
- **Doseg štete.** Sam URL ne otvara ništa. Procurjela vjerodajnica djeluje kao taj korisnik nad njegovom jednom konfiguracijom dok ovlaštenje ne istekne ili se ne opozove. Opozovite ga na portalu korisničkog računa.

Izlaz alata dolazi do pružatelja modela kojeg poveže korisnik. Rediacc ga ne bira. Pogledajte [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety).

### Vlastita infrastruktura

U instalacijama na vlastitoj infrastrukturi nijedna hostirana komponenta ne sudjeluje u prometu. Granicu hostirane usluge zamjenjuje pristup poslužitelju, a pozivi alata izvode se na kupčevoj vlastitoj usluzi za naredbe.

## Pravila

![Gornja granica pravila](/img/security-policy-ceiling.svg)

Agent djeluje samo ondje gdje to dopuštaju i pristanak čovjeka i presjek pravila organizacije i tima.

Pravila su zaseban zapečaćeni zapis. Poslužitelj ih ne može pročitati, a ponovljeni ili zamijenjeni zapis ne prolazi provjeru cjelovitosti.

- **Tko ih piše.** Pravila organizacije piše samo vlasnik ili administrator organizacije. Pravila tima piše administrator tima, vlasnik ili administrator.
- **Kako.** Za upis su potrebni 2FA, sesija s povišenim ovlastima i odobrenje.
- **Tko ih čita.** Svaki član i svaka usluga za naredbe koja ih poslužuje.
- **Zaključavanja.** Postavka koju organizacija zaključa zanemaruje se u pravilima tima.
- **Bez pravila.** Konfiguracija bez zapisa pravila koristi zadane vrijednosti prema ulozi: vlasnici i administratori smiju djelovati, članovi ne. Putem usluge za naredbe čak i vlasnik ili administrator mijenja izvornu aplikaciju samo uz pristupni ključ za taj jedan korak. Traži se u web-konzoli, i na kartici asistenta, a `rdc --proxy` ispisuje poveznicu na stranicu za odobrenje. Povezani AI ne mijenja nijedan izvornik.

## Povezano

- [Sigurnosni model](/hr/docs/security-model)
- [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety)
- [Sigurnosni model: konzola, strojevi i preglednik](/hr/docs/security-model-console)
