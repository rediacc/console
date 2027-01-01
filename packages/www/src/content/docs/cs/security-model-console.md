---
title: "Model zabezpečení: konzole, stroje a prohlížeč"
description: "Jak příkazová služba, propustky ke strojům a prohlížeč chrání tajné údaje a čemu žádný návrh nezabrání."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: cs
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Model zabezpečení: konzole, stroje a prohlížeč

Tato stránka popisuje, co chrání příkaz spuštěný z webové konzole, jak se lidé dostávají ke strojům a co hlídá prohlížeč. Širší model popisuje stránka [Model zabezpečení](/cs/docs/security-model).

## Příkazová služba

Příkazová služba spouští příkazy pro [webovou konzoli](/cs/docs/web-console) ([Proxy a vykonavatel](/cs/docs/proxy-and-executor)).

- Než prohlížeč pro službu cokoli zapečetí, ověří její podepsaný klíč, který je pevně uvedený ve webové aplikaci a v CLI.
- To, co prohlížeč zapečetí, je vázáno na relaci, organizaci a cíl.
- Relace končí po 30 minutách nečinnosti a nejpozději po 8 hodinách.
- Každý příkaz a jeho výstup putují mezi prohlížečem a příkazovou službou zapečetěné, takže server účtů mezi nimi přenáší jen šifrovaný text.
- [Následující oddíl](#what-the-hosted-command-service-opens-and-for-how-long) říká, co hostovaná příkazová služba otevírá.
- Stroj bez zaznamenané identity hostitele je odmítnut, dokud ji správce jednou nezaznamená: nejprve naskenuje, pak potvrdí.

## Co hostovaná příkazová služba otevírá a na jak dlouho

Konfigurace je uložená zašifrovaná, v oddělených částech. Prohlížeč nebo `rdc` předá hostované příkazové službě klíče těch částí, které daná práce otevírá, zapečetěné pro tuto službu. Služba tyto části otevře ve své operační paměti. Dokud jsou otevřené, jsou uvnitř služby čitelné. Hostovaná příkazová služba nikdy nedostává klíč organizace.

| Práce | Co služba otevírá | Do kdy |
|---|---|---|
| Příkaz nad strojem nebo repozitářem | Daný stroj nebo repozitář a to, na čem závisí, včetně přihlašovacích a tajných údajů repozitářů, které k nim patří. Vždy také základní části: záznam účtu, výchozí nastavení, klíč SSH konfigurace, nastavení infrastruktury a stavovou část (ID sítí a může obsahovat data certifikátů) a seznam kopií, které rdc nechal na strojích | Příkaz skončil a skončila i každá úloha, jejíž průběh sleduje |
| Příkaz, který nejmenuje žádný stroj ani repozitář, například `repo list` přes všechny stroje | Všechny stroje, všechny repozitáře s jejich tajnými údaji, datová úložiště, clustery, plány zálohování, tokeny poskytovatelů cloudu a základní části. Ne token DNS Cloudflare a ne klíče poskytovatelů AI | Totéž |
| Příkaz nad samotnou konfigurací, například `config show` nebo `config set` | Celou konfiguraci včetně klíčů všech poskytovatelů AI. Několik z těchto příkazů otevírá méně. `backup store key set` a `backup store key remove` otevírají jen klíč úložiště, které jmenují | Totéž |
| AI chat | Celou konfiguraci, nad kterou chat běží: klíče SSH, přihlašovací a tajné údaje všech repozitářů, tokeny poskytovatelů cloudu a token DNS Cloudflare. Záznam o smazaných repozitářích zůstává v prohlížeči. Zůstávají tam i klíče, kterými lze mazat ve vlastních úložištích záloh zákazníka. Z klíčů poskytovatelů AI jen ten, který se právě používá, a žádný u modelu, který poskytuje Rediacc | Skončila odpověď a skončila i každá úloha a každý úkol na pozadí, které spustila |
| Test, seznam modelů a hlasový vstup poskytovatele AI | Jen tohoto poskytovatele: jeho klíč, adresu a nastavení | Skončila odpověď |
| Naplánovaný běh, časové okno bez dohledu nebo klíč stroje | Schválené stroje a repozitáře a základní části. Žádné tokeny poskytovatelů cloudu ani klíče poskytovatelů AI | Běh skončil. Běžící úkol může po skončení okna pokračovat, pokud to zvolí osoba, která okno otevřela, nikdy však po vypršení schválení |
| AI připojená přes vzdálené MCP | Stroje a repozitáře z oprávnění s jejich tajnými údaji (všechny, pokud oprávnění nestanoví žádné omezení) a základní části. Žádné tokeny poskytovatelů cloudu ani klíče poskytovatelů AI | Oprávnění skončilo, nahradila ho novější verze, nebo se služba uspala. Mezi voláními zůstávají části otevřené |
| Vlastní (self-hosted) příkazová služba, nebo `rdc` bez `--proxy` | Hostovaná příkazová služba se nepoužívá a nic neotevírá. Rediacc nedostává žádné čitelné klíče ani tajné údaje z konfigurace | Netýká se |

- Některé příkazy otevírají víc než stroj, datové úložiště nebo cluster, který jmenují, protože ho porovnávají se zbytkem konfigurace:
  - Všechny repozitáře s jejich tajnými údaji: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Smazané repozitáře, které se ještě uchovávají: `machine prune`, `repo deleted list`, `repo delete --purge-backups` a `repo undelete`, který jeden z nich vrátí zpět
  - Všechny stroje: `cluster create`, `cluster scale`, `cluster destroy`
  - Všechna datová úložiště: `datastore delete`, `config reconcile`, `cluster destroy`
  - Token DNS Cloudflare: `cluster create`, `cluster destroy`, `machine infra push`
- Služba dostává také klíče, které otevírají pravidla konfigurace a organizace, a klíč, který kontroluje, který krok byl schválen. Žádný z nich neotevírá jinou část konfigurace.
- Služba nedrží žádný klíč, kterým by bylo možné uložit konfiguraci. Každou změnu vrátí a prohlížeč nebo `rdc` ji zkontroluje a uloží. Změna přes vzdálené MCP čeká zapečetěná, dokud ji někdo neschválí v prohlížeči.
- Repozitář vytvořený přes hostovanou příkazovou službu dostane svůj klíč tam; služba ho vrátí zapečetěný a neukládá žádnou kopii.
- AI chat, který čeká na schválení, nedrží nic, pokud ještě neběží úloha, kterou spustil. Úkol na pozadí, který čeká, drží konfiguraci, dokud neskončí.
- Chat týmu neotevírá sdílenou konfiguraci organizace, s výjimkou jediného poskytovatele AI z ní, kterého chat používá.
- Po době uvedené v tabulce už otevřené části nic nepoužívá. Paměť se v tom okamžiku nepřepisuje.
- Některé příkazy během připojování zapíšou jeden klíč SSH do dočasného souboru a poté tento soubor smažou.
- Žádný kontejner neslouží dvěma organizacím.
- Schválení naplánovaného běhu leží zapečetěné na serveru účtů, dokud nevyprší.
- S volbou `--proxy` pracuje `rdc` přes příkazovou službu, na kterou je nasměrované, ať hostovanou, nebo vlastní (self-hosted).

Tento oddíl se týká konfigurace. Které chaty, výsledky příkazů a zprávy o aktivitě Rediacc zpracovává, uvádějí [zásady ochrany osobních údajů](/cs/privacy-policy).

## Přístup ke strojům

Lidé se ke strojům dostávají pomocí krátkodobých propustek: certifikátů SSH platných přibližně 8 hodin, vydaných autoritou, kterou drží správci. Odebraný člen ztratí přístup ke strojům po vypršení propustky, nebo okamžitě pomocí nouzového odpojení.

## V prohlížeči

- Klíč organizace zůstává uvnitř jednoho workeru na pozadí a nelze ho exportovat.
- Stránky tajné údaje skrývají a odkryjí vždy jen jednu hodnotu, a to na 2 minuty.
- Přísná pravidla zabezpečení obsahu (CSP) povolují skripty jen z vlastního původu webové aplikace.

## Čemu žádný návrh nezabrání

- Vývojářským nástrojům ve vlastním odemčeném prohlížeči uživatele.
- Skriptu spuštěnému na stránce, dokud je odemčená.
- Škodlivé webové aplikaci podávané nedůvěryhodným serverem.
- Rozšířením prohlížeče s přístupem ke stránce.

## Související

- [Model zabezpečení](/cs/docs/security-model)
- [Webová konzole](/cs/docs/web-console)
- [Proxy a vykonavatel](/cs/docs/proxy-and-executor)
