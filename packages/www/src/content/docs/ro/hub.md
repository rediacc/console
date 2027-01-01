---
title: "Hub"
description: "Dați fiecărui utilizator un mediu de containere autentificat și izolat, cu propriul daemon Docker, pornit la cerere și eliminat când este inactiv, iar spațiul de lucru rămâne."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: ro
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

Hub oferă medii containerizate pentru fiecare utilizator, în spatele unei conectări OAuth2. Utilizatorii deschid un singur URL, se autentifică la orice furnizor OAuth2 și ajung într-un container personal. Containerele pornesc la cerere, fiecare utilizator primește un daemon Docker izolat, iar un container inactiv este eliminat, în timp ce spațiul lui de lucru rămâne.

Hub se configurează în întregime prin etichete pe un singur serviciu din fișierul `docker-compose.yml` al unui depozit. Rulează ca serviciu pe gazdă, instalat pe sistem cu `sudo renet hub install`, o comandă a agentului Rediacc de pe sistem.

## Cum funcționează

1. Un utilizator deschide `code.example.com` sau orice alt prefix configurat.
2. Fără un cookie de sesiune, Hub redirecționează către furnizorul OAuth2.
3. După conectare, Hub găsește containerul utilizatorului. Dacă nu există, creează un daemon Docker dedicat și pornește containerul.
4. Cererile sunt transmise prin proxy către acel container.
5. După expirarea intervalului de inactivitate, containerul este eliminat, iar daemonul utilizatorului se oprește ca să elibereze memorie. Spațiul de lucru și folderul personal rămân. La următoarea vizită se creează un container nou. Fișierele din spațiul de lucru și din folderul personal sunt acolo. Programele care rulau, sesiunile de terminal și tot ce a fost instalat în altă parte în container nu mai sunt.

## Configurarea unui Hub

1. Adăugați serviciul Hub în `docker-compose.yml` din depozit. Eticheta `rediacc.install_as=systemd` îl rulează ca serviciu al gazdei, ceea ce este necesar pentru daemonii fiecărui utilizator:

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

   Fiecare rută are nevoie de propriul router Traefik care trimite către portul Hub, 7112.

2. Puneți setările OAuth2 și `HUB_DOMAIN` în `hub/.env` (consultați [OAuth pentru Hub](/ro/docs/hub-oauth)). Setați tot acolo și `HUB_ALLOWED_GROUPS`, cu grupurile ai căror membri se pot conecta, separate prin virgule: fără această variabilă, Hub refuză orice conectare.
3. Porniți depozitul o dată cu `rdc repo up`. Apoi instalați pe sistem serviciul gazdei, ca root. Rulați comanda în folderul fișierului compose, deoarece de acolo citește setările depozitului:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` preia setările pe care shell-ul le are deja, deoarece `sudo` singur le elimină. Când lipsește o setare fără de care Hub nu poate porni, comanda o numește și nu scrie nimic. Altfel, pornește și Hub.

## Comenzi

| Comandă | Scop |
|---|---|
| `sudo renet hub install <compose-file>` | Creează serviciul pe gazdă pentru serviciile cu `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Elimină serviciul. Directoarele de date ale utilizatorilor se păstrează. |
| `sudo renet hub gc <workspace-dir>` | Elimină directoarele de date abandonate ale utilizatorilor (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Starea tuturor containerelor, în format JSON |
| `sudo renet hub stop <username>` | Oprește containerul unui utilizator |
| `sudo renet hub signout <username>` | Încheie imediat conectarea unui utilizator. `--all` în locul numelui de utilizator încheie toate conectările. |

## Opțiuni de pornire

| Opțiune | Implicit | Semnificație |
|---|---|---|
| `--idle-timeout` | `30m` | Elimină containerele inactive mai mult de atât. Spațiul lor de lucru și folderul personal rămân. |
| `--max-containers` | `30` | Numărul maxim de containere simultane |
| `--checkpoint` | off | Nu are niciun efect în această versiune: un container inactiv este eliminat, iar spațiul lui de lucru rămâne |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Imaginea folosită când nicio etichetă nu stabilește una |
| `--port` | `7112` | Portul pe care ascultă Hub |

## Pagini conexe

- [Configurarea Hub](/ro/docs/hub-configuration): șabloane, limite, hookuri și moduri
- [OAuth pentru Hub](/ro/docs/hub-oauth): configurarea furnizorului
- [Operarea Hub](/ro/docs/hub-operations): tablou de bord, jurnal de audit și curățare
- [Rețea](/ro/docs/networking)
- [Medii de dezvoltare](/ro/docs/development-environments)
