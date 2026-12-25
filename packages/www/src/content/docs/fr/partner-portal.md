---
title: Portail partenaire
description: "Les pages des partenaires revendeurs, le programme d'apporteurs d'affaires, l'espace des agents commerciaux, les gains et le classement."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: fr
sourceHash: "4b54a5a125460a9c"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Portail partenaire

Le portail partenaire est la partie du portail web destinée aux membres du programme partenaire de Rediacc, sous **/account/partner**. Il couvre l'adhésion au programme, la certification, la gestion des clients et des licences de test, ainsi que l'enregistrement d'affaires et la construction d'offres. Une personne qui appartient à la fois au programme et à un compte ordinaire en choisit un à la connexion et peut basculer depuis la barre latérale. Un compte extérieur au programme voit un avis indiquant qu'un accès partenaire est nécessaire. Les clients, les affaires et les offres sont décrits dans [Clients, affaires et offres des partenaires](/fr/docs/partner-portal-customers).

Le programme d'apporteurs d'affaires et le rôle d'agent commercial ont leurs propres pages sous **/account/partner-program**, décrites à partir de [Rejoindre le programme d'apporteurs d'affaires](#join-the-referral-program). Ces pages apparaissent lorsque le programme est ouvert.

## Rejoindre le programme

1. Ouvrez le lien de l'e-mail d'invitation. Il mène à **/account/partner/invite/accept**.
2. Le lien fait rejoindre l'organisation partenaire et continue vers le portail.

Un lien sans son token, expiré ou déjà utilisé affiche une explication. Un administrateur partenaire peut envoyer une nouvelle invitation. Cette invitation relève du programme revendeurs. Le programme d'apporteurs d'affaires se rejoint directement dans le portail.

## Tableau de bord, équipe et profil

| Page | Chemin | Usage |
|---|---|---|
| Tableau de bord | `/account/partner` | Progression du niveau avec les exigences du niveau suivant, un avertissement lorsque des certificats expirent sous 30 jours, les affaires récentes, les réussites et la série d'entraînement |
| Équipe | `/account/partner/team` | Membres et invitations en attente. Les administrateurs partenaires peuvent **Inviter un membre** par e-mail professionnel, **Retirer** un membre et **Annuler** une invitation. Les autres membres ne voient que la liste |
| Profil public | `/account/partner/profile` | La fiche dans l'annuaire public Trouver un partenaire. L'inscription est facultative. Les champs sont le nom d'affichage, la description, l'URL du logo, les pays, les langues et les services. **Enregistrer la fiche** les stocke |
| Accord | `/account/partner/agreement` | L'accord de revendeur en anglais et en allemand, à lire, à signer et à télécharger. La page apparaît dès que Rediacc l'a ouverte. Seul le propriétaire ou un administrateur de l'organisation peut signer, et rien ne s'arrête sans signature |

Un administrateur approuve chaque fiche, et modifier un champ public la renvoie en approbation. Seul un administrateur partenaire peut modifier.

## Se faire certifier

1. Ouvrez **/account/partner/study**. Trois parcours (vente, technique et clustering) sont des suites de modules.
2. Ouvrez un module. Sa leçon contient des activités interactives, et **Marquer comme terminé** se déverrouille une fois chaque activité essayée.
3. Lorsque les modules d'un parcours sont terminés, **Passer l'examen** devient l'étape suivante.
4. Ouvrez **/account/partner/exam/:track** et sélectionnez **Démarrer l'examen**. L'examen comporte 20 questions en 30 minutes. **Soumettre l'examen** le note.
5. Un score de 10 ou plus est réussi et délivre un certificat standard. Un score de 17 ou plus délivre le certificat Pro. Après un échec, la vue des résultats recommande des modules à revoir.

L'entraînement quotidien, **/account/partner/drill**, est de cinq questions par jour sans minuteur. Une mauvaise réponse ne coûte rien, chaque réponse affiche une explication et le récapitulatif montre la série actuelle et la plus longue.

