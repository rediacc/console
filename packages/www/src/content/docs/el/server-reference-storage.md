---
title: "Αναφορά διακομιστή: αποθηκευτικός χώρος"
description: "Τα backend των datastore σε έναν διακομιστή: τοπικός δίσκος ή Ceph, τι κοστίζουν τα fork στο καθένα και η εντολή ανάπτυξης για κόμβους συμπλέγματος."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: el
sourceHash: "fbbb0debae14fc8c"
---

# Αναφορά διακομιστή: αποθηκευτικός χώρος

Ένα datastore φιλοξενεί τα αποθετήρια ενός μηχανήματος. Είναι είτε τοπικό, στον δίσκο του ίδιου του μηχανήματος (η προεπιλογή), είτε βασίζεται σε εξωτερικό σύμπλεγμα Ceph. Το backend επιλέγεται όταν δημιουργείται το datastore. Οι εντολές των αποθετηρίων συμπεριφέρονται το ίδιο και στα δύο. Για την επισκόπηση των εντολών, δείτε [Αναφορά διακομιστή: εντολές](/el/docs/server-reference-commands).

## Αρχικοποίηση datastore

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Οι επιλογές και οι εντολές μεταφοράς και απόσυρσης βρίσκονται στη [Ρύθμιση μηχανήματος: datastore](/el/docs/setup-datastore).

## Πώς διαφέρουν τα fork

- **Τοπικό:** κάθε αποθετήριο γίνεται fork χωριστά με `rdc repo fork`.
- **Ceph:** τα αποθετήρια γίνονται fork με τον ίδιο τρόπο, και μπορείτε επίσης να κάνετε fork ολόκληρο ένα datastore με μία κίνηση με `rdc datastore fork {datastore} --tag {tag}`.

Και στα δύο, ένα fork μοιράζεται τα αμετάβλητα δεδομένα με την πηγή του, έτσι είναι έτοιμο σε δευτερόλεπτα όποιο κι αν είναι το μέγεθος και καταλαμβάνει επιπλέον χώρο στον δίσκο μόνο καθώς αλλάζει. Για το μοντέλο, δείτε [Αρχιτεκτονική](/el/docs/architecture).

Και στα δύο backend, κάθε αποθετήριο κρυπτογραφείται με δικό του κλειδί. Ο τόμος Ceph κάτω από αυτά δεν κρυπτογραφείται δεύτερη φορά. Η μνήμη των κόμβων στο backend Ceph ακολουθεί τις ρυθμίσεις του ίδιου του συμπλέγματος Ceph. Ένα δεύτερο μηχάνημα μπορεί να συνδέσει το ίδιο datastore μόνο για ανάγνωση, κάτι που ταιριάζει σε οριζόντια κλιμάκωση με κυρίως αναγνώσεις.

## Πακέτα Ceph στο openSUSE Leap

Στο openSUSE Leap 16.0, το Rediacc εγκαθιστά μια συγκεκριμένη, κλειδωμένη έκδοση των `ceph-common` και `cephadm` από το upstream αποθετήριο OBS. Το OBS κρατά μόνο την τελευταία του έκδοση, γι' αυτό η κλειδωμένη εξαφανίζεται όταν το OBS κάνει νέα κατασκευή. Για εγκατάσταση από αντίγραφο, βάλτε ένα URL στην πρώτη γραμμή του `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Το mirror πρέπει να προσφέρει το αποθετήριο OBS χωρίς τροποποιήσεις, επειδή οι έλεγχοι υπογραφής παραμένουν ενεργοί. Ένα αποθετήριο που έχει υπογραφεί ξανά απορρίπτεται. Η μεταβλητή περιβάλλοντος `REDIACC_CEPH_ZYPPER_MIRROR` υπερισχύει του αρχείου, και μια μη έγκυρη τιμή αγνοείται με μια γραμμή στο αρχείο καταγραφής.

## Κόμβοι συμπλέγματος

Σε έναν κόμβο συμπλέγματος δεν χρειάζεται να πληκτρολογήσετε τίποτα. Το `rdc repo up` εφαρμόζει τα αρχεία του φακέλου `manifests/` του αποθετηρίου στο namespace του. Για να χρησιμοποιήσετε το `kubectl`, εκτελέστε το στον σταθμό εργασίας με το kubeconfig του συμπλέγματος:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Η διαδικασία για τον χρήστη περιγράφεται στο [Kubernetes](/el/docs/kubernetes), μέσω του `rdc cluster` και των εντολών αποθετηρίων.

## Σχετικά

- [Αναφορά διακομιστή](/el/docs/server-reference)
- [Πλατφόρμα Kubernetes](/el/docs/kubernetes-platform)
- [Ρύθμιση μηχανήματος](/el/docs/setup)
