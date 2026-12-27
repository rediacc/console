---
title: "Hub ekspluatācija"
description: "Uzraugiet Hub vides ar informācijas paneli un audita žurnālu un iztīriet pamestos lietotāju datus."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: lv
sourceHash: "8207245f4d8e46db"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub ekspluatācija

Šajā lapā aprakstīti Hub ikdienas uzturēšanas uzdevumi: informācijas panelis, audita žurnāls un pamesto lietotāju datu tīrīšana. Par instalēšanu skatiet [Hub](/lv/docs/hub).

## Informācijas panelis

Katram lietotājam ir informācijas panelis adresē `/_hub/dashboard` Hub domēnā. Tajā redzamas palaistās vides ar statusu un veidni, ar vienu klikšķi atveramas saites uz katru maršrutu, dīkstāves taimeri, kā arī diska lietojums, konteineru un attēlu skaits katram lietotājam. Statistika atjaunojas apmēram ik pēc 30 sekundēm.

## Audita žurnāls

Katru lietotāja izraisītu konteinera vai attēla notikumu lietotāja dēmonā (create, start, stop, destroy, kill, pull, push) pievieno kā vienu JSON rindu failā `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Žurnāls turpinās, kad konteineru noņem un izveido jaunu. Tā lielumu ierobežojiet ar `logrotate`:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Pamesto datu tīrīšana

Resursdatoros, kas darbojas ilgi, uzkrājas lietotāju datu saknes direktoriji. Vispirms apskatiet, pēc tam noņemiet tos, kuru dēmona vairs nav un kas ir vecāki par slieksni (pēc noklusējuma 30 dienas). Tiek noņemti arī tajos esošie attēli:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Lai to darītu katru dienu, otro komandu ieplānojiet resursdatora plānotājā, piemēram, cron. `--max-age` pieņem stundas, dienas vai nedēļas, piemēram, `12h`, `30d` vai `2w`, bet ne `0`.

## Lietotāja vides apturēšana

[Informācijas panelī](#dashboard) pie katras vides ir poga **Stop**. Lietotāji aptur savas vides. Administrators redz visas vides un var apturēt jebkuru no tām. Apturēšana izbeidz palaistos procesus. Darbvieta un mājas mape saglabājas, izņemot [īslaicīgajā režīmā](/lv/docs/hub-configuration#ephemeral-mode).

Lai norādītu administratorus, mainīgajā `HUB_ADMIN_USERS` failā `hub/.env` ierakstiet viņu lietotājvārdus, atdalītus ar komatiem, un ierīcē restartējiet Hub:

```bash
sudo systemctl restart rediacc-hub
```

Restartēšana vides neaptur, un lietotāji paliek pierakstījušies.

Root lietotājs var strādāt arī ierīcē, kurā darbojas Hub, bez pierakstīšanās. Ja Hub klausās nevis portā 7112, bet citā, pievienojiet `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Lietotāja noņemšana pie sniedzēja stājas spēkā nākamajā pierakstīšanās reizē. `signout` izbeidz piekļuvi nekavējoties un aizver atvērtos termināļus, bet vide turpina darboties līdz `stop` vai dīkstāves noildzei. Pirms apturēšanas izrakstiet lietotāju, jo nākamais pierakstījušās personas pieprasījums vidi startē no jauna.

`HUB_ADMIN_USERS`, trim komandām un `--max-age` dienās vai nedēļās vajadzīgs Rediacc aģents, kas jaunāks par 4.0.1. To atjaunina `rdc machine setup <machine>`.

## Saistītās lapas

- [Hub](/lv/docs/hub)
- [Hub konfigurēšana](/lv/docs/hub-configuration)
- [Hub OAuth](/lv/docs/hub-oauth)
- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
