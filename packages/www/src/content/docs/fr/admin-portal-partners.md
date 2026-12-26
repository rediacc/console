---
title: Administration des partenaires
description: Comment les administrateurs root gèrent les partenaires, les candidatures, les affaires, les devis, les certificats, les examens et les licences de test.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: fr
sourceHash: "71e49d883362ae99"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Administration des partenaires

Ces pages réservées à root, sous **/account/admin**, font fonctionner le programme partenaires. Le côté partenaire est décrit dans [Portail partenaire](/fr/docs/partner-portal).

## Partenaires et candidatures

| Page | Chemin | Usage |
|---|---|---|
| Partenaires | `/account/admin/partners` | Liste des partenaires actifs avec entreprise, niveau et date d'adhésion. Filtrez par niveau et par statut |
| Détail du partenaire | `/account/admin/partners/:id` | **Modifier le niveau**, suspendre et réactiver, approuver l'inscription à l'annuaire public, remplacer les limites de licences de test, liste de conformité, membres, certificats et affaires |
| Candidatures | `/account/admin/partner-applications` | File des demandes d'adhésion. **Examiner** affiche les détails. **Approuver** crée l'organisation partenaire et envoie un lien de connexion par e-mail. **Rejeter** exige un motif que le candidat voit |

Le niveau effectif retombe à Registered lorsqu'un partenaire Silver ou supérieur n'a pas deux certificats valides.

Un partenaire atteint un niveau supérieur avec ses commandes payées des 12 derniers mois et des certificats valides. La liste et la page du partenaire montrent qui a atteint un niveau et qui se trouve sous le montant du sien. Une personne décide. Un niveau au-dessus de ce qui est atteint demande un motif, et un niveau inférieur ne commence qu'après le préavis de l'accord de revendeur. Le partenaire reçoit un e-mail et garde le niveau s'il atteint de nouveau le montant avant ce jour.

## Affaires et devis

| Page | Chemin | Usage |
|---|---|---|
| Affaires | `/account/admin/partner-deals` | File des affaires enregistrées. Un domaine enregistré par plus d'un partenaire est signalé comme conflit. **Approuver** démarre la fenêtre de protection de 90 jours. **Rejeter** exige un motif. Un devis émis affiche son état d'octroi avec **Accorder manuellement** si nécessaire. L'approbation est refusée tant qu'un autre enregistrement retient le client. |
| Devis | `/account/admin/partner-quotes` | Devis émis par l'ensemble des partenaires avec validité et état. Le prix pour le client et la marge du partenaire ne sont jamais affichés. Le client n'apparaît qu'avec une affaire enregistrée. Filtrez par partenaire et selon que la licence a été accordée ou non |
| Détail du devis | `/account/admin/partner-quotes/:id` | Ce que le partenaire commande et ce qu'il paie à Rediacc, affaire liée et client. Sans affaire enregistrée, le nom du client ne s'ouvre qu'après l'indication d'un motif, qui est enregistré |

Sur la page de détail du devis, **Enregistrer le paiement et accorder la licence** fait passer l'abonnement du client à l'édition du devis une fois le paiement reçu. L'octroi est irréversible, et une licence de test active est remplacée.

## Services inclus

La page du devis, `/account/admin/partner-quotes/:id`, liste les services inclus du devis. Rediacc les fournit, ou convient d'une rémunération fixe avec un partenaire certifié :

1. Répondre à la demande d'un partenaire, ou choisir un partenaire et sélectionner **Demander à ce partenaire**. L'autre partie doit accepter.
2. Quand le client a confirmé la prestation par écrit, sélectionner **Le client a confirmé** et noter le jour et l'endroit où se trouve la confirmation.
3. Quand la facture du partenaire est payée à la banque, sélectionner **Facture payée** et noter le jour et la référence bancaire. Le portail n'envoie pas d'argent.

**Retirer** met fin à l'accord quand un partenaire ne fournit pas le service. Rediacc le fournit alors ou sollicite un autre partenaire. Les demandes, les factures à payer et les prestations en retard figurent en haut de `/account/admin/partner-quotes`.

## Certification

| Page | Chemin | Usage |
|---|---|---|
| Banque de questions | `/account/admin/question-bank` | Créez et modifiez les questions d'examen par parcours, sujet et difficulté, avec options, bonne réponse et explication. **Désactiver** retire une question des nouveaux examens et laisse les tentatives antérieures consultables |
| Certificats | `/account/admin/certificates` | Certifications de l'ensemble des partenaires, filtrables par partenaire. **Révoquer** retire un certificat immédiatement |
| Versions du catalogue | `/account/admin/catalog-versions` | Catalogues publiés du générateur d'offres. **Voir** affiche une version. Publiez-en une nouvelle en collant son JSON, qui est validé avant l'enregistrement |

## Suivi des licences de test

