---
title: Model zabezpečení
description: Kdo co vidí v úložišti konfigurací, jaký rozsah mají klíče, jak se schvalují nebezpečné příkazy a co lze obnovit.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: cs
sourceHash: "3b5fc7f8d9da3501"
---

# Model zabezpečení

Tato stránka uvádí, co úložiště konfigurací chrání, který klíč co otevírá, jak se schvalují nebezpečné příkazy a co lze obnovit. Nastavení popisuje stránka [Úložiště konfigurací](/cs/docs/config-storage), relace a tokeny stránka [Zabezpečení účtu a API](/cs/docs/account-security).

## Pravidlo

Konfigurace všech týmů šifruje jeden klíč organizace, nebo má každý tým vlastní klíč, když je zapnutá [izolace týmů](/cs/docs/config-storage#team-isolation). Server uchovává jen šifrovaný text. Nikdy nemá žádný z těchto klíčů, odemykací tajný údaj člena ani soukromý klíč člena, takže konfiguraci nedokáže dešifrovat. Hostovaná příkazová služba během práce otevírá ve své operační paměti části konfigurace. U AI chatu je to celá konfigurace, ale z klíčů poskytovatelů AI jen ten, který se právě používá. [Co otevírá a na jak dlouho](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Kdo co vidí

![Hierarchie klíčů](/img/security-key-hierarchy.svg)

![Kdo vidí obsah konfigurace](/img/security-who-can-see.svg)

| Útočník má | Vidí obsah konfigurace | Proč |
|---|---|---|
| Jen kopii databáze | Ne | Data konfigurací se v databázi neukládají |
| Databázi a objektové úložiště | Ne | Vlastní vrstvy serveru bez odemykacího klíče člena nestačí |
| Úplně kompromitovaný server | Z uložených dat ne | Na serveru není klíč organizace, odemykací tajný údaj ani soukromý klíč. Server, který podává změněnou webovou aplikaci, může klíč použít, dokud je konfigurace odemčená ([Čemu žádný návrh nezabrání](/cs/docs/security-model-console#what-no-design-can-stop)) |
| Zařízení odebraného člena | To, co už bylo staženo | Příští změna klíče mu nedá nic |
| Uniklý přihlašovací údaj agenta | Nanejvýš jednu konfiguraci, jako daný uživatel | Viz [Model zabezpečení: agenti a pravidla](/cs/docs/security-model-agents) |

Server dál vidí metadata (ID konfigurací, týmy, verze, časové značky, velikosti) a může požadavky odmítnout nebo zdržet a konfigurace odstranit. Každý uložený blob je svázán se svým úložištěm, konfigurací, týmem a verzí, takže ho server nemůže nepozorovaně vyměnit ani upravit, a CLI odmítne verzi starší, než jakou už vidělo.

## Rozsah klíčů

![Rozsah klíčů](/img/security-key-scope.svg)

- Ve výchozím stavu má organizace jedno úložiště konfigurací a jeden klíč organizace. Týmy pak odděluje řízení přístupu na straně serveru, ne samostatné klíče. S [izolací týmů](/cs/docs/config-storage#team-isolation) má každý tým vlastní úložiště a klíč.
- Každý člen má osobní klíč, který dává přístup ke klíči organizace, a otevírá ho kterýkoli ze způsobů odemknutí daného člena, tedy odemykací klíč nebo obnovovací kód.
- Každá konfigurace má vlastní klíč obsahu, takže oprávnění k jedné konfiguraci neotevře žádnou jinou.
- Tajný klíč stroje připojí jeden stroj bez obsluhy a jedná jako člen, který ho vytvořil.

## Schvalování a přístupové klíče

Každý nebezpečný příkaz vyžaduje jedno potvrzení schvalovacím klíčem a organizace může povolit časově omezené výjimky. Role a režimy popisuje stránka [Model zabezpečení: schvalování, změna klíče a obnova](/cs/docs/security-model-approvals). Každý člen uchovává obnovovací kód. Doporučuje se samostatný schvalovací klíč na jiném zařízení.

## Pravidla

Pravidla organizace, zúžená pravidly týmu, tvoří strop toho, co smí agent dělat. Ukládají se zašifrovaná, takže je server nemůže číst. Zapisovat je smějí jen vlastníci a správci (a správci týmu pro svůj tým), a to s 2FA, relací se zvýšeným oprávněním a schválením. Podrobnosti najdete na stránce [Model zabezpečení: agenti a pravidla](/cs/docs/security-model-agents#policy).

## Agenti a vzdálené MCP

Adresa URL vzdáleného MCP jmenuje oprávnění a žádný klíč nenese. Přihlašovací údaj se posílá v hlavičce a přihlašovací údaj v URL je odmítnut. Oprávnění ve výchozím nastavení vyprší po 7 dnech. Uniklý přihlašovací údaj jedná jako daný uživatel nad touto jedinou konfigurací, dokud oprávnění nevyprší nebo není odvoláno. Podrobnosti najdete na stránce [Model zabezpečení: agenti a pravidla](/cs/docs/security-model-agents#agents-and-remote-mcp).

## Změna klíče

Změna klíče organizace přešifruje každou konfiguraci a odebraní členové nedostanou nic ([podrobnosti](/cs/docs/security-model-approvals#key-change)).

## Co lze obnovit

Ztracené zařízení nebo ztracený odemykací klíč lze obnovit pomocí obnovovací sady. Člena, který ztratí vše, přidá znovu vlastník nebo správce. Pokud vše ztratí poslední držitel klíče, obnovit nelze nic. Viz [obnova](/cs/docs/security-model-approvals#what-is-recoverable).

## Související

- [Model zabezpečení: agenti a pravidla](/cs/docs/security-model-agents)
- [Model zabezpečení: schvalování, změna klíče a obnova](/cs/docs/security-model-approvals)
- [Model zabezpečení: konzole, stroje a prohlížeč](/cs/docs/security-model-console)
- [Úložiště konfigurací](/cs/docs/config-storage)
- [Zabezpečení účtu a API](/cs/docs/account-security)
