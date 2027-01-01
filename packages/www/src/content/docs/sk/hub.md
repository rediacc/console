---
title: "Hub"
description: "Dajte každému používateľovi overené, izolované kontajnerové prostredie s vlastným démonom Docker, spúšťané na požiadanie a pri nečinnosti odstránené, pričom pracovný priestor zostáva."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: sk
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

Hub poskytuje kontajnerové prostredia pre jednotlivých používateľov za prihlásením cez OAuth2. Používatelia otvoria jednu adresu URL, overia sa u ľubovoľného poskytovateľa OAuth2 a dostanú sa do osobného kontajnera. Kontajnery sa spúšťajú na požiadanie, každý používateľ má izolovaného démona Docker a nečinný kontajner sa odstráni, pričom jeho pracovný priestor zostáva.

Hub sa konfiguruje výlučne štítkami na jednej službe v súbore `docker-compose.yml` repozitára. Beží ako služba na hostiteľovi a na stroj sa inštaluje príkazom `sudo renet hub install`, čo je príkaz agenta Rediacc na stroji.

## Ako to funguje

1. Používateľ otvorí `code.example.com` alebo iný nakonfigurovaný prefix.
2. Ak nemá cookie relácie, Hub ho presmeruje k poskytovateľovi OAuth2.
3. Po prihlásení Hub vyhľadá kontajner používateľa. Ak žiadny neexistuje, vytvorí vyhradeného démona Docker a spustí kontajner.
4. Požiadavky sa cez proxy posielajú do tohto kontajnera.
5. Po uplynutí časového limitu nečinnosti sa kontajner odstráni a démon používateľa sa zastaví, aby uvoľnil pamäť. Pracovný priestor a domovský priečinok zostávajú. Ďalšia návšteva vytvorí nový kontajner. Súbory v pracovnom priestore a v domovskom priečinku sú na mieste. Spustené programy, relácie terminálu a všetko, čo bolo nainštalované inde v kontajneri, tam už nie sú.

## Nastavenie Hubu

1. Pridajte službu Hubu do súboru `docker-compose.yml` repozitára. Štítok `rediacc.install_as=systemd` ju spustí ako službu hostiteľa, čo démoni jednotlivých používateľov vyžadujú:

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

   Každá trasa potrebuje vlastný router Traefik, ktorý smeruje na port Hubu, 7112.

2. Nastavenia OAuth2 a `HUB_DOMAIN` uložte do `hub/.env` (pozrite si [OAuth v Hube](/sk/docs/hub-oauth)). V premennej `HUB_ALLOWED_GROUPS` tam uveďte aj skupiny, ktorých členovia sa môžu prihlásiť, oddelené čiarkami: bez toho Hub odmietne každé prihlásenie.
3. Repozitár raz spustite príkazom `rdc repo up`. Potom na stroji ako root nainštalujte službu hostiteľa. Príkaz spustite v priečinku so súborom compose, pretože odtiaľ číta nastavenia repozitára:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` vezme so sebou nastavenia, ktoré už shell má, pretože samotné `sudo` ich zahodí. Keď chýba nastavenie, bez ktorého sa Hub nemôže spustiť, príkaz uvedie jeho názov a nič nezapíše. Inak Hub aj spustí.

## Príkazy

| Príkaz | Účel |
|---|---|
| `sudo renet hub install <compose-file>` | Vytvorí službu hostiteľa pre služby s `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Odstráni službu. Dátové priečinky používateľov zostanú. |
| `sudo renet hub gc <workspace-dir>` | Odstráni opustené dátové priečinky používateľov (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Stav všetkých kontajnerov vo formáte JSON |
| `sudo renet hub stop <username>` | Zastaví kontajner jedného používateľa |
| `sudo renet hub signout <username>` | Okamžite ukončí prihlásenie jedného používateľa. `--all` namiesto mena používateľa ukončí všetky prihlásenia. |

## Prepínače pri spustení

| Prepínač | Predvolene | Význam |
|---|---|---|
| `--idle-timeout` | `30m` | Kontajnery nečinné dlhšie sa odstránia. Ich pracovný priestor a domovský priečinok zostávajú. |
| `--max-containers` | `30` | Najvyšší počet súčasne bežiacich kontajnerov |
| `--checkpoint` | vypnuté | V tejto verzii nemá žiadny účinok: nečinný kontajner sa odstráni a jeho pracovný priestor zostáva |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Obraz, ktorý sa použije, ak ho neurčuje žiadny štítok |
| `--port` | `7112` | Port, na ktorom Hub počúva |

## Súvisiace

- [Konfigurácia Hubu](/sk/docs/hub-configuration): šablóny, limity, hooky a režimy
- [OAuth v Hube](/sk/docs/hub-oauth): nastavenie poskytovateľa
- [Prevádzka Hubu](/sk/docs/hub-operations): prehľad, auditný záznam a čistenie
- [Sieť](/sk/docs/networking)
- [Vývojové prostredia pripravené za pár sekúnd](/sk/docs/development-environments)