## Certificats

La page **/account/partner/certificates** liste les certificats avec le numéro, le titulaire, le parcours, les dates et le statut. **Télécharger le PDF** en enregistre un, et **Copier le lien de vérification** donne un lien que tout le monde peut ouvrir. Les dates de renouvellement déclenchent les avertissements du tableau de bord.

La page publique **/account/verify** vérifie un numéro de certificat, et **/account/verify/:certificateNumber** ouvre directement le résultat. Aucune connexion n'est nécessaire. Elle affiche le titulaire, le parcours, le programme, le statut et les dates, ou indique que le numéro est introuvable.

## Aide à la vente

L'index **/account/partner/enablement** rassemble des arguments et des guides : ce qu'est Rediacc, un argumentaire éclair, les capacités principales, un guide de premier rendez-vous, la gestion des objections, le positionnement concurrentiel, un sélecteur de solutions, produit contre services et une explication des tarifs. Chaque sujet s'ouvre à **/account/partner/enablement/:slug**.

## Rejoindre le programme d'apporteurs d'affaires

Lorsque le programme est ouvert, une organisation peut devenir apporteur d'affaires sur **/account/partner-program/join**. Seul un propriétaire ou un administrateur de l'organisation peut postuler. La page suit cinq étapes :

1. **Pays** : où l'entreprise est immatriculée et depuis quel pays l'activité de partenaire est principalement exercée, ainsi que le type d'activité, indépendant ou société. Les deux pays doivent être ouverts. La page signale quand l'un ne l'est pas, et rien n'est alors enregistré. Certains pays demandent une confirmation ou un numéro d'immatriculation. La page montre ce qui s'y applique, et les réponses font partie du contrat.
2. **Entreprise** : nom, site web et numéro de TVA ou d'immatriculation.
3. `Ce que vous gagnez` : la grille des commissions, le bonus, le plafond et les règles sur une page, avec les montants en vigueur.
4. **Règles** : cinq courtes questions, à retenter autant que nécessaire.
5. **Contrat** : nom, fonction et confirmation du pouvoir de signature. Le portail peut d'abord demander une vérification d'identité.

Le contrat a un texte anglais et un texte allemand, et un sélecteur affiche l'un ou l'autre. Les deux sont signés ensemble et figurent dans un seul PDF. Le texte anglais fait foi. Là où le texte allemand est plus favorable au partenaire, celui-ci peut s'en prévaloir. À côté de la signature se trouve une question qui ne fait pas partie du contrat : le [classement](#leaderboard-and-leaving-it) peut-il afficher un nom ? Rien n'est choisi d'avance, et la signature est possible avec Oui comme avec Non.

Une demande peut attendre, par exemple l'examen par une personne, une place libre ou la vérification de la TVA. La page indique le motif et l'étape suivante. Une demande refusée affiche ce que la personne chargée de l'examen a écrit et la date à partir de laquelle postuler à nouveau. Après la signature, une page de bienvenue affiche le lien et le code personnels et propose le contrat signé. Un partenaire dont le contrat a pris fin peut rejoindre à nouveau le programme depuis la page d'accueil. Les vérifications recommencent, et lorsque Rediacc a mis fin au contrat précédent, ou que l'historique mérite un examen, une personne décide d'abord.

## Accueil apporteur d'affaires et lien

La page **/account/partner-program** est l'accueil d'un apporteur d'affaires. Elle affiche le lien et le code personnels avec des boutons de copie, ainsi qu'un message prêt à l'emploi qui dit ouvertement que l'expéditeur est rémunéré. Un partenaire le précise partout où il partage le lien ou le code, et n'envoie aucun e-mail à froid et ne passe aucun appel à froid. Seuls un propriétaire ou un administrateur de l'organisation voient cette page. Les commissions, le préavis et les règles de versement viennent de la version signée du contrat : de nouveaux montants ne s'appliquent à un partenaire qu'après une nouvelle signature. Un bandeau demande cette signature, et les exemplaires signés se téléchargent ici.

