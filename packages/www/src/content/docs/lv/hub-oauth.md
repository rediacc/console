---
title: "Hub OAuth"
description: "Savienojiet Hub ar OAuth2 pakalpojumu sniedzēju, piemēram, Nextcloud, Keycloak vai GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: lv
sourceHash: "442892003ed3dd89"
---

# Hub OAuth

Hub darbojas ar jebkuru standarta OAuth2 pakalpojumu sniedzēju. Iestatījumi ir vides mainīgie failā `hub/.env` blakus Hub pakalpojumam. Iestatīšana aprakstīta lapā [Hub](/lv/docs/hub).

## Mainīgie

| Mainīgais | Nozīme | Obligāts |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2 klienta ID | Jā |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2 klienta noslēpums | Jā |
| `HUB_OAUTH_AUTHORIZE_URL` | Sniedzēja autorizācijas galapunkts | Jā |
| `HUB_OAUTH_TOKEN_URL` | Sniedzēja pilnvaru galapunkts | Jā |
| `HUB_OAUTH_USERINFO_URL` | Sniedzēja lietotāja informācijas galapunkts | Jā |
| `HUB_OAUTH_USERINFO_PATH` | Ar punktiem atdalīts ceļš līdz lietotājvārdam lietotāja informācijas JSON | Jā |
| `HUB_OAUTH_REDIRECT_URI` | Cits atzvanīšanas URL; ja lauks ir tukšs, URL aprēķina automātiski | Nē |
| `HUB_OAUTH_SCOPES` | Papildu tvērumi, atdalīti ar atstarpēm | Nē |
| `HUB_SESSION_SECRET` | Heksadecimāla virkne sesijas sīkfailu parakstīšanai, vismaz 32 baiti | Ieteicams |
| `HUB_ALLOWED_GROUPS` | Grupas, kuru dalībnieki drīkst pierakstīties, atdalītas ar komatiem; `*` viena pati nozīmē visus | Jā |
| `HUB_OAUTH_GROUPS_PATH` | Ar punktiem atdalīts ceļš līdz grupām lietotāja informācijas JSON, pēc noklusējuma `groups` blakus lietotājvārdam | Nē |
| `HUB_ADMIN_USERS` | Administratoru lietotājvārdi, atdalīti ar komatiem | Nē |

Lietotāja informācijas ceļš ir ar punktiem atdalīts ceļš JSON atbildē. Atbildei `{"ocs":{"data":{"id":"alice"}}}` lietojiet `ocs.data.id`.

## Pakalpojumu sniedzēju iestatījumi

Nextcloud:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://cloud.example.com/apps/oauth2/authorize
HUB_OAUTH_TOKEN_URL=https://cloud.example.com/apps/oauth2/api/v1/token
HUB_OAUTH_USERINFO_URL=https://cloud.example.com/ocs/v2.php/cloud/user?format=json
HUB_OAUTH_USERINFO_PATH=ocs.data.id
```

Keycloak:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://auth.example.com/realms/master/protocol/openid-connect/auth
HUB_OAUTH_TOKEN_URL=https://auth.example.com/realms/master/protocol/openid-connect/token
HUB_OAUTH_USERINFO_URL=https://auth.example.com/realms/master/protocol/openid-connect/userinfo
HUB_OAUTH_USERINFO_PATH=preferred_username
```

GitHub:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://github.com/login/oauth/authorize
HUB_OAUTH_TOKEN_URL=https://github.com/login/oauth/access_token
HUB_OAUTH_USERINFO_URL=https://api.github.com/user
HUB_OAUTH_USERINFO_PATH=login
HUB_OAUTH_SCOPES=read:user
```

Ar pierakstīšanos pie sniedzēja nepietiek. Hub ielaiž lietotāju tikai tad, ja kāda no lietotāja grupām ir norādīta `HUB_ALLOWED_GROUPS`. Grupas tas nolasa no lietotāja informācijas (userinfo) atbildes, pēc noklusējuma no lauka `groups` blakus lietotājvārdam. Bez `HUB_ALLOWED_GROUPS` tiek noraidīta ikviena pierakstīšanās. Vērtība `*` viena pati ielaiž ikvienu, kas var pierakstīties pie sniedzēja.

GitHub šajā atbildē grupas nesūta, tāpēc grupu nosaukumi ar to nedarbojas, un `*` ielaiž ikvienu GitHub kontu. Ja piekļuve jāierobežo, izmantojiet sniedzēju, kas sūta grupas.

Pierakstīšanās ir spēkā ne ilgāk kā 24 stundas. Agrāk tā beidzas, izrakstoties, ar `sudo renet hub signout <username>` vai `--all`, vai arī tad, kad Hub tiek restartēts ar mainītiem pierakstīšanās iestatījumiem. Neviena cita restartēšana nevienu neizraksta.

Lietotāja noņemšana pie sniedzēja stājas spēkā nākamajā pierakstīšanās reizē. Lapā [Hub ekspluatācija](/lv/docs/hub-operations) parādīts, kā izbeigt piekļuvi nekavējoties.

Vispirms iestatiet `HUB_ALLOWED_GROUPS` failā `hub/.env`, pēc tam atjauniniet aģentu ar `rdc machine setup <machine>`.

## Saistītās lapas

- [Hub](/lv/docs/hub)
- [Hub konfigurēšana](/lv/docs/hub-configuration)
- [Hub ekspluatācija](/lv/docs/hub-operations)
