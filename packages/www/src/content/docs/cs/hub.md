---
title: "Hub"
description: "Dejte každému uživateli izolované kontejnerové prostředí s přihlášením a vlastním démonem Dockeru, které se spouští na vyžádání a při nečinnosti se odstraní, zatímco pracovní prostor zůstane."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: cs
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub

Hub poskytuje každému uživateli vlastní kontejnerové prostředí za přihlášením OAuth2. Uživatel otevře jednu adresu URL, ověří se u libovolného poskytovatele OAuth2 a ocitne se ve svém osobním kontejneru. Kontejnery se spouštějí na vyžádání, každý uživatel má izolovaného démona Dockeru a nečinný kontejner se odstraní, zatímco jeho pracovní prostor zůstane.

Hub se celý konfiguruje pomocí štítků (labels) u jedné služby v `docker-compose.yml` repozitáře. Běží jako služba na hostiteli, kterou na stroj nainstalujete pomocí `sudo renet hub install`, příkazu agenta Rediacc na stroji.

## Jak to funguje

1. Uživatel otevře `code.example.com` nebo jinou nakonfigurovanou předponu.
2. Bez cookie relace ho Hub přesměruje na poskytovatele OAuth2.
3. Po přihlášení Hub vyhledá uživatelův kontejner. Pokud žádný neexistuje, vytvoří vyhrazeného démona Dockeru a kontejner spustí.
4. Požadavky se přeposílají (proxy) do tohoto kontejneru.
5. Po uplynutí limitu nečinnosti se kontejner odstraní a uživatelův démon se zastaví, aby se uvolnila paměť. Pracovní prostor a domovská složka zůstanou. Další návštěva vytvoří nový kontejner. Soubory v pracovním prostoru a v domovské složce tam jsou. Spuštěné programy, relace terminálu a vše, co bylo nainstalováno jinde v kontejneru, tam už nejsou.

## Nastavení Hubu

1. Přidejte službu Hub do `docker-compose.yml` repozitáře. Štítek `rediacc.install_as=systemd` ji spustí jako službu hostitele, což démoni jednotlivých uživatelů vyžadují:

   ```yaml
   services:
     hub:
       env_file:
         - ./hub/.env
       command:
         - hub
         - start
         - --docker-socket=${DOCKER_SOCKET}
         - --network-id=${REDIACC_NETWORK_ID}
         - --base-domain=${HUB_DOMAIN}
         - --workspace-dir=${REDIACC_WORKING_DIR}/devbox/workspaces
         - --idle-timeout=30m
       labels:
         - "rediacc.install_as=systemd"
         - "rediacc.hub.route.code=8080"
         - "rediacc.hub.image=ghcr.io/your-org/devcontainer:latest"
         - "rediacc.hub.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
         - "rediacc.hub.docker=per-user"
         - "traefik.http.routers.hub-code.rule=Host(`code.${HUB_DOMAIN}`)"
         - "traefik.http.routers.hub-code.entrypoints=websecure"
         - "traefik.http.routers.hub-code.tls.certresolver=letsencrypt"
         - "traefik.http.services.hub-code.loadbalancer.server.port=7112"
   ```

   Každá trasa potřebuje vlastní router Traefik, který míří na port Hubu 7112.

2. Nastavení OAuth2 a `HUB_DOMAIN` uložte do `hub/.env` (viz [OAuth v Hubu](/cs/docs/hub-oauth)). Nastavte tam také `HUB_ALLOWED_GROUPS` na skupiny, jejichž členové se smějí přihlásit, oddělené čárkami: bez této proměnné Hub odmítne každé přihlášení.
3. Jednou spusťte repozitář pomocí `rdc repo up`. Potom na stroji jako root nainstalujte službu hostitele. Příkaz spusťte ve složce se souborem compose, protože odtud čte nastavení repozitáře:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` s sebou vezme nastavení, která už shell má, protože samotné `sudo` je zahodí. Když chybí nastavení, bez kterého se Hub nemůže spustit, příkaz uvede jeho název a nic nezapíše. Jinak Hub také spustí.

## Příkazy

| Příkaz | Účel |
|---|---|
| `sudo renet hub install <compose-file>` | Vytvoří službu hostitele pro služby s `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Odstraní službu. Datové adresáře uživatelů zůstanou. |
| `sudo renet hub gc <workspace-dir>` | Odstraní opuštěné datové adresáře uživatelů (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Stav všech kontejnerů ve formátu JSON |
| `sudo renet hub stop <username>` | Zastaví kontejner jednoho uživatele |
| `sudo renet hub signout <username>` | Okamžitě ukončí přihlášení jednoho uživatele. `--all` místo uživatelského jména ukončí všechna přihlášení. |

## Přepínače při spuštění

| Přepínač | Výchozí | Význam |
|---|---|---|
| `--idle-timeout` | `30m` | Odstraní kontejnery nečinné déle než tato doba. Jejich pracovní prostor a domovská složka zůstanou. |
| `--max-containers` | `30` | Maximální počet souběžně běžících kontejnerů |
| `--checkpoint` | vypnuto | V této verzi nemá žádný účinek: nečinný kontejner se odstraní a jeho pracovní prostor zůstane |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Obraz, který se použije, když ho neurčí žádný štítek |
| `--port` | `7112` | Port, na kterém Hub naslouchá |

## Související

- [Konfigurace Hubu](/cs/docs/hub-configuration): šablony, limity, hooky a režimy
- [OAuth v Hubu](/cs/docs/hub-oauth): nastavení poskytovatele
- [Provoz Hubu](/cs/docs/hub-operations): řídicí panel, auditní log a úklid
- [Síť](/cs/docs/networking)
- [Vývojová prostředí](/cs/docs/development-environments)
