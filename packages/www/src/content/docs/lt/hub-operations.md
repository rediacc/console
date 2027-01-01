---
title: "Hub priežiūra"
description: "Stebėkite Hub aplinkas apžvalgoje ir audito žurnale bei išvalykite apleistus naudotojų duomenis."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: lt
sourceHash: "8207245f4d8e46db"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub priežiūra

Šiame puslapyje aprašytos kasdienės veikiančio Hub priežiūros užduotys: apžvalga, audito žurnalas ir apleistų naudotojų duomenų valymas. Apie diegimą skaitykite puslapyje [Hub](/lt/docs/hub).

## Apžvalga

Kiekvienas naudotojas turi apžvalgos puslapį `/_hub/dashboard` Hub domene. Jame rodomos veikiančios aplinkos su būsena ir šablonu, vieno spustelėjimo nuorodos į kiekvieną maršrutą, neveiklumo laikmačiai, taip pat kiekvieno naudotojo disko naudojimas, konteinerių ir atvaizdų skaičius. Statistika atnaujinama maždaug kas 30 sekundžių.

## Audito žurnalas

Kiekvienas naudotojo sukeltas konteinerio ar atvaizdo įvykis jo atskirame Docker demone (create, start, stop, destroy, kill, pull, push) įrašomas viena JSON eilute į `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Žurnalas tęsiamas, kai konteineris pašalinamas ir sukuriamas naujas. Jo dydį apribokite su `logrotate`:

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

## Apleistų duomenų valymas

Ilgai veikiančiuose serveriuose kaupiasi naudotojų duomenų šakniniai katalogai. Pirmiausia peržiūrėkite, o tada pašalinkite tuos, kurių Docker demono nebėra ir kurie senesni už slenkstį (pagal numatytuosius nustatymus 30 dienų). Juose esantys atvaizdai taip pat pašalinami:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Norėdami vykdyti kasdien, antrą komandą įtraukite į serverio planuoklę, pavyzdžiui, cron. `--max-age` priima valandas, dienas arba savaites, pavyzdžiui, `12h`, `30d` ar `2w`, bet ne `0`.

## Naudotojo aplinkos sustabdymas

[Apžvalgos puslapyje](#dashboard) prie kiekvienos aplinkos yra mygtukas **Stop**. Naudotojai sustabdo savo aplinkas. Administratorius mato visas aplinkas ir gali sustabdyti bet kurią. Sustabdžius nutraukiami veikiantys procesai. Darbo aplinka ir namų aplankas išlieka, išskyrus [laikinąjį režimą](/lt/docs/hub-configuration#ephemeral-mode).

Norėdami paskirti administratorius, jų naudotojų vardus, atskirtus kableliais, įrašykite į `HUB_ADMIN_USERS` faile `hub/.env` ir iš naujo paleiskite Hub įrenginyje:

```bash
sudo systemctl restart rediacc-hub
```

Paleidus iš naujo, aplinkos nesustabdomos, o naudotojai lieka prisijungę.

Root naudotojas gali dirbti ir įrenginyje, kuriame veikia Hub, neprisijungęs prie Hub. Kai Hub klausosi ne 7112, o kito prievado, pridėkite `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Naudotojo pašalinimas pas teikėją įsigalioja kito prisijungimo metu. `signout` nutraukia prieigą iš karto ir uždaro atvertus terminalus, tačiau aplinka veikia toliau, kol įvykdoma `stop` arba praeina neveiklumo laikas. Prieš sustabdydami atjunkite naudotoją, nes kita prisijungusio naudotojo užklausa vėl paleidžia aplinką.

`HUB_ADMIN_USERS`, trims komandoms ir `--max-age` dienomis ar savaitėmis reikia naujesnio nei 4.0.1 Rediacc agento. Jį atnaujina `rdc machine setup <machine>`.

## Susiję puslapiai

- [Hub](/lt/docs/hub)
- [Hub konfigūracija](/lt/docs/hub-configuration)
- [Hub OAuth](/lt/docs/hub-oauth)
- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
