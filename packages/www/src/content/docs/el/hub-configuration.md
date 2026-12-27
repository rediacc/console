---
title: "Διαμόρφωση του Hub"
description: "Διαμορφώστε περιβάλλοντα Hub με ετικέτες: διαδρομές, πρότυπα κοντέινερ, Docker ανά χρήστη, όρια, hook, χρονικό όριο αδράνειας και εφήμερη λειτουργία."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: el
sourceHash: "612072087601eda5"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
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

Με `rediacc.hub.docker=per-user`, κάθε χρήστης αποκτά δικό του `dockerd`, διαθέσιμο ως `/var/run/docker.sock` στο κοντέινερ του. Οι χρήστες εκτελούν `docker build` και `docker run` χωρίς προνομιούχα κοντέινερ ή Docker-in-Docker και δεν βλέπουν τα κοντέινερ ή τις εικόνες άλλων χρηστών. Το data-root διατηρείται μεταξύ συνεδριών, οπότε οι εικόνες στην cache υπάρχουν ακόμη μετά από ένα χρονικό όριο αδράνειας.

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
| `rediacc.hub.hook.on_create` | Μετά τη δημιουργία ενός κοντέινερ, επίσης μετά από χρονικό όριο αδράνειας |
| `rediacc.hub.hook.checkpoint.pre_dump` | Δεν καλείται σε αυτή την έκδοση |
| `rediacc.hub.hook.checkpoint.post_restore` | Δεν καλείται σε αυτή την έκδοση |

## Χρονικό όριο αδράνειας

Όταν ένα κοντέινερ αδρανεί περισσότερο από το `--idle-timeout`, το Hub το αφαιρεί και σταματά τον daemon του χρήστη. Ο χώρος εργασίας και ο προσωπικός φάκελος παραμένουν, εκτός από την εφήμερη λειτουργία. Η επόμενη επίσκεψη δημιουργεί νέο κοντέινερ. Τα αρχεία στον χώρο εργασίας και στον προσωπικό φάκελο είναι εκεί. Τα προγράμματα που εκτελούνταν, οι συνεδρίες τερματικού και οτιδήποτε εγκαταστάθηκε αλλού στο κοντέινερ δεν υπάρχουν πια. Με `--idle-timeout=0` τα κοντέινερ εκτελούνται επ' αόριστον.

Το `--checkpoint` και η ετικέτα `rediacc.hub.checkpoint` δεν έχουν καμία επίδραση σε αυτή την έκδοση.

## Εφήμερη λειτουργία

Η ετικέτα `rediacc.hub.mode=ephemeral` δίνει καθαρό περιβάλλον με κάθε νέο κοντέινερ, για επιδείξεις, εκπαίδευση ή CI. Ο χώρος εργασίας βρίσκεται στη RAM, δεν υπάρχει μόνιμος προσωπικός φάκελος και όλα τα αρχεία χάνονται μαζί με το κοντέινερ. Η προεπιλογή, `persistent`, διατηρεί τον χώρο εργασίας και τον προσωπικό φάκελο.

## Σχετικά

- [Hub](/el/docs/hub)
- [Hub OAuth](/el/docs/hub-oauth)
- [Λειτουργία του Hub](/el/docs/hub-operations)
