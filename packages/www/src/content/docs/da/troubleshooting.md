---
title: "Fejlfinding"
description: "Løsninger på almindelige problemer med SSH, opsætning, repositories, tjenester, Docker og terminalen, og hvordan du kontakter support."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: da
sourceHash: "872f870150eec9b2"
---

# Fejlfinding

De fleste problemer viser sig nogle få steder: SSH-forbindelsen, opsætningen af maskinen, et repositorys tjenester eller dets Docker-daemon. Begynd med `rdc doctor`, som kontrollerer CLI'en, Rediacc-agenten, Docker og den aktive konfiguration og afsluttes med `0`, `1` (advarsler) eller `2` (fejl).

## SSH-forbindelsen mislykkes

1. Test forbindelsen med `rdc term connect server-1 -c "hostname"`. Den kontrollerer DNS, SSH-porten og godkendelsen med nøgle i ét trin.
2. Kontrollér adresse, bruger og port med `rdc machine list`.
3. Opret forbindelsen manuelt med `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` for at skelne et problem i CLI'en fra et netværksproblem.
4. Opdater værtsnøglerne med `rdc machine scan-keys server-1`.

## Værtsnøglen passer ikke

En geninstalleret server eller ændrede SSH-nøgler giver ”host key verification failed”. Hent de nye nøgler. Det opdaterer også konfigurationen:

```bash
rdc machine scan-keys server-1
```

## Opsætningen af maskinen mislykkes

- SSH-brugeren skal have `sudo` uden adgangskode.
- Serveren skal have ledig diskplads.
- Kør igen med `--debug` for at få detaljeret output: `rdc machine setup server-1 --debug`.

Årsager, der afhænger af distributionen (SELinux, AppArmor, pakkehåndteringer, et manglende kernemodul), er beskrevet under [Fejlfinding: distributioner](/da/docs/troubleshooting-distributions).

## Oprettelsen af et repository mislykkes

- Kontrollér, at opsætningen af maskinen er gennemført, så datastoren findes.
- Kontrollér den ledige diskplads.
- Kør opsætningen igen for at geninstallere Rediacc-agenten, hvis den mangler.

## Tjenesterne starter ikke

1. Kontrollér, at Rediaccfile er gyldig Bash.
2. Kontrollér, at den kalder `renet compose --`, ikke `docker compose` ([Tjenester](/da/docs/services)).
3. Kontrollér, at images kan hentes, for eksempel med `renet compose -- pull` i `up()`.
4. Læs containernes logs:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Adgang nægtet

- Repository-handlinger kører via `sudo` på serveren, så SSH-brugeren skal have lov til at bruge det.
- Kontrollér rettighederne til datastorens mappe.

## Problemer med Docker

Containere på værtens Docker i stedet for repositoryets, intet netværk i `docker run`, og en daemon, der fejler efter en opgradering af Rediacc-agenten, er beskrevet under [Fejlfinding: Docker](/da/docs/troubleshooting-docker).

## Rettighedsfejl i VS Code

En fejl som `scp: ... Permission denied` ved `rdc vscode connect` skyldes filer, der er blevet liggende efter en session med en ældre version af Rediacc-agenten. De nuværende versioner retter ejerskabet, når der oprettes forbindelse. Hvis fejlen fortsætter, så [genstart repositoryets daemon](/da/docs/troubleshooting-docker), og opret forbindelsen igen.

## Terminalen åbner ikke

- Kør kommandoer direkte med `rdc term connect server-1 -c "ls -la"`.
- Tilføj `--external` for at gennemtvinge et separat terminalvindue.
- På Linux skal du installere `gnome-terminal`, `xterm` eller en anden terminalemulator.

## Kontakt support

Hvis disse løsninger ikke hjælper, kan du sende en besked til Rediacc-teamet fra siden Support i portalen (`/account/support`). Du kan forvente svar inden for 48 timer.

1. Kør `rdc doctor`, og gem outputtet.
2. Vælg et emne: Generel henvendelse, Teknisk support, Partnerskab, Katastrofegendannelse eller Andet.
3. Beskriv problemet med kommandoen, fejlteksten og den berørte maskine.
4. Vælg **Send besked**.

## Relateret

- [Overvågning](/da/docs/monitoring)
- [Fejlfinding: Docker](/da/docs/troubleshooting-docker)
- [Tjenester](/da/docs/services)
- [Systemkrav](/da/docs/requirements)
