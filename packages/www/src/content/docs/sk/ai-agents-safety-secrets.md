---
title: Tajomstvá, maskovanie a forky pre AI agentov
description: Ako podmienka --current, zástupné hodnoty pri maskovaní a tajomstvá jednotlivých repozitárov bránia AI agentovi čítať alebo nahradiť prihlasovacie údaje a čo fork stále zdedí.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: sk
sourceHash: "3b6944cdcea76b02"
---

Citlivé zmeny sa riadia pravidlom `passwd(1)`: ak chcete zmeniť tajomstvo, preukážte, že poznáte aktuálnu hodnotu. Ľudia aj agenti prechádzajú tou istou bránou a nedá sa obísť ani z klávesnice. Tajomstvá sa maskujú aj pri čítaní, takže agent môže hodnotu sledovať bez toho, aby ju videl.

## Podmienka `--current`

1. Volajúci odovzdá aktuálnu hodnotu v čitateľnej podobe cez `--current -`, teda cez stdin.
2. CLI ju zahašuje a porovná haš s odtlačkom uloženej hodnoty.
3. Pri zhode sa zmena zapíše. Pri nezhode sa odmietne a zaznamená v audite.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` číta hodnotu zo stdin, takže sa nedostane do histórie shellu ani do zoznamu procesov. Jedno volanie prečíta jednu hodnotu, preto sa najprv odstráni stará a `--current null` potom hovorí, že žiadna nie je. Pre tajomstvo jednotlivého repozitára sú to tieto dva príkazy: `rdc repo secret unset <repo> --key <KEY> --current -` a `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Agent, ktorý starú hodnotu nikdy nemal, cez bránu neprejde. Brána blokuje tichú výmenu, blokuje zisťovanie čitateľnej hodnoty skúšaním (odpoveď s odtlačkom žiadnu neobsahuje) a zachytí nastavenie testovacej hodnoty z produkčného shellu.

Na výmenu bez starej hodnoty spustí človek v interaktívnom termináli `rdc config field rotate --pointer <pointer> --new -` alebo pridá `--rotate-secret` k `rdc repo secret set`. Agenti a skripty bez terminálu stále potrebujú `--current`.

Zoznam polí, s ktorými musí volajúci zaobchádzať ako s citlivými, zobrazí `rdc config field list --sensitive --output json`. Vráti každú šablónu ukazovateľa a jej druh (`secret`, `credential`, `pii` alebo `identifier`).

### Rady k ďalšiemu kroku

Nesplnená podmienka vráti v obálke JSON objekt `errors[].next`. Agent odovzdá človeku `next.options[].run` doslovne a nevymýšľa vlastný príkaz. Možnosť s výmenou spúšťa človek a agentovi sa odmietne. Štruktúru polí nájdete v časti [Výstup JSON](/sk/docs/ai-agents-json-output#structured-next-action-hints).

## Maskovanie

Čítania ako `config show`, `config field get` a `config edit --dump --redacted` vracajú namiesto hodnôt tajných polí zástupné hodnoty:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

Prípona s 8 znakmi je krátky odtlačok. Rozlíši dve hodnoty a nedá sa z neho získať pôvodná hodnota. `--reveal` funguje iba pre človeka v interaktívnom termináli. Agentom sa odmietne a každé povolenie aj odmietnutie sa zaznamená v audite.

Aj [chat vo webovom portáli](/sk/docs/ai-console) maskuje tajomstvá vo výstupe nástrojov skôr, ako ho model prečíta. Filter pozná presné hodnoty tajomstiev, ktoré konverzácia otvorila (polia konfigurácie druhu `secret` alebo `credential` a zaregistrované tajomstvá repozitárov), rozšírené na ich bežné zápisy, a maskuje aj hodnoty, ktoré zodpovedajú známym vzorom tajomstiev, napríklad dvojice kľúč a hodnota, prepínače príkazového riadka a prihlasovacie údaje v URL. Model namiesto každej hodnoty číta zástupný text.

Druhá kontrola prehľadá celú odchádzajúcu výzvu na známe hodnoty. Hodnota, ktorá prekĺzla prvým maskovaním, sa nahradí tu a udalosť sa započíta ako `secret_redacted_late`.

Človek, ktorý číta chat, stále vidí skutočný výstup. Každá maskovaná hodnota sa zobrazí ako značka s textom „Skryté pred AI: “, za ktorým nasleduje označenie tajomstva. Kliknutím na značku sa na tom mieste zobrazí hodnota. Pochádza z kópie výstupu, ktorú stránka už má, a na jej získanie sa neposiela žiadna požiadavka.

Chat sám uvádza hranicu: známe tajomstvá sú pred AI skryté, no nie je to sľub, že skryté je každé tajomstvo. Tajomstvo, pre ktoré filter nemá hodnotu ani vzor, sa k modelu dostane ako čitateľný text, preto prihlasovacie údaje podľa možností nepatria do súborov ani do výstupu príkazov ([tajomstvá jednotlivých repozitárov](/sk/docs/repositories-secrets)). Tajomstvá s menej ako šiestimi znakmi sa nie vždy maskujú.

## Čo Rediacc neizoluje

Fork sa začína ako presná kópia nadradeného repozitára. Kód, údaje a súbory `.env` sú vo forku rovnaké. Dlhodobý prihlasovací údaj k službe tretej strany (platobný kľúč, prístupový kľúč do cloudu) uložený v repozitári preto môže prečítať agent, ktorý pracuje vo forku, a služba tretej strany nerozlíši fork od produkcie.

| Hranica | Zodpovedá |
|---|---|
| Údaje repozitára, rozsah prístupu, poistky agentov, auditný záznam, vkladanie tajomstiev pri nasadení | Rediacc |
| Kód aplikácie, ktorý používa tajomstvá, a prihlasovacie údaje vložené priamo do obrazu | Vývojár repozitára |

Vstavanou ochranou sú [tajomstvá jednotlivých repozitárov](/sk/docs/repositories-secrets). Sú uložené mimo disku repozitára a do forku sa nekopírujú, takže fork sa spustí s prázdnou mapou tajomstiev. Chráni ich tá istá brána `--current`. Súbor compose v jednom repozitári sa nemôže odkazovať na tajomstvá iného repozitára.

Zostávajúce medzery uzavrú dva postupy:

1. Produkčné prihlasovacie údaje neukladajte do vlastných súborov repozitára. Súbor `.env` uložený do obrazu alebo údaj zapísaný do zväzku počas `up()` sa skopíruje do každého forku. Existujúce presuňte do tajomstiev repozitára.
2. Kde to aplikácia dovoľuje, obmedzte odchádzajúcu sieť forku. Nový fork dostane politiku `registry`: samotný fork sa nedostane k ničomu vonku a iba jeho démon Docker sťahuje obrazy. Samotný fork aj tak môže prekladať mená cez menné servery svojho stroja; `none` ukončí aj to. `rdc repo policy set <fork> --egress` ju zúži na `none` alebo rozšíri na zoznam hostiteľov ([Odchádzajúca sieť forku](/sk/docs/repositories-limits#fork-egress)).

## Súvisiace

- [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety)
- [Auditný záznam akcií AI agentov](/sk/docs/ai-agents-safety-audit)
- [Úložisko konfigurácií](/sk/docs/config-storage)
