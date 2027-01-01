---
title: "Sicherheitsmodell: Freigaben, Schlüsselwechsel und Wiederherstellung"
description: "Warum manche Befehle einen Tipp auf den Passkey verlangen, wie man sie bis zu 8 Stunden erlaubt, was ein Schlüsselwechsel bewirkt und was wiederherstellbar ist."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: de
sourceHash: "5d78d032166fbd28"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Sicherheitsmodell: Freigaben, Schlüsselwechsel und Wiederherstellung

Diese Seite behandelt die Passkeys, die entsperren und freigeben, die Freigabemodi für gefährliche Befehle, den Schlüsselwechsel und die Wiederherstellung. Das umfassendere Modell steht im [Sicherheitsmodell](/de/docs/security-model).

## Passkey-Rollen

| Rolle | Passkey | Zweck |
|---|---|---|
| Entsperrschlüssel | Ein Passkey mit PRF: ein Sicherheitsschlüssel, ein Telefon, iCloud-Schlüsselbund, Google Password Manager, 1Password | Öffnet die Config |
| Freigabeschlüssel | Jeder Passkey, Bitwarden eingeschlossen | Signiert Freigaben, öffnet nie die Config |

Ein Passkey erledigt standardmäßig beides, wenn er entsperren kann. Ein Mitglied oder die Organisation kann einen eigenen Freigabeschlüssel verlangen. Jedes Mitglied behält den Recovery-Code. Ein eigener Freigabeschlüssel auf einem weiteren Gerät wird empfohlen.

## Freigaben

- **Safe mode (Standard).** Ein Tipp pro gefährlichem Befehl. Jede Freigabe signiert genau diesen Befehl und gilt einmal.
- **Auf eigenes Risiko erlauben.** Die Organisation aktiviert es (standardmäßig aus). Ein Mitglied schaltet es für 15 Minuten bis 8 Stunden ein. In dieser Zeit laufen gefährliche Befehle ohne Tipp, abgesehen von den Ausnahmen unten. Ein Banner zeigt es an, solange es an ist, und es endet, wenn die Config sperrt.
- **Nicht abgedeckt.** Grand-Repositories und das Löschen ganzer Repositories fragen auch, während „Auf eigenes Risiko erlauben“ eingeschaltet ist, und „Auf eigenes Risiko erlauben“ gilt nicht für Befehle, die eine KI vorschlägt. Die KI fragt Sie vor manchen Schritten, andere Schritte können ohne Frage laufen.
- **Geplante Routinen.** Sicherheitsprüfungen, Backups und Zustandsprüfungen wenden nur die Lösungstypen an, die ein Admin vorab freigegeben hat, auf den freigegebenen Maschinen und Repositories. Alles andere wartet auf eine Person.

## Welche Befehle einen Passkey verlangen

In der Web-Konsole verlangen diese Befehle einen Passkey. Jeder andere Befehl läuft ohne. Eine Vorschau (`--dry-run` oder ein Befehl, der nur eine Vorschau zeigt, bis `--apply` angegeben wird) ändert nichts und braucht keinen Passkey.

| Bereich | Befehle |
|---|---|
| Repositories | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Backups | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Maschinen | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Cluster und Datastores | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Config und Tresor | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Sonstiges | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Manche Befehle verlangen ihn nur in bestimmten Fällen:

- **Bei einem Original-Repository, nicht bei einer Kopie:** `repo merge` und `repo pull`.
- **Mit einer Option, die eine Maschine kauft:** `repo push --provision` und `repo migrate --provision`.
- **Mit einer Option, die Daten verwirft:** `ops up --discard-snapshots` und `ops up --discard-disks`.
- **Mit einer Option, die einen Maschinenbefehl mehr tun lässt:** `machine repair --with-backup`, `machine repair --window-override` und `machine restart-services --include-docker`.
- **Mit einem Passwort für die erste Anmeldung an einer Maschine:** `machine add --password`.

Die Liste sagt, wie ein Befehl bestätigt wird, und nicht, dass jeder Befehl in der Web-Konsole laufen kann.

### rdc im Terminal

Eine Organisation kann `rdc` auch im Terminal einen Passkey verlangen lassen. Der Schalter ist **Im Terminal einen Passkey verlangen** auf der Seite Org-Sicherheit. Bei Organisationen, die seit Version 5.0.0 angelegt wurden, ist er anfangs eingeschaltet, bei älteren anfangs ausgeschaltet. Ein Owner oder Admin schaltet ihn ein, nachdem er seine Identität bestätigt hat, und mit einem Passkey aus.

