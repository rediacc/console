---
title: "Model zabezpečení: schvalování, změna klíče a obnova"
description: "Proč některé příkazy chtějí potvrzení přístupovým klíčem, jak je povolit až na 8 hodin, co udělá změna klíče a co lze obnovit."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: cs
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Model zabezpečení: schvalování, změna klíče a obnova

Tato stránka popisuje přístupové klíče, které odemykají a schvalují, režimy schvalování nebezpečných příkazů, změnu klíče a obnovu. Širší model popisuje stránka [Model zabezpečení](/cs/docs/security-model).

## Role přístupových klíčů

| Role | Přístupový klíč | Účel |
|---|---|---|
| Odemykací klíč | Přístupový klíč s PRF: bezpečnostní klíč, telefon, iCloud Keychain, Správce hesel Google, 1Password | Otevírá konfiguraci |
| Schvalovací klíč | Libovolný přístupový klíč, včetně Bitwarden | Podepisuje schválení; konfiguraci nikdy neotevírá |

Ve výchozím nastavení zastává obě úlohy jeden přístupový klíč, pokud umí odemykat. Člen nebo organizace mohou vyžadovat samostatný schvalovací klíč. Každý člen uchovává obnovovací kód. Doporučuje se samostatný schvalovací klíč na jiném zařízení.

## Schvalování

- **Bezpečný režim (výchozí).** Jedno potvrzení na každý nebezpečný příkaz. Každé schválení podepisuje právě tento příkaz a platí jednou.
- **Nebezpečně povolit.** Povoluje ho organizace (ve výchozím stavu je vypnuto). Člen si ho zapne na 15 minut až 8 hodin. V té době se nebezpečné příkazy spouštějí bez potvrzení, kromě výjimek uvedených níže. Po dobu zapnutí se zobrazuje banner a skončí, když se konfigurace zamkne.
- **Čeho se to netýká.** Grand repozitáře a odstraňování celých repozitářů vyžadují potvrzení i při zapnutém režimu Nebezpečně povolit a tento režim se nevztahuje na příkazy, které navrhne AI. AI se před některými kroky člena zeptá a jiné kroky mohou proběhnout bez dotazu.
- **Plánované rutiny.** Bezpečnostní kontroly, zálohy a kontroly stavu provádějí jen typy oprav, které správce předem schválil, a to na schválených strojích a repozitářích. Všechno ostatní čeká na člověka.

## Které příkazy vyžadují přístupový klíč

Ve webové konzoli vyžadují přístupový klíč tyto příkazy. Každý jiný příkaz se spustí bez něj. Náhled (`--dry-run`, nebo příkaz, který jen zobrazuje náhled, dokud nedostane `--apply`) nic nemění a přístupový klíč nepotřebuje.

| Oblast | Příkazy |
|---|---|
| Repozitáře | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Zálohy | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Stroje | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Clustery a datová úložiště | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfigurace a trezor | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Ostatní | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Některé příkazy ho vyžadují jen v určitých případech:

- **U původního repozitáře, ne u kopie:** `repo merge` a `repo pull`.
- **S přepínačem, který koupí stroj:** `repo push --provision` a `repo migrate --provision`.
- **S přepínačem, který zahodí data:** `ops up --discard-snapshots` a `ops up --discard-disks`.
- **S přepínačem, který příkazu pro stroj dovolí udělat víc:** `machine repair --with-backup`, `machine repair --window-override` a `machine restart-services --include-docker`.
- **S heslem pro první přihlášení ke stroji:** `machine add --password`.

Seznam říká, jak se příkaz potvrzuje, a ne že každý příkaz lze spustit ve webové konzoli.

### rdc v terminálu

Organizace může nastavit, aby `rdc` vyžadoval přístupový klíč i v terminálu. Slouží k tomu přepínač **Vyžadovat přístupový klíč v terminálu** na stránce Zabezpečení organizace. Organizace vytvořené od verze 5.0.0 ho mají od začátku zapnutý a starší ho mají od začátku vypnutý. Vlastník nebo správce ho zapíná po potvrzení své totožnosti a vypíná přístupovým klíčem.

Když je přepínač zapnutý:

- `rdc` vyžaduje přístupový klíč u stejných příkazů jako webová konzole a také tehdy, když příkaz zobrazuje tajný údaj (`--reveal`) nebo připojuje konfiguraci pomocí tajného klíče stroje (`vault enable --machine-secret`).
- `rdc` vypíše odkaz a kontrolní kód. Otevřete odkaz v prohlížeči nebo v telefonu, porovnejte kód a potvrďte přístupovým klíčem. Potom příkaz pokračuje.
- Přístupový klíč vyžaduje jen konfigurace z trezoru. Konfigurace, která je pouze souborem v počítači, ho nevyžaduje nikdy.
- Skript, naplánovaná úloha a počítač připojený pomocí tajného klíče stroje tyto příkazy spustit nemohou, protože tam není nikdo, kdo by odpověděl. `rdc` hned skončí s chybou. Jedinou cestou je pro ně vypnout přepínač pro celou organizaci.
- Člověk bez přístupového klíče dostane hned chybu. Přidá si přístupový klíč na stránce Trezor a spustí příkaz znovu. Kdo je jediným vlastníkem organizace a nemá přístupový klíč, udělá nejprve totéž, a to i kvůli vypnutí přepínače.

Přepínač chrání před omyly. Nezastaví někoho, kdo má ukradené zařízení: `rdc` ve verzi starší než 5.0.0 se neptá a někým upravená verze může dotaz vynechat. Chraňte zařízení šifrováním disku a zámkem obrazovky a ztracené zařízení hned odeberte.

## Změna klíče

Změna klíče organizace má čtyři účinky:

1. Nový klíč dostane každý současný člen, jehož kód správce porovnal.
2. Každá konfigurace a její historie se přešifrují novým klíčem.
3. Vlastní tajný klíč serveru se nahradí.
4. Odebraní členové nedostanou nic.

Dva kódy se porovnávají po telefonu nebo osobně: správce zadá kód každého člena a každý člen zadá kód trezoru, než se nový klíč použije. Server neukazuje ani jeden z těchto kódů. Organizace může místo toho po změně klíče znovu pozvat všechny členy.

## Co lze obnovit

![Cesty odemknutí a obnovy](/img/security-unlock-recovery.svg)

| Situace | Obnova |
|---|---|
| Ztracený odemykací klíč, samostatný schvalovací klíč po ruce | Odemkněte obnovovací sadou, ztracený klíč odeberte schvalovacím klíčem a pak přidejte nový odemykací klíč |
| Ztracený odemykací klíč, žádný schvalovací klíč | Odemkněte obnovovací sadou a na stránce **Sloty klíčů** nahlaste ztrátu klíče. Odebrat ho lze po 3 až 7 dnech, pak přidejte nový odemykací klíč |
| Ztracená sada | Vygenerujte ji znovu pomocí funkčního odemykacího klíče; starý výtisk přestane platit |
| Ztraceno vše | Vlastník nebo správce člena přidá znovu |
| Poslední držitel klíče ztratí vše | Obnovit nelze, proto vás žádáme o obnovovací sadu a druhého držitele klíče |
| Člen odebrán | Jeho klíče a tokeny zanikají ihned |

Server odmítne odstranění odemykacího klíče, odebrání člena i jeho odchod, pokud by poté zůstali méně než dva držitelé klíče a žádný obnovovací kód.

## Související

- [Model zabezpečení](/cs/docs/security-model)
- [Bezpečnostní upozornění](/cs/docs/security-advisories#approvals)
- [Bezpečnost AI agentů](/cs/docs/ai-agents-safety)
