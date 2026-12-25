import type { RespondentWords } from "./en";

/** German. Translated by a computer; not yet checked by a fluent speaker (LANGUAGES.de.reviewed). */
export const de: RespondentWords = {
  pageTitle: "Ihre Meinung",
  loading: "Wird geladen…",
  wouldLikeViews: "{org} möchte Ihre Meinung wissen.",
  instructions: "Wählen Sie bei jeder Aussage, wie sehr Sie zustimmen.",
  promise:
    "Ihre Antworten werden mit denen aller anderen zusammengefasst. Ergebnisse werden erst gezeigt, wenn mindestens 5 Personen geantwortet haben, und niemand kann sehen, welche Antworten von Ihnen sind.",
  welcomeBack: "Willkommen zurück. Ihre bisherigen Antworten sind unten schon eingetragen.",
  closesOn: "Diese Umfrage endet am {date} (Ihre Ortszeit).",
  addToCalendar: "Enddatum zum Kalender hinzufügen",
  calendarNote: "Wenn sich dieses Datum ändert, fügen Sie es erneut hinzu. Kalender aktualisieren sich nicht von selbst.",
  language: "Sprache",
  computerTranslated:
    "Die eigenen Texte von Talentz auf dieser Seite, etwa Schaltflächen und Datenschutzhinweis, wurden von einem Computer übersetzt und nicht von einem Menschen geprüft. Wenn etwas unklar ist, fragen Sie die Person, die Ihnen diese Umfrage gesendet hat.",
  commentsByLanguage:
    "Diese Umfrage gibt es in mehreren Sprachen. Kommentare in einer Sprache werden erst gezeigt, wenn mindestens 5 Personen Kommentare in dieser Sprache geschrieben haben. Talentz erkennt die Sprache an den Wörtern und kann sich dabei gelegentlich irren.",
  noticeTitle: "Datenschutzhinweis: was erfasst wird und wer es sieht",
  noticeCollectHeading: "Was wir erfassen",
  noticeCollect:
    "Ihre Antworten auf die Fragen, Kommentare, die Sie schreiben, die Gruppe, der Sie zugeordnet wurden (zum Beispiel ein Team oder Standort), falls es eine gibt, und das Datum, an dem Sie Ihre Antworten senden. Die Uhrzeit wird nicht gespeichert.",
  noticeProgress:
    "Solange Sie noch antworten, wird Ihr Zwischenstand mit Ihrem privaten Link gespeichert, damit Sie später weitermachen können. Wenn Sie Ihre Antworten senden, wird diese Kopie gelöscht, und Ihre Antworten werden ohne Ihren Namen und Ihre E-Mail-Adresse gespeichert.",
  noticeWhoHeading: "Wer was sieht",
  noticeWho: "{org} sieht nur zusammengefasste Ergebnisse. Für eine Gruppe wird nichts gezeigt, bis mindestens 5 Personen aus ihr geantwortet haben.",
  noticeComments:
    "Kommentare werden wörtlich gezeigt, aber ohne Namen. Bitte schreiben Sie nichts, woran man Sie erkennen könnte, und nennen Sie keine anderen Personen.",
  noticeAi:
    "{org} nutzt einen selbst gewählten KI-Dienst, um Kommentare nach Themen zu ordnen. Namen, E-Mail-Adressen und Telefonnummern werden vor dem Senden aus den Kommentaren entfernt, und gesendet wird erst, wenn mindestens 5 Personen geantwortet haben.",
  noticeLanguage:
    "Die Sprache, die Sie wählen, wird nicht gespeichert. Kommentare in einer Sprache bleiben verborgen, bis mindestens 5 Personen in ihr geschrieben haben.",
  noticeEmailHeading: "Ihre E-Mail-Adresse",
  noticeEmail:
    "Sie wird nur genutzt, um Ihnen diesen privaten Link und Erinnerungen zu senden und um zu vermerken, ob Ihr Link benutzt wurde, damit er nicht zweimal benutzt werden kann. Sobald Sie Ihre Antworten senden, verbindet sie nichts mehr mit Ihrer E-Mail-Adresse.",
  noticeQuestionsHeading: "Fragen",
  noticeContact: "Wenn Sie Fragen zu dieser Umfrage oder Ihren Daten haben, wenden Sie sich an: {contact}.",
  noticeNoContact: "Wenn Sie Fragen zu dieser Umfrage oder Ihren Daten haben, fragen Sie die Person, die sie Ihnen gesendet hat.",
  noticePolicy: "Die vollständige Datenschutzerklärung lesen (öffnet sich in einem neuen Tab)",
  noticeRead: "Datenschutzhinweis lesen",
  repeatingEmail:
    "Diese Umfrage wird alle paar Monate wiederholt. Ihre Adresse wird deshalb auch aufbewahrt, um Ihnen die nächste zu senden, egal ob Sie dieses Mal antworten oder nicht. Wenn Sie das nicht möchten, bitten Sie darum, von der Liste genommen zu werden.",

  // A survey that stays open
  ongoingPromise:
    "Ihre Antworten werden mit denen anderer Personen zusammengefasst, und niemand kann sehen, welche von Ihnen sind. Diese Umfrage bleibt offen, während Menschen kommen und gehen. Antworten fließen deshalb nur in Gruppen von 5 oder mehr in die Ergebnisse ein, nachdem der Dreimonatszeitraum zu Ende ist, in dem sie gegeben wurden.",
  ongoingCollect:
    "Ihre Antworten auf die Fragen, Kommentare, die Sie schreiben, und der Dreimonatszeitraum, in dem Sie sie senden. Tag und Uhrzeit werden nicht gespeichert.",
  ongoingWho:
    "{org} sieht nur zusammengefasste Ergebnisse und erfährt nicht, wie viele Antworten noch warten. Neue Antworten kommen erst hinzu, wenn es mindestens 5 sind.",
  ongoingEmail:
    "Sie wird nur genutzt, um Ihnen diesen privaten Link zu senden und um zu vermerken, ob Ihr Link benutzt wurde, damit er nicht zweimal benutzt werden kann. Sie wird etwa 30 Tage nach dem Versand des Links gelöscht, egal ob Sie antworten oder nicht. Bis die Umfrage endet, wird ein daraus erzeugter verschlüsselter Code aufbewahrt, nur damit niemand zweimal gefragt wird. Sobald Sie Ihre Antworten senden, verbindet sie nichts mehr mit Ihrer E-Mail-Adresse.",

  scale1: "Stimme gar nicht zu",
  scale2: "Stimme nicht zu",
  scale3: "Weder noch",
  scale4: "Stimme zu",
  scale5: "Stimme voll zu",
  dontKnow: "Weiß nicht",
  openHeading: "In Ihren eigenen Worten",
  openHint: "Diese Fragen sind freiwillig. Bitte nennen Sie keine Namen.",
  chooseAnswer: "Bitte wählen Sie eine Antwort.",
  answeredCount: "{n} von {total} Aussagen beantwortet",
  moreHeading: "Noch ein paar Fragen",
  moreHint: "Ihre Antworten werden zusammen mit denen aller anderen gezählt. Eine Auswahl, die nur wenige getroffen haben, wird nie angezeigt.",
  preferNot: "Möchte ich nicht sagen",
  recommendLow: "Überhaupt nicht wahrscheinlich",
  recommendHigh: "Äußerst wahrscheinlich",
  answeredCountAll: "{n} von {total} Fragen beantwortet",
  missingOneAll: "Bitte beantworten Sie vor dem Senden noch 1 Frage. Sie ist unten markiert.",
  missingManyAll: "Bitte beantworten Sie vor dem Senden noch {n} Fragen. Sie sind unten markiert.",
  submit: "Meine Antworten senden",
  sending: "Wird gesendet…",
  saveLater: "Speichern und später fertigstellen",
  saving: "Wird gespeichert…",
  savedAuto: "Ihre Antworten werden laufend gespeichert.",
  savedManual: "Gespeichert. Öffnen Sie jederzeit denselben Link aus Ihrer E-Mail, um weiterzumachen.",
  previewSaved: "Vorschau: Es wird nichts gespeichert.",
  notSavedOffline: "Nicht gespeichert: Die Verbindung wurde unterbrochen. Ihre Antworten sind noch auf dieser Seite, und Talentz versucht es weiter.",
  notSentOffline:
    "Wir konnten nicht bestätigen, dass Ihre Antworten gesendet wurden. Sie sind noch auf dieser Seite. Prüfen Sie Ihre Internetverbindung und senden Sie sie dann noch einmal. Falls sie beim ersten Mal doch angekommen sind, sagen wir es Ihnen.",
  notSaved: "Ihre Antworten konnten nicht gespeichert werden.",
  codeNoSaving:
    "Mit einem Code werden Antworten nicht zwischengespeichert, damit niemand sonst mit der Karte sie sehen könnte. Senden Sie sie, wenn Sie fertig sind.",
  missingOne: "Bitte beantworten Sie vor dem Senden noch 1 Aussage. Sie ist unten markiert.",
  missingMany: "Bitte beantworten Sie vor dem Senden noch {n} Aussagen. Sie sind unten markiert.",
  stoppedInvalid: "Dieser Link funktioniert nicht mehr, daher konnten Ihre Antworten nicht gespeichert werden.",
  stoppedClosed: "Diese Umfrage ist beendet, daher konnten Ihre Antworten nicht gespeichert werden.",
  stoppedUsed: "Über diesen Link wurden bereits Antworten gesendet.",
  thanksTitle: "Danke, Ihre Antworten wurden gesendet",
  thanksText: "Sie müssen nichts weiter tun und können diese Seite schließen.",
  previewThanks: "Das ist die Dankesseite, die alle sehen. In dieser Vorschau wurde nichts gesendet oder gespeichert.",
  badLinkTitle: "Dieser Link funktioniert nicht",
  badLink: "Prüfen Sie, ob Sie den ganzen Link aus Ihrer E-Mail kopiert haben. Wenn er immer noch nicht funktioniert, bitten Sie die Person, die ihn gesendet hat, um einen neuen.",
  closedTitle: "Diese Umfrage ist beendet",
  closed: "Sie nimmt keine Antworten mehr an. Danke für Ihr Interesse.",
  usedTitle: "Sie haben bereits geantwortet",
  used: "Danke. Ihre Antworten wurden gespeichert, und Sie müssen nichts weiter tun.",
  tooManyTitle: "Zu viele Versuche",
  tooMany: "Von hier wurden zu viele Codes ausprobiert. Bitte warten Sie 15 Minuten und versuchen Sie es dann noch einmal.",
  badCodeTitle: "Dieser Code funktioniert nicht",
  badCode: "Prüfen Sie den Code auf Ihrer Karte und geben Sie ihn noch einmal ein. Wenn er immer noch nicht funktioniert, bitten Sie die Person, die Ihnen die Karte gegeben hat, um einen neuen.",
  typeCode: "Code eingeben",

  // 360 feedback: {name} is the first name of the person it is about
  feedbackWouldLike:
    "{org} bittet um Ihre Rückmeldung dazu, wie {name} arbeitet.",
  feedbackTitle:
    "Rückmeldung zu {name}",
  feedbackInstructions:
    "Geben Sie bei jeder Aussage an, wie sehr Sie zustimmen, ausgehend von dem, was Sie von der Arbeit von {name} gesehen haben. Wählen Sie „Weiß nicht“, wenn Sie es nicht gesehen haben.",
  feedbackPromise:
    "Ihre Antworten werden mit denen von mindestens 4 anderen Personen zusammengefasst und nie einzeln gezeigt. {name} sieht die Ergebnisse einer Gruppe nur, wenn 5 oder mehr Personen daraus geantwortet haben, und Kommentare nur als Themen, nie im Wortlaut. Niemand kann sehen, welche Antworten von Ihnen sind.",

  // Codes from a printed card: the page to type one, and the card itself
  codeTitle: "Geben Sie Ihren Code ein",
  codeIntro: "Geben Sie den Code von Ihrer Karte ein, um die Umfrage zu starten.",
  codeLabel: "Ihr Code",
  codeHint: "10 Buchstaben und Ziffern. Großschreibung, Leerzeichen und der Bindestrich spielen keine Rolle.",
  codeStart: "Starten",
  codeChecking: "Wird geprüft…",
  codeEmpty: "Geben Sie den Code von Ihrer Karte ein.",
  codeFormat: "Das sieht nicht wie ein Code aus. Codes haben 10 Buchstaben und Ziffern, zum Beispiel K7MQ2-XR4TB.",
  codeWrong: "Dieser Code funktioniert nicht. Vergleichen Sie jeden Buchstaben und jede Ziffer mit Ihrer Karte und versuchen Sie es noch einmal.",
  codeUsed: "Mit diesem Code wurden bereits Antworten gesendet. Vielen Dank.",
  codeRandom: "Die Karten werden zufällig verteilt, daher kann niemand sehen, welche Karte Sie bekommen haben. Ihre Antworten werden mit denen aller anderen zusammengefasst, und Ergebnisse werden erst gezeigt, wenn mindestens 5 Personen geantwortet haben.",
  codeOnce: "Jeder Code funktioniert einmal. Antworten werden zwischendurch nicht gespeichert. Antworten Sie also in einem Durchgang und senden Sie sie am Ende ab.",
  codeLost: "Karte verloren oder der Code funktioniert nicht? Bitten Sie die Person, die sie Ihnen gegeben hat, um einen neuen.",
  cardLabel: "Ihr privater Code",
  cardHow: "Geben Sie ihn unter {address} ein oder scannen Sie das Quadrat.",
  cardPrivacy: "Niemand kann sehen, welche Karte Sie bekommen haben. Der Code funktioniert einmal.",
  emailHello: "Guten Tag,",
  emailInvite: "{org} möchte Ihre Meinung wissen: „{title}“.",
  emailReminder: "Zur Erinnerung: {org} möchte weiterhin Ihre Meinung wissen: „{title}“.",
  emailAnswerHere: "Hier antworten (es dauert nur ein paar Minuten):",
  emailButton: "Fragen beantworten",
  emailCopyLink: "Oder kopieren Sie diesen Link in Ihren Browser:",
  emailLinkNote: "Dieser Link ist nur für Sie. Bitte leiten Sie ihn nicht weiter.",
  emailReminderLinkNote: "Dieser Link ist nur für Sie. Er ersetzt alle früheren Links, und was Sie schon begonnen haben, ist gespeichert.",
  emailCloses: "Die Umfrage endet am {date}.",
  emailSubject: "{org} möchte Ihre Meinung wissen",
  emailReminderSubject: "Erinnerung: {org} möchte Ihre Meinung wissen",
};