Une entreprise compte lorsqu'elle s'inscrit par le lien ou saisit le code sur sa page d'abonnement. Le code est accepté dans le délai qui y est indiqué, compté à partir de la première inscription de cette entreprise, et seulement avant son premier paiement. Une entreprise compte comme un seul client, même avec plusieurs comptes, par exemple avec le même propriétaire, le même domaine d'e-mail professionnel ou le même numéro de TVA. Quand deux partenaires présentent la même entreprise, la mise en relation la plus ancienne compte. Le client voit une mention nommant le partenaire. La liste des mises en relation affiche un statut et la commission acquise, sans données privées du client.

| Statut | Signification |
|---|---|
| Inscrit | Le client a un compte. Rien n'est encore acquis |
| Commandé | Une commande existe. La commission suit le paiement |
| En cours de paiement | Le client paie en plusieurs fois et la commission augmente à chaque paiement |
| Payé | Le client a payé |
| Non comptée | Pas de commission. La ligne donne le motif, par exemple qu'un autre partenaire est passé avant |

Un compte partenaire suspendu ou clos conserve sa liste, et la page explique ce que cela change pour le lien.

Certaines mises en relation ne peuvent pas donner de commission, car le partenaire a aussi un devoir envers le client. Avant le premier paiement, la page pose donc quelques questions, par exemple si le partenaire décide de l'achat chez un client ou le conseille contre rémunération. Un oui n'est pas une accusation. Une personne l'examine et en parle avec le partenaire. Si quelque chose change, il est possible de répondre à nouveau. Une fois par an, la page demande aussi si la plus grande partie des revenus professionnels vient de Rediacc. Aucune commission n'est perdue à cause de cette réponse.

## Gains et relevés

La page **/account/partner-program/earnings** montre ce qui est acquis, ce qui figurera sur le prochain relevé, ce qui est reporté et ce qui est payé, avec la date du prochain relevé. Il y a un relevé par mois, et l'argent arrive au plus tard le dernier jour du mois suivant. Chaque relevé peut être consulté ou téléchargé en PDF, et une correction y figure avec son motif.

Les commissions sont calculées en dollars américains et versées en euros. Le relevé utilise le dernier taux de la Banque centrale européenne avant sa date. Ensuite, le montant en euros ne change plus.

Pour un apporteur d'affaires, un montant inférieur au versement minimal indiqué sur la page est reporté et n'est pas perdu. Il est versé au moins une fois par an, avec le relevé de décembre, ou avec le prochain relevé si le partenaire le demande sur la page. Un agent commercial n'a pas de montant minimal.

Quand un client est remboursé, la commission d'un apporteur d'affaires peut baisser. Pour un client, elle ne dépasse jamais une part fixe de l'argent que Rediacc conserve. Le contrat indique cette part, et un petit remboursement ne change souvent rien. Le relevé montre ce qui a été reçu, rendu et conservé, et le maximum que la commission peut alors atteindre. La commission d'un agent commercial ne baisse que si la raison du remboursement ne venait pas de Rediacc.

Chaque relevé vaut aussi facture, sauf si le partenaire choisit **Je veux envoyer mes propres factures**. À partir du relevé suivant, le partenaire envoie alors une facture en PDF à contact@rediacc.com et saisit son numéro sur la page du relevé. Le paiement attend ce numéro.

**Signaler un problème** sur un relevé envoie un court message à une personne, jusqu'à la date qui y est indiquée, même après le paiement. Cela n'arrête pas le paiement du montant figurant sur le relevé. Seule la partie en question attend la réponse.

**Contester la facture** est autre chose, et n'est pas nécessaire pour un montant erroné. La loi permet au partenaire de s'opposer au relevé en tant que facture. Le document cesse alors aussitôt d'être une facture, et la page ne permet pas de revenir en arrière. Le montant est tout de même payé. Le partenaire établit sa propre facture et saisit son numéro sur la page du relevé.

