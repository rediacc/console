---
title: "Datastore"
description: "Ορίστε το μέγεθος, επεκτείνετε και επιλέξτε backend για τον αποθηκευτικό χώρο που περιέχει τα κρυπτογραφημένα αποθετήρια."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: el
sourceHash: "8b5c69a747065ee2"
---

# Datastore

Ένα datastore είναι ο αποθηκευτικός χώρος ενός μηχανήματος που περιέχει τα κρυπτογραφημένα αποθετήριά του. Το `rdc machine setup` δημιουργεί από προεπιλογή ένα τοπικό datastore, στον δίσκο του ίδιου του διακομιστή. Αυτό το backend ταιριάζει σε σχεδόν κάθε εγκατάσταση με ένα μόνο μηχάνημα και δεν χρειάζεται τίποτα πέρα από τον διακομιστή.

## Μέγεθος του datastore

Το `--datastore-size` του `rdc machine setup` δέχεται ποσοστό του διαθέσιμου δίσκου (`95%`, η προεπιλογή) ή απόλυτο μέγεθος, όπως `50G` ή `1T`. Το μέγεθος των αποθετηρίων ορίζεται ξεχωριστά κατά το `repo create` και μπορεί να αυξηθεί ενώ εκτελούνται, οπότε δεν χρειάζεται να δεσμεύσετε περισσότερα από όσα χρειάζονται.

Ελέγξτε τον ελεύθερο χώρο ενός μηχανήματος:

```bash
rdc machine status server-1 --system
```

## Επέκταση ενός datastore

Αλλάξτε το μέγεθος χωρίς διακοπή, με το όνομα του datastore όπως το εμφανίζει το `rdc datastore list`:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Οι τόμοι των αποθετηρίων μέσα στο datastore επεκτείνονται ξεχωριστά με `rdc repo expand` (ενώ εκτελούνται) ή `rdc repo resize` (σταματημένα).

## Χρήση του Ceph για κοινόχρηστο αποθηκευτικό χώρο

Για κοινόχρηστο ή κλιμακώσιμο αποθηκευτικό χώρο, δημιουργήστε αντ' αυτού το datastore σε εξωτερικό σύμπλεγμα Ceph. Το datastore βρίσκεται σε μια εικόνα block του Ceph (RBD), μπορεί να μετακινηθεί μεταξύ μηχανημάτων, και τα fork σε αυτό είναι εξίσου γρήγορα με εκείνα σε τοπικό datastore.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Επιλογή | Περιγραφή |
|--------|-------------|
| `--backend <type>` | `local` (στον δίσκο του ίδιου του μηχανήματος, μένει σε αυτό) ή `rbd` (Ceph, μετακινείται μεταξύ μηχανημάτων) |
| `--pool <name>` | Pool του Ceph, από προεπιλογή `rbd` |
| `--image <name>` | Όνομα της εικόνας RBD, από προεπιλογή το όνομα του datastore |
| `--cluster <name>` | Δεσμεύει το datastore σε σύμπλεγμα Kubernetes. Τότε περιέχει μόνο αποθετήρια Kubernetes |

Η διαμόρφωση αποθηκεύει μόνο τα ονόματα του pool και της εικόνας. Τα keyrings του Ceph μένουν στα μηχανήματα.

## Δημιουργία αποθετηρίου σε συγκεκριμένο datastore

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Μετακίνηση ή απόσυρση ενός datastore

| Εργασία | Εντολή |
|------|---------|
| Εμφάνιση κατάστασης | `rdc datastore status <datastore>` |
| Σύνδεση σε άλλο μηχάνημα | `rdc datastore attach <datastore> --to <machine>` |
| Αποσύνδεση από το μηχάνημά του | `rdc datastore detach <datastore>` |
| Fork ενός datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Διαγραφή | `rdc datastore delete <datastore>` |

## Σχετικά

- [Ρύθμιση μηχανήματος](/el/docs/setup) για την αρχική ρύθμιση με τρεις εντολές
- [Αρχιτεκτονική](/el/docs/architecture) για τη σύγκριση των δύο backend
- [Kubernetes](/el/docs/kubernetes) για συμπλέγματα και μόνιμους τόμους
- [Αποθετήρια](/el/docs/repositories) για τη δημιουργία και την αλλαγή μεγέθους αποθετηρίων
