import type { RespondentWords } from "./en";

/** French. Translated by a computer; not yet checked by a fluent speaker (LANGUAGES.fr.reviewed). */
export const fr: RespondentWords = {
  pageTitle: "Votre avis",
  loading: "Chargement…",
  wouldLikeViews: "{org} aimerait connaître votre avis.",
  instructions: "Pour chaque affirmation, indiquez à quel point vous êtes d'accord.",
  promise:
    "Vos réponses sont regroupées avec celles de toutes les autres personnes. Les résultats ne sont affichés que lorsqu'au moins 5 personnes ont répondu, et personne ne peut voir quelles réponses sont les vôtres.",
  welcomeBack: "Heureux de vous revoir. Vos réponses précédentes sont déjà remplies ci-dessous.",
  closesOn: "Cette enquête se termine le {date} (votre heure locale).",
  addToCalendar: "Ajouter la date de fin au calendrier",
  calendarNote: "Si cette date change, ajoutez-la de nouveau. Les calendriers ne se mettent pas à jour tout seuls.",
  language: "Langue",
  computerTranslated:
    "Les textes propres à Talentz sur cette page, comme les boutons et l'avis de confidentialité, ont été traduits par un ordinateur et n'ont pas été vérifiés par une personne. Si quelque chose n'est pas clair, demandez à la personne qui vous a envoyé cette enquête.",
  commentsByLanguage:
    "Cette enquête est proposée en plusieurs langues. Les commentaires dans une langue ne sont affichés que lorsqu'au moins 5 personnes ont écrit des commentaires dans cette langue. Talentz déduit la langue à partir des mots et peut donc parfois se tromper.",
  noticeTitle: "Avis de confidentialité : ce qui est recueilli et qui le voit",
  noticeCollectHeading: "Ce que nous recueillons",
  noticeCollect:
    "Vos réponses aux questions, les commentaires que vous écrivez, le groupe auquel vous avez été ajouté(e) (une équipe ou un site, par exemple) s'il y en a un, et la date d'envoi de vos réponses. L'heure n'est pas enregistrée.",
  noticeProgress:
    "Pendant que vous répondez, votre progression est enregistrée avec votre lien privé pour que vous puissiez y revenir. Lorsque vous envoyez vos réponses, cette copie est supprimée et vos réponses sont conservées sans votre nom ni votre adresse e-mail.",
  noticeWhoHeading: "Qui voit quoi",
  noticeWho: "{org} ne voit que des résultats regroupés. Rien n'est affiché pour un groupe tant qu'au moins 5 personnes de ce groupe n'ont pas répondu.",
  noticeComments:
    "Les commentaires sont affichés mot pour mot, mais sans nom. N'écrivez rien qui permettrait de savoir qui vous êtes et ne nommez personne d'autre.",
  noticeAi:
    "{org} utilise un service d'intelligence artificielle de son choix pour regrouper les commentaires par thème. Les noms, adresses e-mail et numéros de téléphone sont retirés des commentaires avant leur envoi, et seulement lorsqu'au moins 5 personnes ont répondu.",
  noticeLanguage:
    "La langue que vous choisissez n'est pas enregistrée. Les commentaires dans une langue restent masqués tant qu'au moins 5 personnes n'ont pas écrit dans cette langue.",
  noticeEmailHeading: "Votre adresse e-mail",
  noticeEmail:
    "Elle sert uniquement à vous envoyer ce lien privé et des rappels, et à noter si votre lien a été utilisé afin qu'il ne puisse pas servir deux fois. Une fois vos réponses envoyées, rien ne les relie à votre adresse e-mail.",
  noticeQuestionsHeading: "Questions",
  noticeContact: "Si vous avez des questions sur cette enquête ou sur vos données, voici le contact : {contact}.",
  noticeNoContact: "Si vous avez des questions sur cette enquête ou sur vos données, adressez-vous à la personne qui vous l'a envoyée.",
  noticePolicy: "Lire la politique de confidentialité complète (s'ouvre dans un nouvel onglet)",
  noticeRead: "Lire l'avis de confidentialité",
  repeatingEmail:
    "Cette enquête est répétée tous les quelques mois : votre adresse est donc aussi conservée pour vous envoyer la prochaine, que vous répondiez ou non cette fois-ci. Si vous ne le souhaitez pas, demandez à être retiré(e) de la liste.",

  // A survey that stays open
  ongoingPromise:
    "Vos réponses sont regroupées avec celles d'autres personnes, et personne ne peut voir lesquelles sont les vôtres. Cette enquête reste ouverte au fil des arrivées et des départs : les réponses ne rejoignent les résultats que par groupes de 5 ou plus, une fois terminée la période de trois mois où elles ont été données.",
  ongoingCollect:
    "Vos réponses aux questions, les commentaires que vous écrivez et la période de trois mois pendant laquelle vous les envoyez. Le jour et l'heure ne sont pas enregistrés.",
  ongoingWho:
    "{org} ne voit que des résultats regroupés et ne sait pas combien de réponses attendent de les rejoindre. Les nouvelles réponses ne sont ajoutées que lorsqu'il y en a au moins 5.",
  ongoingEmail:
    "Elle sert uniquement à vous envoyer ce lien privé et à noter si votre lien a été utilisé afin qu'il ne puisse pas servir deux fois. Elle est supprimée environ 30 jours après l'envoi du lien, que vous répondiez ou non. Jusqu'à la fin de l'enquête, un code brouillé créé à partir de cette adresse est conservé, uniquement pour ne solliciter personne deux fois. Une fois vos réponses envoyées, rien ne les relie à votre adresse e-mail.",

  scale1: "Pas du tout d'accord",
  scale2: "Pas d'accord",
  scale3: "Ni d'accord ni pas d'accord",
  scale4: "D'accord",
  scale5: "Tout à fait d'accord",
  dontKnow: "Je ne sais pas",
  openHeading: "Avec vos propres mots",
  openHint: "Ces questions sont facultatives. Merci de ne pas citer de noms.",
  chooseAnswer: "Veuillez choisir une réponse.",
  answeredCount: "Affirmations avec réponse : {n} sur {total}",
  moreHeading: "Encore quelques questions",
  moreHint: "Vos réponses sont comptées avec celles des autres. Un choix fait par quelques personnes seulement n'est jamais affiché.",
  preferNot: "Je préfère ne pas répondre",
  recommendLow: "Pas du tout probable",
  recommendHigh: "Extrêmement probable",
  answeredCountAll: "Questions avec réponse : {n} sur {total}",
  missingOneAll: "Veuillez répondre à 1 question de plus avant l'envoi. Elle est signalée ci-dessous.",
  missingManyAll: "Veuillez répondre à {n} questions de plus avant l'envoi. Elles sont signalées ci-dessous.",
  submit: "Envoyer mes réponses",
  sending: "Envoi…",
  saveLater: "Enregistrer et finir plus tard",
  saving: "Enregistrement…",
  savedAuto: "Vos réponses sont enregistrées au fur et à mesure.",
  savedManual: "Enregistré. Ouvrez le même lien depuis votre e-mail quand vous voulez pour continuer.",
  previewSaved: "Aperçu : rien n'est enregistré.",
  notSavedOffline: "Non enregistré : la connexion a été perdue. Vos réponses sont toujours sur cette page et Talentz va continuer d'essayer.",
  notSentOffline:
    "Nous n'avons pas pu confirmer l'envoi de vos réponses. Elles sont toujours sur cette page. Vérifiez votre connexion internet, puis envoyez-les de nouveau. Si elles étaient bien arrivées la première fois, nous vous le dirons.",
  notSaved: "Vos réponses n'ont pas pu être enregistrées.",
  codeNoSaving:
    "Avec un code, les réponses ne sont pas enregistrées en cours de route, pour que personne d'autre ayant la carte ne puisse les voir. Envoyez-les quand vous avez terminé.",
  missingOne: "Veuillez répondre à 1 affirmation de plus avant l'envoi. Elle est signalée ci-dessous.",
  missingMany: "Veuillez répondre à {n} affirmations de plus avant l'envoi. Elles sont signalées ci-dessous.",
  stoppedInvalid: "Ce lien ne fonctionne plus, vos réponses n'ont donc pas pu être enregistrées.",
  stoppedClosed: "Cette enquête est terminée, vos réponses n'ont donc pas pu être enregistrées.",
  stoppedUsed: "Des réponses ont déjà été envoyées avec ce lien.",
  thanksTitle: "Merci, vos réponses ont été envoyées",
  thanksText: "Vous n'avez rien d'autre à faire. Vous pouvez fermer cette page.",
  previewThanks: "Voici la page de remerciement que les gens verront. Dans cet aperçu, rien n'a été envoyé ni enregistré.",
  badLinkTitle: "Ce lien ne fonctionne pas",
  badLink: "Vérifiez que vous avez copié le lien entier depuis votre e-mail. S'il ne fonctionne toujours pas, demandez-en un nouveau à la personne qui vous l'a envoyé.",
  closedTitle: "Cette enquête est terminée",
  closed: "Elle n'accepte plus de réponses. Merci de votre intérêt.",
  usedTitle: "Vous avez déjà répondu",
  used: "Merci. Vos réponses ont été enregistrées et vous n'avez rien d'autre à faire.",
  tooManyTitle: "Trop d'essais",
  tooMany: "Trop de codes ont été essayés depuis ici. Attendez 15 minutes, puis réessayez.",
  badCodeTitle: "Ce code ne fonctionne pas",
  badCode: "Vérifiez le code sur votre carte et saisissez-le de nouveau. S'il ne fonctionne toujours pas, demandez-en un nouveau à la personne qui vous a donné la carte.",
  typeCode: "Saisir votre code",

  // 360 feedback: {name} is the first name of the person it is about
  feedbackWouldLike:
    "{org} souhaite recueillir votre avis sur la façon de travailler de {name}.",
  feedbackTitle:
    "Avis sur {name}",
  feedbackInstructions:
    "Pour chaque affirmation, indiquez à quel point vous êtes d'accord, d'après ce que vous avez vu du travail de {name}. Choisissez « Je ne sais pas » si vous ne l'avez pas vu.",
  feedbackPromise:
    "Vos réponses sont regroupées avec celles d'au moins 4 autres personnes et ne sont jamais montrées seules. {name} ne voit les résultats d'un groupe que si 5 personnes ou plus y ont répondu, et les commentaires uniquement sous forme de thèmes, jamais mot pour mot. Personne ne peut voir quelles réponses sont les vôtres.",

  // Codes from a printed card: the page to type one, and the card itself
  codeTitle: "Saisissez votre code",
  codeIntro: "Saisissez le code de la carte que vous avez reçue pour commencer l'enquête.",
  codeLabel: "Votre code",
  codeHint: "10 lettres et chiffres. Les majuscules, les espaces et le tiret n'ont pas d'importance.",
  codeStart: "Commencer",
  codeChecking: "Vérification…",
  codeEmpty: "Saisissez le code de votre carte.",
  codeFormat: "Cela ne ressemble pas à un code. Les codes comportent 10 lettres et chiffres, comme K7MQ2-XR4TB.",
  codeWrong: "Ce code ne fonctionne pas. Comparez chaque lettre et chaque chiffre avec votre carte, puis réessayez.",
  codeUsed: "Ce code a déjà servi à envoyer des réponses. Merci.",
  codeRandom: "Les cartes sont distribuées au hasard : personne ne peut voir laquelle vous avez reçue. Vos réponses sont regroupées avec celles des autres, et les résultats ne sont affichés que lorsqu'au moins 5 personnes ont répondu.",
  codeOnce: "Chaque code ne fonctionne qu'une fois. Les réponses ne sont pas enregistrées en cours de route : répondez en une seule fois et envoyez-les à la fin.",
  codeLost: "Carte perdue ou code qui ne fonctionne pas ? Demandez-en un nouveau à la personne qui vous l'a donnée.",
  cardLabel: "Votre code privé",
  cardHow: "Saisissez-le sur {address} ou scannez le carré.",
  cardPrivacy: "Personne ne peut voir quelle carte vous avez reçue. Le code ne fonctionne qu'une fois.",
  emailHello: "Bonjour,",
  emailInvite: "{org} aimerait connaître votre avis dans « {title} ».",
  emailReminder: "Petit rappel : {org} aimerait toujours connaître votre avis dans « {title} ».",
  emailAnswerHere: "Répondez ici (cela prend quelques minutes) :",
  emailButton: "Répondre aux questions",
  emailCopyLink: "Ou copiez ce lien dans votre navigateur :",
  emailLinkNote: "Ce lien vous est réservé, merci de ne pas le transférer.",
  emailReminderLinkNote: "Ce lien vous est réservé. Il remplace tout lien précédent, et ce que vous avez déjà commencé est enregistré.",
  emailCloses: "Date de fin : {date}.",
  emailSubject: "{org} aimerait connaître votre avis",
  emailReminderSubject: "Rappel : {org} aimerait connaître votre avis",
};