## Données fiscales et de versement

Une carte de la page des gains contient la raison sociale ou le nom légal, l'adresse et le pays, le numéro de TVA ou fiscal, l'assujettissement à la TVA, le titulaire du compte, l'IBAN et un BIC facultatif. Un versement exige que ces données soient complètes. L'enregistrement demande une vérification d'identité. Ensuite seuls les quatre derniers caractères du numéro fiscal et de l'IBAN s'affichent, et un champ laissé vide conserve la valeur enregistrée. Chaque changement du compte bancaire ou de son titulaire envoie aussi un e-mail aux propriétaires et administrateurs de l'organisation.

Le compte bancaire doit être au nom du partenaire ou de sa société. Un compte à un autre nom est d’abord examiné par une personne de Rediacc, et le partenaire reçoit un e-mail. L’argent reste au partenaire. Le premier paiement vers un nouveau compte attend au moins deux jours et au plus sept jours, et Rediacc appelle le partenaire avant de l’envoyer. Cela protège l’argent du partenaire.

## Calculateur

La page **/account/partner-program/calculator** montre ce que rapporte une commande. Elle prend le forfait, le nombre de licences, la facturation mensuelle ou annuelle et une remise facultative. Le résultat donne le prix de la première année, la commission et le maximum que la commande peut rapporter. Un apporteur d'affaires voit aussi les paliers de bonus. Un partenaire ayant les deux rôles choisit celui à afficher. Les revendeurs chiffrent leurs forfaits dans le générateur d'forfaits. Un partenaire signataire voit les montants de la version signée. Une grosse commande d'un client présenté est vendue directement par Rediacc et rapporte la commission la plus élevée, sauf si un revendeur avait enregistré ce client auparavant.

## Agents commerciaux

On devient agent commercial sur invitation. La page **/account/partner-program/agent** montre l'étape en cours :

1. **Postuler** en indiquant le nombre de salariés et où le voir, la voie d'accès (apporteur d'affaires dont les clients ont payé, ou entreprise établie), les deux pays avec leurs questions, les données de la société, quelques questions sur l'expérience et des références. Les agents sont des sociétés d'au moins 3 salariés. Une entreprise plus petite voit le chemin vers le programme d'apport d'affaires, et rien n'est enregistré. Une personne lit chaque candidature.
2. Passer l'[entretien](#agent-interview).
3. Accepter l'invitation avant la date affichée, en lisant et signant le contrat. Rediacc signe ensuite, et le PDF peut être téléchargé. Les deux langues et la question sur le nom fonctionnent comme dans le [programme d'apporteurs d'affaires](#join-the-referral-program).

Un agent actif trouve une carte avec son lien et son code personnels, ses gains, des liens vers les relevés et le calculateur, ses clients, la documentation à lire avant de parler aux clients et son contrat. Les exemplaires signés peuvent être téléchargés. Une fois par an, une courte déclaration confirme que l'activité reste indépendante. Une nouvelle version du contrat est présentée pour lecture et signature.

Parfois, un client vient grâce au travail d'un agent, mais sans le lien ni le code, ou d'autres y ont aussi pris part. L'agent peut signaler ce client sur la même page, même après la fin du contrat. Elle demande le nom, l'adresse e-mail du compte, le jour du premier contact et ce que l'agent a fait. L'agent prévient le contact chez le client avant d'envoyer le signalement. Une personne décide et donne le motif. Si un autre partenaire a ce client, l'agent peut recevoir une part.

## Entretien d'agent

La page **/account/partner-program/interview** s'adresse à un candidat invité, et la page agent y renvoie. Un accueil explique le déroulement, et un texte de consentement précède toute question. Les réponses peuvent être orales ou écrites. Les deux voies posent les mêmes questions et comptent autant.

