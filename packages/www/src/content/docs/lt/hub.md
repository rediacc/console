---
title: "Hub"
description: "Suteikite kiekvienam naudotojui autentifikuotą, izoliuotą konteinerio aplinką su atskiru Docker demonu, paleidžiamą pagal poreikį ir neveiklumo metu pašalinamą, o darbo aplinka išlieka."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: lt
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

Hub teikia kiekvienam naudotojui atskirą konteinerio aplinką, apsaugotą OAuth2 prisijungimu. Naudotojai atveria vieną URL, autentifikuojasi pas bet kurį OAuth2 teikėją ir patenka į asmeninį konteinerį. Konteineriai paleidžiami pagal poreikį, kiekvienas naudotojas gauna izoliuotą Docker demoną, o neveiklus konteineris pašalinamas, bet jo darbo aplinka išlieka.

Hub konfigūruojamas vien žymomis (label) prie vienos paslaugos saugyklos faile `docker-compose.yml`. Jis veikia kaip paslauga serveryje ir įdiegiamas įrenginyje su `sudo renet hub install`; tai įrenginyje veikiančio Rediacc agento komanda.

## Kaip tai veikia

1. Naudotojas atveria `code.example.com` arba kitą sukonfigūruotą priešdėlį.
2. Jei seanso slapuko nėra, Hub nukreipia pas OAuth2 teikėją.
3. Po prisijungimo Hub randa naudotojo konteinerį. Jei jo nėra, sukuria atskirą Docker demoną ir paleidžia konteinerį.
4. Užklausos persiunčiamos į tą konteinerį.
5. Praėjus neveiklumo laikui, konteineris pašalinamas, o naudotojo Docker demonas sustabdomas, kad atsilaisvintų atmintis. Darbo aplinka ir namų aplankas išlieka. Kitą kartą apsilankius sukuriamas naujas konteineris. Darbo aplinkoje ir namų aplanke esantys failai yra vietoje. Veikusių programų, terminalo seansų ir visko, kas įdiegta kitur konteineryje, nebėra.

## Hub sąranka

1. Pridėkite Hub paslaugą į saugyklos `docker-compose.yml`. Žyma `rediacc.install_as=systemd` paleidžia ją kaip serverio paslaugą, o to reikia atskiriems naudotojų Docker demonams:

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

   Kiekvienam maršrutui reikia atskiro Traefik maršrutizatoriaus, nukreipto į Hub prievadą 7112.

2. OAuth2 nustatymus ir `HUB_DOMAIN` įrašykite į `hub/.env` (žr. [Hub OAuth](/lt/docs/hub-oauth)). Ten pat, kintamajame `HUB_ALLOWED_GROUPS`, nurodykite grupes, kurių nariai gali prisijungti, atskirtas kableliais: jei jų nenurodysite, Hub atmes kiekvieną prisijungimą.
3. Vieną kartą paleiskite saugyklą su `rdc repo up`. Tada įrenginyje root teisėmis įdiekite serverio paslaugą. Komandą vykdykite compose failo aplanke, nes iš ten ji skaito saugyklos nustatymus:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` perduoda nustatymus, kuriuos apvalkalas jau turi, nes vien `sudo` juos atmeta. Kai trūksta nustatymo, be kurio Hub negali pasileisti, komanda jį nurodo ir nieko neįrašo. Kitu atveju ji taip pat paleidžia Hub.

## Komandos

| Komanda | Paskirtis |
|---|---|
| `sudo renet hub install <compose-file>` | Sukurti serverio paslaugą `install_as=systemd` paslaugoms |
| `sudo renet hub uninstall <compose-file>` | Pašalinti paslaugą. Naudotojų duomenų šakniniai katalogai išsaugomi. |
| `sudo renet hub gc <workspace-dir>` | Pašalinti apleistus naudotojų duomenų šakninius katalogus (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Visų konteinerių būsena JSON formatu |
| `sudo renet hub stop <username>` | Sustabdyti vieno naudotojo konteinerį |
| `sudo renet hub signout <username>` | Iš karto nutraukti vieno naudotojo prisijungimą. `--all` vietoj naudotojo vardo nutraukia visus prisijungimus. |

## Paleidimo parinktys

| Parinktis | Numatytoji reikšmė | Reikšmė |
|---|---|---|
| `--idle-timeout` | `30m` | Pašalinti ilgiau neveiklius konteinerius. Jų darbo aplinka ir namų aplankas išlieka. |
| `--max-containers` | `30` | Didžiausias vienu metu veikiančių konteinerių skaičius |
| `--checkpoint` | išjungta | Šioje versijoje neturi poveikio: neveiklus konteineris pašalinamas, o jo darbo aplinka išlieka |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Atvaizdas, naudojamas, kai jo nenurodo jokia žyma |
| `--port` | `7112` | Prievadas, kurio klausosi Hub |

## Susiję puslapiai

- [Hub konfigūracija](/lt/docs/hub-configuration): šablonai, ribos, įterptiniai scenarijai (hooks) ir režimai
- [Hub OAuth](/lt/docs/hub-oauth): teikėjo sąranka
- [Hub priežiūra](/lt/docs/hub-operations): apžvalga, audito žurnalas ir valymas
- [Tinklas](/lt/docs/networking)
- [Kūrimo aplinkos, paleidžiamos per kelias sekundes](/lt/docs/development-environments)
