---
title: "Διαμόρφωση του Hub"
description: "Διαμορφώστε περιβάλλοντα Hub με ετικέτες: διαδρομές, πρότυπα κοντέινερ, Docker ανά χρήστη, όρια, hook, σημεία ελέγχου και εφήμερη λειτουργία."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: el
sourceHash: "9f048aa92252b14f"
---

# Διαμόρφωση του Hub

Όλη η συμπεριφορά του Hub ορίζεται με ετικέτες στην υπηρεσία Hub. Τα μυστικά ανήκουν στο `hub/.env`, ποτέ σε ετικέτες. Για την εγκατάσταση, δείτε [Hub](/el/docs/hub).

## Διαδρομές

Η ετικέτα `rediacc.hub.route.<prefix>=<port>` αντιστοιχίζει το `<prefix>.<domain>` σε μια θύρα στο κοντέινερ του χρήστη.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Κάθε πρόθεμα χρειάζεται επίσης έναν δρομολογητή Traefik που δείχνει στη θύρα του Hub.

## Πρότυπο κοντέινερ

| Ετικέτα | Σημασία | Προεπιλογή |
|---|---|---|
| `rediacc.hub.image` | Εικόνα κοντέινερ | Flag `--container-image` |
| `rediacc.hub.command` | Εντολή εκκίνησης, συμβατή με `bash -c` | καμία |
| `rediacc.hub.user` | Χρήστης του κοντέινερ, συνιστάται μη root | `vscode` |
| `rediacc.hub.workspace` | Σημείο προσάρτησης του χώρου εργασίας | `/workspace` |
| `rediacc.hub.shm_size` | Κοινόχρηστη μνήμη σε byte | 1 GB |
| `rediacc.hub.docker` | Η τιμή `per-user` δίνει σε κάθε χρήστη δικό του Docker daemon | καμία |

Η εντολή μπορεί να χρησιμοποιεί `__SERVICE_IP__` (ή `${SERVICE_IP}`) για τη διεύθυνση του ίδιου του κοντέινερ. Η μορφή με `__` αποφεύγει την πρόωρη αντικατάσταση από το compose.

## Docker ανά χρήστη

Με `rediacc.hub.docker=per-user`, κάθε χρήστης αποκτά δικό του `dockerd`, διαθέσιμο ως `/var/run/docker.sock` στο κοντέινερ του. Οι χρήστες εκτελούν `docker build` και `docker run` χωρίς προνομιούχα κοντέινερ ή Docker-in-Docker και δεν βλέπουν τα κοντέινερ ή τις εικόνες άλλων χρηστών. Το data-root διατηρείται μεταξύ συνεδριών, οπότε οι εικόνες στην cache διατηρούνται και μετά τα σημεία ελέγχου αδράνειας.

## Όρια

| Ετικέτα | Παράδειγμα | Ισχύει για |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 πυρήνες) | Το κοντέινερ και τον daemon του χρήστη |
| `rediacc.hub.limits.memory` | `8G` | Το κοντέινερ και τον daemon του χρήστη |

## Πολλαπλά πρότυπα

Οι χρήστες επιλέγουν πρότυπο κατά τη σύνδεση με `https://code.example.com/_hub/login?template=python`. Η αλλαγή προτύπου σε μεταγενέστερη σύνδεση ξαναδημιουργεί το κοντέινερ. Τα πρότυπα ορίζονται με `rediacc.hub.templates.<name>.<field>`, όπου τα πεδία είναι `image`, `command` και `user`. Η ετικέτα `rediacc.hub.template` ορίζει το προεπιλεγμένο.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Οι απλές ετικέτες `rediacc.hub.image` και `rediacc.hub.command` ορίζουν το έμμεσο προεπιλεγμένο πρότυπο.

## Hooks κύκλου ζωής

Τα hook εκτελούνται μέσα στο κοντέινερ ως ο χρήστης του κοντέινερ.

| Ετικέτα | Εκτελείται |
|---|---|
| `rediacc.hub.hook.on_create` | Μετά την πρώτη δημιουργία του κοντέινερ |
| `rediacc.hub.hook.checkpoint.pre_dump` | Πριν από ένα σημείο ελέγχου, για τη διακοπή διεργασιών που δεν μπορούν να μπουν σε σημείο ελέγχου (διακομιστής X, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Μετά από μια επαναφορά, για την επανεκκίνησή τους |

## Σημείο ελέγχου και χρονικό όριο αδράνειας

Ξεκινήστε το Hub με `--checkpoint` και μη μηδενικό `--idle-timeout`. Τότε για τα αδρανή κοντέινερ δημιουργείται σημείο ελέγχου και ο daemon του χρήστη σταματά. Η επόμενη σύνδεση επαναφέρει τα ανοιχτά αρχεία, τις διεργασίες και τις συνεδρίες τερματικού μέσα σε δευτερόλεπτα. Μετά από τρεις συνεχόμενες αποτυχίες σημείου ελέγχου για έναν χρήστη, το Hub καταφεύγει στη διακοπή και την εκ νέου δημιουργία του κοντέινερ αυτού του χρήστη. Με `--idle-timeout=0` τα κοντέινερ εκτελούνται επ' αόριστον.

## Εφήμερη λειτουργία

Η ετικέτα `rediacc.hub.mode=ephemeral` δίνει καθαρό περιβάλλον σε κάθε σύνδεση, για επιδείξεις, εκπαίδευση ή CI. Ο χώρος εργασίας βρίσκεται στη RAM και το κοντέινερ καταργείται όταν σταματά. Η προεπιλογή, `persistent`, διατηρεί τον χώρο εργασίας.

## Σχετικά

- [Hub](/el/docs/hub)
- [Hub OAuth](/el/docs/hub-oauth)
- [Λειτουργία του Hub](/el/docs/hub-operations)