À l'oral, une IA parle avec le candidat, pas une personne. Un test du micro vient d'abord, et l'entretien peut s'arrêter à tout moment pour continuer par écrit. Le brouillon écrit est enregistré pendant la saisie, et les réponses envoyées ne peuvent plus être modifiées.

Une personne lit les réponses et décide. Il n'y a pas de note. Les réponses sont conservées sous forme de texte jusqu'à la date indiquée, et le son n'est pas conservé. La même page permet de les télécharger ou de les supprimer. Si la candidature n'est pas encore tranchée, elle revient à une personne, qui peut inviter le candidat à un nouvel entretien. Après un entretien oral, le candidat peut lire le texte transcrit et signaler ce qui y est faux, jusqu'à la décision.

## Préavis

Chaque partie peut mettre fin à un contrat signé. Un propriétaire ou un administrateur résilie dans le portail avec **Résilier**, sur l'accueil d'apporteur ou la page agent. Le portail affiche d'abord la date de fin et peut demander une vérification d'identité. Une résiliation par lettre ou e-mail compte aussi, et une personne de Rediacc l'enregistre. Jusqu'à la date de fin, tout continue comme avant. Le préavis et les règles applicables ensuite figurent dans le contrat, qui reste disponible en PDF. Un agent commercial qui résilie lui-même peut perdre un paiement en fin de contrat : cet article mérite d'être lu avant.

Après la fin, le lien et le code ne comptent plus de nouveaux clients, la liste des mises en relation reste visible et les commissions acquises restent dues. Un retour est possible plus tard, et parfois une personne décide d'abord.

Un compte ne peut pas être fermé tant qu'un contrat est en cours, que de l'argent reste dû ou qu'un client présenté peut encore rapporter une commission. Après la fin d'un contrat d'apporteur d'affaires, le propriétaire peut attendre ces commissions, ou y renoncer et fermer le compte tout de suite. Cette renonciation est définitive. Il n'est pas possible de renoncer à la commission d'un agent commercial : ce compte reste donc ouvert tant qu'une commission peut encore naître.

## Classement et comment le quitter

La page **/account/partner-program/leaderboard** montre la progression personnelle et les badges. Quand assez de partenaires participent, elle ajoute une comparaison, puis des étapes communes, et plus tard les dix premiers partenaires, chacun avec une fourchette de clients. Un nom n'apparaît que si le partenaire a dit oui. Les autres figurent comme « Partenaire ». Cette liste ne commence qu'après un préavis avec aperçu. La page n'affiche jamais d'argent ni l'identité des clients.

La question sur le nom est posée à la signature. Le partenaire choisit le nom affiché, qui peut différer du nom de l'entreprise. La réponse se change sur cette page à tout moment en un clic, et ne change rien au contrat ni à la rémunération. Une personne chez Rediacc peut retirer un nom, par exemple s'il appartient à une autre entreprise. La page affiche alors le motif, et le partenaire peut choisir un autre nom.

**Quitter le classement** retire un partenaire de ce que voient les autres, immédiatement et à tout moment. Le contrat et les commissions ne changent pas, et **Revenir** permet de revenir.

## Chat partenaires

Sur la page **/account/partner-program/chat**, une IA répond aux questions sur le produit et le programme partenaire à partir de la documentation publique et des guides de vente, avec des liens vers ses sources. Elle peut se tromper : les pages liées méritent une vérification. Les questions fonctionnent mieux en anglais. Les noms de clients et les secrets n'ont pas leur place dans le chat, et la page précise le traitement du texte. Le chat est réservé aux partenaires actifs.

## Parrainer et gagner

La page **/account/refer** s'adresse aux clients professionnels. Un partenaire actif partage plutôt son lien partenaire. Elle est décrite dans [Abonnement et licences](/fr/docs/subscription-licensing#refer-and-earn).

## Voir aussi

- [Clients, affaires et offres des partenaires](/fr/docs/partner-portal-customers)
- [Administration des partenaires](/fr/docs/admin-portal-partners)
- [Abonnement et licences](/fr/docs/subscription-licensing)
