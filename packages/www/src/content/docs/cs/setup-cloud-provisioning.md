---
title: "Zřizování serverů v cloudu"
description: "Vytvářejte a rušte servery u poskytovatele cloudu z CLI rdc, včetně zřízení a konfigurace proxy."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: cs
sourceHash: "c11ae943b94e8040"
---

# Zřizování serverů v cloudu

Server nemusíte vytvářet ručně. Jednou zaregistrujte poskytovatele cloudu a `rdc machine provision` vytvoří virtuální stroj, zaregistruje ho a zřídí. Zřizování běží přes [OpenTofu](https://opentofu.org/), které musí být nainstalované na pracovní stanici.

## Příprava

1. Nainstalujte OpenTofu z [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Zaregistrujte v konfiguraci klíč SSH, aby mu nové servery důvěřovaly:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Exportujte API token poskytovatele do proměnné prostředí. Token se nikdy nepředává na příkazovém řádku.

## Přidání poskytovatele

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Volba | Popis |
|--------|-------------|
| `--provider <source>` | Známý poskytovatel, například `linode/linode` nebo `hetznercloud/hcloud`. Otestovaných je jen několik. Nastavení pro AWS, Azure a Google Cloud zatím otestovaná nejsou |
| `--source <source>` | Zdroj OpenTofu vlastního poskytovatele, s `--resource`, `--ipv4-output` a `--ssh-key-attr` pro jeho namapování |
| `--token-env <var>` | Proměnná prostředí, která obsahuje API token |
| `--region <region>`, `--type <type>`, `--image <image>` | Výchozí hodnoty pro nové stroje |
| `--ssh-user <user>` | Uživatel SSH, ve výchozím stavu `root` |

Je nutné zadat jednu z voleb `--provider` nebo `--source`. `rdc provider list` zobrazí zaregistrované poskytovatele a `rdc provider remove <name>` jednoho odebere.

## Zřízení stroje

```bash
rdc machine provision prod-2 --provider my-linode
```

Příkaz:

1. Vytvoří virtuální stroj.
2. Počká na SSH.
3. Zaregistruje stroj v konfiguraci.
4. Nainstaluje agenta Rediacc a jeho závislosti.
5. Nakonfiguruje proxy a DNS; základní doménu převezme ze sesterských strojů, pokud není zadáno `--base-domain`.

`--region`, `--type` a `--image` přepisují výchozí hodnoty poskytovatele pro jeden stroj. `--no-infra` přeskočí krok s proxy a DNS a `--debug` vypíše podrobný výstup.

## Zrušení stroje

```bash
rdc machine deprovision prod-2
```

Příkaz virtuální stroj zruší a odebere ho z konfigurace. Vyžádá si potvrzení, pokud není zadáno `--force`, a funguje jen u strojů vytvořených pomocí `machine provision`. `--archive-repos` archivuje v konfiguraci záznamy repozitářů umístěných na stroji; přístupové údaje se uchovají a lze je obnovit.

Příkaz nejprve vypíše repozitáře na stroji. Je odmítnut, i s `--force`, když některý z nich neuvádí aktuální konfigurace nebo když seznam nelze přečíst, protože by se ztratil repozitář jiné konfigurace. Stroj, který už neexistuje nebo neodpovídá, odeberete z konfigurace pomocí `rdc machine remove prod-2`, který nic neničí. Server, který ještě existuje, pak odstraňte u poskytovatele.

## Související

- [Nastavení stroje](/cs/docs/setup) pro servery vytvořené ručně
- [Nastavení veřejného provozu](/cs/docs/setup-infrastructure) pro krok s proxy a DNS
- [Zálohování a obnova](/cs/docs/backup-restore) pro ochranu repozitářů před zrušením stroje