La page **/account/admin/evals** liste les licences de test émises par les partenaires, avec partenaire, client, offre, dates d'émission et d'expiration. Filtrez par statut et par licences expirant dans les sept jours. **Révoquer** met fin à une licence de test, suspend l'abonnement du client et libère l'une des places du partenaire pour les licences de test.

## Exploitation du programme partenaire

La page **/account/admin/partner-program** pilote le programme d'apporteurs d'affaires et le rôle d'agent commercial. Elle propose des onglets pour les dossiers du jour, les partenaires, les agents, l'argent, les réglages, les interrupteurs et les contrats. Chaque partie reste désactivée tant que l'opérateur ne l'active pas, et un onglet indique l'interrupteur requis.

## Liste du jour

L'onglet **Today** liste les dossiers qui attendent une personne. Chaque décision exige un motif, que le partenaire peut lire en cas de refus. Un candidat refusé peut être autorisé à postuler de nouveau.

| Dossier | Décision |
|---|---|
| Souhaite rejoindre | Approuver ou refuser une entreprise |
| Premier paiement | Un regard sur chaque partenaire avant le premier versement |
| Candidat agent | Inviter à l'entretien ou refuser |
| Réponses annuelles d'agent | Les accepter ou noter qu'elles ne sont pas acceptées |
| Suspendre un partenaire | Suspendre ou maintenir actif |
| Versement retenu | Le libérer ou le maintenir retenu |
| Question sur un relevé | Le partenaire a raison, ou le relevé est juste. Le montant du relevé est payé à temps dans les deux cas |
| Opposition à une facture | Noter qui avait raison. Le document n'est plus une facture, le partenaire envoie la sienne et le montant est tout de même payé |
| TVA à éclaircir ou numéro de petite entreprise de l'UE | Régler la donnée manquante ou vérifier le numéro |
| Solde négatif | Demander l'argent au partenaire ou le déduire des commissions suivantes |
| Récompense pour un parrainage | L'accorder ou non, lorsque les deux comptes se sont inscrits depuis la même adresse internet |
| Un agent signale un client | Compter ou non le client pour l'agent. Si un autre partenaire a ce client, interroger d'abord les deux et choisir la part |
| Une pause se termine bientôt | Mettre fin à la pause ou la laisser continuer pour l'instant |
| Conflit d'intérêts | Parler au partenaire, puis autoriser la commission ou retenir l'argent |
| Vit surtout de Rediacc | Noter si le contrat convient toujours. Le partenaire ne perd aucune commission |
| Paiement ou remboursement du client d'un partenaire | Noter si quelque chose ne va pas. Rien d'autre ne se passe automatiquement |
| Obligation d'un pays | La consigner comme faite ou non résolue. Aucun paiement n'attend |
| Déménagement ou faits changés | Reprendre les nouveaux pays et réponses, ou laisser les anciens. Rien ne prend fin tout seul |
| À qui est ce compte bancaire ? | Autoriser les paiements sur ce compte ou en demander un autre. Aucun argent n’y va avant la décision |

## Partenaires du programme et agents

L'onglet **Partners** liste les partenaires avec rôle, statut, version du contrat, mises en relation et commissions pas encore versées, et affiche la limite de partenaires actifs. Une ligne propose **Suspend**, **End the suspension**, **End the agreement** et **A customer forgot the code**. Le lien d'un partenaire suspendu ne compte plus de nouveaux clients, et l'argent déjà acquis reste payé. La levée d'une suspension permet de créditer les inscriptions faites pendant la pause. Un contrat prend fin après le préavis, y compris pour une résiliation reçue par lettre ou e-mail, ou immédiatement pour un motif grave. Un code oublié est crédité à partir du jour de l'inscription : demander d'abord au client qui l'a amené. Une suspension a une durée maximale, et un dossier dans l'onglet **Today** pose la question avant son terme.

L'onglet **Agents** montre les candidatures et leurs réponses. Une fiche montre ce qui a été vérifié : à partir de 10 salariés et sans point ouvert, il ne reste qu'un clic ; de 3 à 9, les points ouverts viennent d'abord. Une personne décide toujours. **Invite** n'envoie l'invitation que si la réserve couvre ce qui pourrait être dû à la fin du contrat.

## Argent et réserve

L'onglet **Money** enregistre les paiements et n'en envoie aucun. Le virement se fait d'abord à la banque, puis **Mark as paid** enregistre la date et la référence bancaire. Le compte bancaire peut y être affiché, et chaque consultation est journalisée. Un compte modifié est vérifié auprès du partenaire par un numéro de téléphone ou une adresse connus auparavant. **Recorded by mistake** annule un enregistrement uniquement si l'argent n'a pas quitté la banque, et plus une fois qu'un relevé ultérieur est émis. **Correct an amount** et **Count a customer of another region for a partner** ajoutent une ligne au prochain relevé du partenaire. L'onglet liste aussi les factures payées auxquelles il manque une donnée pour la commission, et les récompenses de parrainage d'amis, qui peuvent être reprises. La réserve des agents montre le montant mis de côté, nécessaire et libre, et une écriture est saisie après le mouvement de l'argent. Avec l'identifiant d'un client, l'onglet affiche aussi son lien de parrainage. Ce lien peut être désactivé après un manquement aux conditions, puis réactivé. Un cas décidé peut être signalé comme contesté ; il est alors conservé jusqu'à la fin du litige.

