---
title: "Kubernetes"
description: "Εκτελέστε Kubernetes με το ίδιο μοντέλο αποθετηρίου με το Docker: ένα αποθετήριο είναι ένα namespace, και ένα σύμπλεγμα σε λειτουργία μπορεί να γίνει fork ή να μετακινηθεί με τα δεδομένα του."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: el
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Τα συμπλέγματα Kubernetes ακολουθούν το ίδιο μοντέλο με τα αποθετήρια Docker. Ένα σύμπλεγμα είναι ένα σύνολο μηχανημάτων με όνομα, ένα αποθετήριο είναι ένα namespace μέσα σε αυτό, και τα fork αντιγράφουν δεδομένα άμεσα. Ένα σύμπλεγμα σε λειτουργία, μαζί με τα δεδομένα του, μπορεί να γίνει fork ή να μεταφερθεί σε άλλο μηχάνημα στον ίδιο αποθηκευτικό χώρο Ceph με σύντομη μετάβαση. Τα φορτία εργασίας επανεκκινούν στον προορισμό, επομένως η μετάβαση έχει μετρήσιμη διάρκεια και δεν γίνεται με μηδενική διακοπή. Η μεταφορά σε σύμπλεγμα σε άλλον αποθηκευτικό χώρο Ceph είναι πειραματική: η εντολή την υποστηρίζει, αλλά δεν έχει αποδειχθεί από άκρη σε άκρη.

Το σύμπλεγμα εκτελεί το [k3s](https://k3s.io/), που εγκαθίσταται και διαχειρίζεται από το Rediacc.

## Έννοιες

| Έννοια | Αποθετήριο Docker | Αποθετήριο Kubernetes |
|---|---|---|
| Περιβάλλον εκτέλεσης | Απομονωμένος Docker daemon | Namespace σε σύμπλεγμα |
| Μεταβλητή περιβάλλοντος | `DOCKER_HOST` | `KUBECONFIG` |
| Αναπτύσσεται με | `renet compose` στο Rediaccfile | Τα αρχεία στο `manifests/`, που εφαρμόζει το `rdc repo up` |
| Fork | Αντίγραφο του αποθετηρίου | Αντίγραφο του namespace και των τόμων του |
| Αντίγραφο ολόκληρου του χώρου | Δεν ισχύει | `rdc cluster fork`, `rdc cluster migrate` |

Οι κόμβοι του συμπλέγματος καταχωρίζονται ως κανονικά μηχανήματα με όνομα `<cluster>-<pool>-<n>`. Οι εντολές κατάστασης και τερματικού λειτουργούν σε αυτούς χωρίς αλλαγές. Τα αντίγραφα σε χώρο αντιγράφων καλύπτουν μόνο αποθετήρια Docker: τα αποθετήρια ενός συμπλέγματος δεν περιλαμβάνονται.

## Δημιουργία αποθετηρίου σε σύμπλεγμα

Η θέση του αποθετηρίου καθορίζει το περιβάλλον εκτέλεσής του. Δεν υπάρχει επιλογή για τον τύπο.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Οι περισσότερες εντολές αποθετηρίου δέχονται αποθετήριο Kubernetes και βρίσκουν μόνες τους πού βρίσκεται: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` και οι υπόλοιπες. Για να χρησιμοποιήσετε απευθείας το `kubectl`:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Ανάπτυξη σε σύμπλεγμα

Το `rdc repo up` εφαρμόζει κάθε αρχείο του φακέλου `manifests/` του αποθετηρίου στο namespace του και έπειτα εκτελεί το `up()` του Rediaccfile. Οι υποφάκελοι δεν διαβάζονται. Το Rediaccfile δεν χρειάζεται εντολή για τα manifest:

```bash
up() { :; }
down() { :; }
```

Η `KUBECONFIG` είναι ορισμένη και στις δύο συναρτήσεις, ενώ η `DOCKER_HOST` όχι. Ένα Rediaccfile που περιέχει `renet compose` απορρίπτεται σε σύμπλεγμα, επομένως ένα Rediaccfile δεν μπορεί να εξυπηρετήσει και μηχάνημα και σύμπλεγμα. Το Rediacc δεν μετατρέπει ένα αρχείο compose σε manifest.

## Fork ενός αποθετηρίου

```bash
rdc repo fork orders --tag joseph
```

Η εντολή δημιουργεί το namespace `orders-joseph` στο ίδιο σύμπλεγμα, αντιγράφει όλους τους τόμους και αναπτύσσει τα φορτία εργασίας. Με token της Cloudflare, το URL του fork είναι ενεργό αμέσως, με το wildcard πιστοποιητικό του γονικού. Τα fork αντιγράφουν πάντα τα δεδομένα και χρειάζονται δευτερόλεπτα, όποιος κι αν είναι ο όγκος των δεδομένων. Για τα URL δείτε [Δικτύωση](/el/docs/networking).

## Fork ή μετακίνηση ολόκληρου συμπλέγματος

Οι λειτουργίες σε ολόκληρο το σύμπλεγμα ενεργούν σε όλο τον χώρο με όλα τα αποθετήριά του:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Το αντίγραφο είναι συνεπές ως προς την κατάρρευση, όπως μετά από διακοπή και επανεκκίνηση του ρεύματος. Από προεπιλογή, το fork ενός συμπλέγματος κρατά τις εγγραφές σε προσωρινό overlay (`--writes local`). Δώστε `--writes ceph` για μόνιμο κλώνο. Ο προορισμός ενός fork πρέπει να είναι διαφορετικό σύμπλεγμα, επειδή δύο συμπλέγματα δεν μπορούν να μοιράζονται τον ίδιο διακομιστή.

## Σχετικά

- [Συμπλέγματα Kubernetes](/el/docs/kubernetes-clusters): δήλωση, δημιουργία, κλιμάκωση και στιγμιότυπα
- [Πλατφόρμα Kubernetes](/el/docs/kubernetes-platform): αποθηκευτικός χώρος, διανομή, registry και URL
- [Δικτύωση](/el/docs/networking)
- [Αρχιτεκτονική](/el/docs/architecture)