Solange der Schalter eingeschaltet ist:

- `rdc` fragt bei denselben Befehlen wie die Web-Konsole, und auch dann, wenn ein Befehl ein Secret anzeigt (`--reveal`) oder eine Config mit einem Maschinen-Secret verknüpft (`vault enable --machine-secret`).
- `rdc` gibt einen Link und einen Abgleichcode aus. Öffnen Sie den Link in einem Browser oder auf einem Telefon, vergleichen Sie den Code und bestätigen Sie mit einem Passkey. Dann läuft der Befehl weiter.
- Nur eine Config aus dem Tresor fragt. Eine Config, die nur eine Datei auf einem Computer ist, fragt nie.
- Ein Skript, ein Zeitplan und ein mit einem Maschinen-Secret verknüpfter Computer können diese Befehle nicht ausführen, weil niemand da ist, der antwortet. `rdc` bricht sofort mit einem Fehler ab. Der einzige Weg für sie ist, den Schalter für die ganze Organisation auszuschalten.
- Eine Person ohne Passkey erhält sofort einen Fehler. Sie fügt auf der Seite Tresor einen Passkey hinzu und führt den Befehl erneut aus. Wer der einzige Owner der Organisation ist und keinen Passkey hat, tut zuerst dasselbe, auch um den Schalter auszuschalten.

Der Schalter schützt vor Fehlern. Er hält niemanden auf, der ein gestohlenes Gerät hat: `rdc` vor Version 5.0.0 fragt nicht, und eine veränderte Version kann die Frage weglassen. Schützen Sie Geräte mit Festplattenverschlüsselung und Bildschirmsperre, und entfernen Sie ein verlorenes Gerät sofort.

## Schlüsselwechsel

Der Wechsel des Organisationsschlüssels hat vier Wirkungen:

1. Jedes aktuelle Mitglied, dessen Code der Admin verglichen hat, erhält den neuen Schlüssel.
2. Jede Config und ihr Verlauf werden neu verschlüsselt.
3. Das eigene Secret des Servers wird ersetzt.
4. Entfernte Mitglieder erhalten nichts.

Zwei Codes werden am Telefon oder persönlich verglichen: Der Admin gibt den Code jedes Mitglieds ein, und jedes Mitglied gibt den Tresorcode ein, bevor der neue Schlüssel verwendet wird. Der Server zeigt keinen der beiden Codes an. Eine Organisation kann stattdessen nach einer Schlüsseländerung alle Mitglieder erneut einladen.

## Was sich wiederherstellen lässt

![Entsperr- und Wiederherstellungswege](/img/security-unlock-recovery.svg)

| Situation | Wiederherstellung |
|---|---|
| Entsperrschlüssel verloren, eigener Freigabeschlüssel zur Hand | Mit dem Recovery-Kit entsperren, den verlorenen Schlüssel mit dem Freigabeschlüssel entfernen, dann einen neuen Entsperrschlüssel hinzufügen |
| Entsperrschlüssel verloren, kein Freigabeschlüssel | Mit dem Recovery-Kit entsperren und den Schlüssel auf der Seite **Schlüssel-Slots** als verloren melden. Er kann nach 3 bis 7 Tagen entfernt werden, danach einen neuen Entsperrschlüssel hinzufügen |
| Verlorenes Kit | Von einem funktionierenden Entsperrschlüssel neu erzeugen, der alte Ausdruck funktioniert nicht mehr |
| Alles verloren | Ein Owner oder Admin fügt das Mitglied erneut hinzu |
| Der letzte Schlüsselinhaber verliert alles | Nicht wiederherstellbar, weshalb das Recovery-Kit und ein zweiter Schlüsselinhaber verlangt werden |
| Mitglied entfernt | Seine Schlüssel und Token verschwinden sofort |

Der Server lehnt das Löschen eines Entsperrschlüssels, das Entfernen eines Mitglieds oder den Austritt eines Mitglieds ab, wenn dadurch weniger als zwei Schlüsselinhaber und kein Recovery-Code übrig blieben.

## Verwandte Themen

- [Sicherheitsmodell](/de/docs/security-model)
- [Sicherheitshinweise](/de/docs/security-advisories#approvals)
- [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety)
