---
title: "Αναφορά διακομιστή: εντολές"
description: "Οι εντολές rdc για αποθετήρια, compose, daemon, proxy, κατάσταση, σημεία ελέγχου και συντήρηση σε διακομιστή, και οι λίγες εντολές που εκτελούνται στον ίδιο τον διακομιστή."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: el
sourceHash: "7cddf6671a5237c9"
---

# Αναφορά διακομιστή: εντολές

Κάθε εργασία σε διακομιστή έχει μια εντολή `rdc` που εκτελείται από τον σταθμό εργασίας, χειρίζεται τα διαπιστευτήρια και βρίσκει το μηχάνημα. Λίγες εντολές εκτελούνται στον ίδιο τον διακομιστή, μέσα σε Rediaccfile ή σε shell root που ανοίγει με `rdc term connect`. Εκτελέστε οποιαδήποτε εντολή με `--help` για όλες τις επιλογές. Για τις ροές εργασίας δείτε την [Αναφορά διακομιστή](/el/docs/server-reference).

## Αποθετήρια

| Εργασία | Εντολή |
|---|---|
| Λίστα | `rdc repo list -m server-1` |
| Λεπτομέρειες | `rdc repo status my-app` |
| Δημιουργία | `rdc repo create my-app -m server-1 --size 2G` |
| Εκκίνηση (προσάρτηση και μετά `up()`) | `rdc repo up my-app` |
| Διακοπή (`down()`) | `rdc repo down my-app` |
| Fork (έτοιμο σε δευτερόλεπτα, όποιο κι αν είναι το μέγεθος) | `rdc repo fork my-app --tag {tag}` |
| Μεγέθυνση σε λειτουργία | `rdc repo expand my-app --size 4G` |
| Διαγραφή με όλα τα δεδομένα | `rdc repo delete my-app` |

## Compose και Docker

Μέσα σε ένα Rediaccfile, τα `up()` και `down()` ξεκινούν και σταματούν υπηρεσίες με `renet compose`, μια εντολή του πράκτορα Rediacc στον διακομιστή:

```bash
renet compose -- up -d
renet compose -- down
```

Από τον σταθμό εργασίας, διαβάστε αρχεία καταγραφής και εκτελέστε εντολές σε κοντέινερ με `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Εκτελείτε το compose από τον κατάλογο που περιέχει το `docker-compose.yml`.

## Κατάσταση

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemon

Κάθε αποθετήριο έχει τον δικό του Docker daemon, που ξεκινά και σταματά μαζί με το αποθετήριο:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Proxy

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

Στον διακομιστή, τα `sudo renet proxy status`, `sudo renet proxy routes` και `sudo renet proxy health` αναφέρουν τον proxy, τις διαδρομές του και την υγεία τους. Οι διαδρομές προκύπτουν από τις ετικέτες των κοντέινερ. Δείτε [Δικτύωση](/el/docs/networking).

## Σημεία ελέγχου

Ένα σημείο ελέγχου αποθηκεύει την κατάσταση των κοντέινερ σε εκτέλεση, ώστε ένα fork ή μια επαναφορά να τα συνεχίσει από εκεί που ήταν. Δημιουργήστε ένα κατά το fork:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Το fork συνεχίζει τις αποθηκευμένες διεργασίες στην πρώτη του `rdc repo up`. Η εικόνα μνήμης επαναφέρεται μόνο όταν δεν έχει εκτελεστεί τίποτα πάνω στον δίσκο από τότε που λήφθηκε. Διαφορετικά η εφαρμογή ξεκινά από τον δίσκο της και το rdc το αναφέρει. Δείτε [Κανόνες ζωντανής μετεγκατάστασης](/el/docs/rules-of-rediacc-criu).

## Αντίγραφα ασφαλείας

Χρησιμοποιήστε τα `rdc backup snapshot` και `rdc repo push` ή `rdc repo pull`. Διαχειρίζονται τα διαπιστευτήρια και βρίσκουν το μηχάνημα. Δείτε [Αντίγραφα ασφαλείας και επαναφορά](/el/docs/backup-restore).

## Συντήρηση

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Sandbox συστήματος αρχείων

Οι συνεδρίες shell που ανοίγουν μέσα σε ένα αποθετήριο, με `rdc term connect my-app` ή `rdc vscode connect my-app`, περιορίζονται στα αρχεία αυτού του αποθετηρίου. Ο περιορισμός εφαρμόζεται από τον διακομιστή, χωρίς καμία ρύθμιση.

## Hub

Το `renet hub` εγκαθιστά και διαχειρίζεται περιβάλλοντα ανά χρήστη στον διακομιστή. Δείτε [Hub](/el/docs/hub).

## Σχετικά

- [Αναφορά διακομιστή](/el/docs/server-reference)
- [Αναφορά διακομιστή: αποθηκευτικός χώρος](/el/docs/server-reference-storage)
- [Το CLI και ο πράκτορας του διακομιστή](/el/docs/cli-and-server-agent)
