---
title: "Πλατφόρμα Kubernetes"
description: "Αποθηκευτικός χώρος, υποστηριζόμενες διανομές, μητρώο εικόνων, URL υπηρεσιών και ενσωματωμένο λογισμικό τρίτων για τα συμπλέγματα Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: el
sourceHash: "f8ee1ecee4d4011b"
---

# Πλατφόρμα Kubernetes

Αυτή η σελίδα περιγράφει τι παρέχει ένα σύμπλεγμα Rediacc κάτω από τα φορτία εργασίας: τον αποθηκευτικό χώρο, τη διανομή Kubernetes, τη λήψη εικόνων και τα URL των υπηρεσιών. Για τις εντολές, δείτε [Kubernetes](/el/docs/kubernetes) και [Συμπλέγματα Kubernetes](/el/docs/kubernetes-clusters).

## Αποθηκευτικός χώρος

Οι μόνιμοι τόμοι κάθε αποθετηρίου γίνονται fork ανεξάρτητα από τους άλλους, και ένα fork μοιράζεται τα αμετάβλητα δεδομένα με την πηγή του, άρα είναι έτοιμο σε δευτερόλεπτα. Υπάρχουν δύο backend:

- **Ceph.** Οι τόμοι είναι εικόνες μπλοκ Ceph. Το Rediacc δημιουργεί το pool Ceph έξω από το Kubernetes, και κάθε σύμπλεγμα και κάθε fork αποκτά δικό του namespace για απομόνωση. Το Ceph υποστηρίζει επίσης απλά αποθετήρια Docker.
- **Τοπικό.** Χωρίς Ceph, κάθε τόμος βρίσκεται στο datastore του μηχανήματος.

Δείτε την [Αναφορά διακομιστή](/el/docs/server-reference-storage) για τις εντολές του datastore.

## Διανομή

| Διανομή | Κατάσταση |
|---|---|
| k3s | Προεπιλογή, ενσωματωμένη και εγκατεστημένη από το Rediacc. Το Traefik και ο load balancer που περιλαμβάνει είναι απενεργοποιημένα υπέρ του proxy του Rediacc. |
| Εξωτερική | Δώστε το δικό σας kubeconfig. Οι έλεγχοι υγείας και η πρόσβαση με kubeconfig λειτουργούν, και οι εντολές κύκλου ζωής αναφέρουν ότι δεν εφαρμόζονται. |

Το fork και η μετεγκατάσταση συμπλέγματος αρνούνται να εκτελεστούν σε διανομή που δεν μπορεί να ενσωματώσει την κατάστασή της, με σαφές σφάλμα.

## Μητρώο εικόνων

Μια προαιρετική cache διέλευσης (pull-through) στους κόμβους ελέγχου αποφεύγει τα όρια ρυθμού και τις αρνήσεις λήψης από τα αρχικά μητρώα. Αποθηκεύει στην cache το docker.io, το ghcr.io και το quay.io. Ένα peer-to-peer mirror επιτρέπει στους κόμβους να μοιράζονται εικόνες που έχουν ήδη ληφθεί, και ενεργοποιείται με `rdc cluster create --embedded-registry`. Το μητρώο είναι μόνο cache, και τα fork και οι μετακινήσεις μεταφέρουν τις εικόνες που κρατά ήδη το σύμπλεγμα.

## URL υπηρεσιών

Τα URL των αποθετηρίων Kubernetes βάζουν το namespace στην αριστερότερη ετικέτα και το σύμπλεγμα στη δεύτερη:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Τα namespace και τα fork κληρονομούν το πιστοποιητικό wildcard και την εγγραφή DNS του γονικού, άρα τα URL των fork λειτουργούν αμέσως. Ο router ανακαλύπτει υπηρεσίες με annotations `rediacc.*`, το αντίστοιχο στο Kubernetes των ετικετών του Docker. Δείτε [Δικτύωση](/el/docs/networking).

## Λογισμικό τρίτων

Το Rediacc διανέμει αρκετά εκτελέσιμα τρίτων, ανάμεσά τους το k3s. Εμφανίστε τις εκδόσεις, τις άδειες χρήσης και τα URL του πηγαίου κώδικά τους:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Σχετικά

- [Kubernetes](/el/docs/kubernetes)
- [Συμπλέγματα Kubernetes](/el/docs/kubernetes-clusters)
- [Αρχιτεκτονική](/el/docs/architecture)
