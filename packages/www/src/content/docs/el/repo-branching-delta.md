---
title: "Delta push και pull"
description: "Μεταφέρετε μόνο τα αλλαγμένα μπλοκ ενός αποθετηρίου μεταξύ μηχανημάτων, με μια αμετάβλητη βάση που υπάρχει και στα δύο άκρα."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: el
sourceHash: "d8c930220364651e"
---

# Delta push και pull

Όταν η ίδια αμετάβλητη βάση υπάρχει σε δύο μηχανήματα, τα `rdc repo push` και `rdc repo pull` μεταφέρουν μόνο τα αλλαγμένα μπλοκ αντί για ολόκληρη την κρυπτογραφημένη εικόνα. Ένα αποθετήριο 1 GB με λίγα αλλαγμένα μπλοκ μεταφέρεται με λίγα μόνο megabyte.

## Αυτόματο delta

Στη συνήθη περίπτωση δεν χρειάζεται καμία επιλογή. Μετά από ένα πλήρες push, το CLI κρατά την εικόνα που στάλθηκε ως αμετάβλητη βάση και στα δύο μηχανήματα και την καταγράφει. Το επόμενο push αυτού του αποθετηρίου στέλνει μόνο το delta.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Ένα νέο πλήρες push ενός υπάρχοντος fork χρειάζεται `--force`, επειδή αντικαθιστά ολόκληρη την εικόνα.

## Ορισμός βάσης

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- Το `--delta-base <guid>` ορίζει ένα αμετάβλητο commit που υπάρχει και στα δύο μηχανήματα. Πρέπει να είναι πανομοιότυπο και στα δύο άκρα, κάτι που εξασφαλίζει ένα commit ή ένα fork με `--immutable`.
- Το `--strategy <auto|physical|shared>` ορίζει πώς εντοπίζονται τα αλλαγμένα μπλοκ. Το `auto` είναι το σωστό σχεδόν σε όλες τις περιπτώσεις.
- Το `pull --force` αντικαθιστά ένα υπάρχον τοπικό αποθετήριο.

## Περιορισμοί

- Η μεταφορά delta λειτουργεί μόνο μεταξύ μηχανημάτων. Ένα push σε αποθηκευτικό χώρο αντικειμένων στο cloud στέλνει πάντα ολόκληρη την εικόνα.
- Η βάση πρέπει να υπάρχει και να είναι πανομοιότυπη byte προς byte και στα δύο μηχανήματα.

Δείτε τον [οδηγό μεταφοράς delta](/el/docs/tutorial-delta-transfer) για ένα ολοκληρωμένο παράδειγμα.

## Σχετικά

- [Διακλάδωση όπως στο Git](/el/docs/repo-branching)
- [Μετεγκατάσταση αποθετηρίου](/el/docs/repositories-migrate)