Le montant en euros est celui du relevé, à son taux de la Banque centrale européenne. Le taux est lu chaque jour, et un taux manquant peut être saisi à la main. **Hold** retient un versement, et le partenaire lit le motif. L'onglet montre aussi l'argent que des partenaires ont été priés de rendre, et les commissions aux partenaires à l'étranger pour la déclaration de TVA. Un remboursement à un client s'enregistre sur la [page des factures](/fr/docs/admin-portal#invoices), et la commission suit d'elle-même.

Les versements vont seulement sur un compte au nom du partenaire ou de sa société. Si le titulaire n’est aucun des noms que nous connaissons, les versements attendent que vous décidiez le cas **À qui est ce compte bancaire ?** dans l’onglet **Aujourd'hui**. Un ancien compte déjà utilisé pour un paiement reste utilisable. Le même compte chez deux partenaires ouvre aussi un cas, et aucun des deux n’apprend l’existence de l’autre. Le premier paiement vers un nouveau compte attend jusqu’à sept jours, au plus tard jusqu’au jour où il est dû, mais toujours au moins deux jours après la modification, et nécessite un appel au partenaire, noté dans l’onglet. D’ici là, le nouveau compte n’est pas affiché.

## Réglages du programme

L'onglet **Settings** charge d'abord la version 1 à partir des conditions écrites. Les pays dont les règles ont été lues y sont ouverts, chacun avec ses conditions. Chaque changement ultérieur est une nouvelle version qui débute immédiatement ou à une date future, et l'historique conserve les précédentes. Les montants déjà acquis ne changent pas. Un pays ouvre après lecture de ses règles dans le texte officiel, avec la date, le lecteur, le lien et les personnes admises. Un partenaire conserve les paramètres repris par la version du contrat signée. De nouveaux montants ou préavis n'atteignent les partenaires que par un nouveau contrat, et l'onglet **Agreements** avertit tant que les paramètres et le texte publié diffèrent.

## Interrupteurs

Avant d'activer, la liste des prérequis s'affiche. La désactivation prend effet immédiatement et ne supprime rien. Le classement peut aussi être mis en pause ici. Un historique dans le même onglet montre qui a activé ou désactivé chaque partie. Tant que le classement est activé, l'onglet liste aussi les noms que des partenaires ont accepté de montrer. **Take back** retire un nom immédiatement, par exemple s'il appartient à une autre entreprise. Le partenaire lit le motif, figure comme « Partenaire » et peut choisir un autre nom.

| Interrupteur | Ce qu'il ouvre |
|---|---|
| Joining | Les candidatures d'apporteurs d'affaires |
| Signing | La signature des contrats |
| Sales agents | Candidatures, invitations et contrats d'agents |
| Reseller agreement | L'accord que les revendeurs lisent et signent dans le portail |
| Calculators | Le calculateur de rémunération |
| Recording earnings | Les commissions enregistrées lors des paiements clients |
| Payouts | Les relevés et versements |
| Invite a friend | Le parrainage des clients |
| Interviews | Les entretiens d'agents |
| Leaderboard | La comparaison entre partenaires |
| Partner chat | Le chat IA pour partenaires |

## Contrats

L'onglet **Agreements** ajoute un texte en brouillon et le publie après lecture. Un texte publié ne change jamais, et une nouvelle version peut exiger une nouvelle signature. Les contrats d'apporteur sont signés automatiquement pour Rediacc. Les contrats d'agent sont signés à la main après l'agent. Les fichiers signés peuvent être téléchargés, et une copie issue d'un service de signature externe peut être enregistrée. Un brouillon reprend dans son annexe les montants et les délais d'une version des paramètres. Chaque version a un texte anglais et un texte allemand avec les mêmes sections numérotées, et le PDF signé contient les deux. Le texte anglais fait foi, et un partenaire peut se prévaloir du texte allemand là où il lui est plus favorable.

## Entretiens d'agents

La page **/account/admin/partner-program/interviews** liste les entretiens avec candidat, date, oral ou écrit, et état. La vue détaillée montre les réponses sous chaque question avec des citations, les questions sans réponse et l'entretien complet. Une IA ne fait que classer les propos et n'attribue aucune note. Une personne approuve ou refuse avec un motif que le candidat voit.

## Voir aussi

- [Portail d'administration](/fr/docs/admin-portal)
- [Portail partenaire](/fr/docs/partner-portal)
