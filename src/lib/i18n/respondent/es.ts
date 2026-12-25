import type { RespondentWords } from "./en";

/** Spanish. Translated by a computer; not yet checked by a fluent speaker (LANGUAGES.es.reviewed). */
export const es: RespondentWords = {
  pageTitle: "Su opinión",
  loading: "Cargando…",
  wouldLikeViews: "{org} quiere conocer su opinión.",
  instructions: "En cada afirmación, elija hasta qué punto está de acuerdo.",
  promise:
    "Sus respuestas se combinan con las de todas las demás personas. Los resultados solo se muestran cuando han respondido al menos 5 personas, y nadie puede ver qué respuestas son suyas.",
  welcomeBack: "Le damos la bienvenida de nuevo. Sus respuestas anteriores ya aparecen abajo.",
  closesOn: "Esta encuesta se cierra el {date} (su hora local).",
  addToCalendar: "Añadir la fecha de cierre al calendario",
  calendarNote: "Si esta fecha cambia, vuelva a añadirla. Los calendarios no se actualizan solos.",
  language: "Idioma",
  computerTranslated:
    "Los textos propios de Talentz en esta página, como los botones y el aviso de privacidad, los tradujo un ordenador y ninguna persona los ha revisado. Si algo no queda claro, pregunte a la persona que le envió esta encuesta.",
  commentsByLanguage:
    "Esta encuesta se ofrece en más de un idioma. Los comentarios en un idioma solo se muestran cuando al menos 5 personas han escrito comentarios en ese idioma. Talentz deduce el idioma a partir de las palabras, así que alguna vez puede equivocarse.",
  noticeTitle: "Aviso de privacidad: qué se recoge y quién lo ve",
  noticeCollectHeading: "Qué recogemos",
  noticeCollect:
    "Sus respuestas a las preguntas, los comentarios que escriba, el grupo al que se le añadió (por ejemplo, un equipo o un lugar), si lo hay, y la fecha en que envía sus respuestas. La hora no se registra.",
  noticeProgress:
    "Mientras responde, su progreso se guarda con su enlace privado para que pueda continuar más tarde. Cuando envía sus respuestas, esa copia se borra y las respuestas se guardan sin su nombre ni su correo electrónico.",
  noticeWhoHeading: "Quién ve qué",
  noticeWho: "{org} solo ve resultados combinados. No se muestra nada de un grupo hasta que al menos 5 personas de ese grupo han respondido.",
  noticeComments:
    "Los comentarios se muestran palabra por palabra, pero sin nombres. No incluya nada que indique quién es usted ni nombre a otras personas.",
  noticeAi:
    "{org} usa un servicio de inteligencia artificial que ha elegido para agrupar los comentarios por temas. Los nombres, correos electrónicos y teléfonos se quitan de los comentarios antes de enviarlos, y solo se envían cuando han respondido al menos 5 personas.",
  noticeLanguage:
    "El idioma que elige no se registra. Los comentarios en un idioma siguen ocultos hasta que al menos 5 personas hayan escrito en ese idioma.",
  noticeEmailHeading: "Su correo electrónico",
  noticeEmail:
    "Solo se usa para enviarle este enlace privado y recordatorios, y para anotar si su enlace ya se ha usado, de modo que no se use dos veces. Una vez que envía sus respuestas, nada las relaciona con su correo electrónico.",
  noticeQuestionsHeading: "Preguntas",
  noticeContact: "Si tiene preguntas sobre esta encuesta o sus datos, este es el contacto: {contact}.",
  noticeNoContact: "Si tiene preguntas sobre esta encuesta o sus datos, consulte a la persona que se la envió.",
  noticePolicy: "Leer la política de privacidad completa (se abre en una pestaña nueva)",
  noticeRead: "Leer el aviso de privacidad",
  repeatingEmail:
    "Esta encuesta se repite cada pocos meses, así que su dirección también se guarda para enviarle la próxima, tanto si responde esta vez como si no. Si no lo desea, pida que le quiten de la lista.",

  // A survey that stays open
  ongoingPromise:
    "Sus respuestas se combinan con las de otras personas y nadie puede ver cuáles son suyas. Esta encuesta permanece abierta a medida que las personas llegan y se van, así que las respuestas se suman a los resultados solo en grupos de 5 o más, cuando ha terminado el periodo de tres meses en que se dieron.",
  ongoingCollect:
    "Sus respuestas a las preguntas, los comentarios que escriba y el periodo de tres meses en que las envía. El día y la hora no se registran.",
  ongoingWho:
    "{org} solo ve resultados combinados y no se le indica cuántas respuestas están esperando para sumarse. Las respuestas nuevas se suman solo cuando hay al menos 5.",
  ongoingEmail:
    "Solo se usa para enviarle este enlace privado y para anotar si su enlace ya se ha usado, de modo que no se use dos veces. Se elimina unos 30 días después de enviarse el enlace, tanto si responde como si no. Hasta que se cierre la encuesta se guarda un código cifrado creado a partir de él, solo para no preguntar dos veces a la misma persona. Una vez que envía sus respuestas, nada las relaciona con su correo electrónico.",

  scale1: "Muy en desacuerdo",
  scale2: "En desacuerdo",
  scale3: "Ni de acuerdo ni en desacuerdo",
  scale4: "De acuerdo",
  scale5: "Muy de acuerdo",
  dontKnow: "No lo sé",
  openHeading: "Con sus propias palabras",
  openHint: "Estas preguntas son opcionales. No incluya nombres.",
  chooseAnswer: "Elija una respuesta.",
  answeredCount: "{n} de {total} afirmaciones respondidas",
  moreHeading: "Algunas preguntas más",
  moreHint: "Sus respuestas se cuentan junto con las de los demás. Una opción que solo eligieron unas pocas personas nunca se muestra.",
  preferNot: "Prefiero no decirlo",
  recommendLow: "Nada probable",
  recommendHigh: "Muy probable",
  answeredCountAll: "{n} de {total} preguntas respondidas",
  missingOneAll: "Responda 1 pregunta más antes de enviar. Está marcada abajo.",
  missingManyAll: "Responda {n} preguntas más antes de enviar. Están marcadas abajo.",
  submit: "Enviar mis respuestas",
  sending: "Enviando…",
  saveLater: "Guardar y terminar más tarde",
  saving: "Guardando…",
  savedAuto: "Sus respuestas se guardan a medida que responde.",
  savedManual: "Guardado. Abra el mismo enlace de su correo cuando quiera para continuar.",
  previewSaved: "Vista previa: no se guarda nada.",
  notSavedOffline: "No se ha guardado: se perdió la conexión. Sus respuestas siguen en esta página y Talentz seguirá intentándolo.",
  notSentOffline:
    "No hemos podido confirmar el envío de sus respuestas. Siguen en esta página. Compruebe su conexión a internet y vuelva a enviarlas. Si llegaron la primera vez, se lo diremos.",
  notSaved: "No se han podido guardar sus respuestas.",
  codeNoSaving:
    "Cuando usa un código, las respuestas no se guardan a medias, para que nadie más que tenga la tarjeta pueda verlas. Envíelas cuando termine.",
  missingOne: "Responda 1 afirmación más antes de enviar. Está marcada abajo.",
  missingMany: "Responda {n} afirmaciones más antes de enviar. Están marcadas abajo.",
  stoppedInvalid: "Este enlace ya no funciona, por lo que no se han podido guardar sus respuestas.",
  stoppedClosed: "Esta encuesta se ha cerrado, por lo que no se han podido guardar sus respuestas.",
  stoppedUsed: "Ya se enviaron respuestas desde este enlace.",
  thanksTitle: "Gracias, sus respuestas se han enviado",
  thanksText: "No tiene que hacer nada más. Puede cerrar esta página.",
  previewThanks: "Esta es la página de agradecimiento que verá la gente. En esta vista previa no se ha enviado ni guardado nada.",
  badLinkTitle: "Este enlace no funciona",
  badLink: "Compruebe que copió el enlace completo de su correo. Si sigue sin funcionar, pida uno nuevo a la persona que se lo envió.",
  closedTitle: "Esta encuesta está cerrada",
  closed: "Ya no admite respuestas. Gracias por su interés.",
  usedTitle: "Ya ha respondido",
  used: "Gracias. Sus respuestas se han guardado y no tiene que hacer nada más.",
  tooManyTitle: "Demasiados intentos",
  tooMany: "Se han probado demasiados códigos desde aquí. Espere 15 minutos y vuelva a intentarlo.",
  badCodeTitle: "Este código no funciona",
  badCode: "Compruebe el código de su tarjeta y vuelva a escribirlo. Si sigue sin funcionar, pida uno nuevo a la persona que le dio la tarjeta.",
  typeCode: "Escribir su código",

  // 360 feedback: {name} is the first name of the person it is about
  feedbackWouldLike:
    "A {org} le gustaría recibir su opinión sobre cómo trabaja {name}.",
  feedbackTitle:
    "Opiniones sobre {name}",
  feedbackInstructions:
    "En cada frase, elija en qué medida está de acuerdo, según lo que haya visto del trabajo de {name}. Elija «No lo sé» si no lo ha visto.",
  feedbackPromise:
    "Sus respuestas se combinan con las de al menos otras 4 personas y nunca se muestran por separado. {name} ve los resultados de cada grupo solo si respondieron 5 o más personas de ese grupo, y los comentarios solo como temas, nunca palabra por palabra. Nadie puede ver qué respuestas son suyas.",

  // Codes from a printed card: the page to type one, and the card itself
  codeTitle: "Escriba su código",
  codeIntro: "Escriba el código de la tarjeta que recibió para empezar la encuesta.",
  codeLabel: "Su código",
  codeHint: "10 letras y números. No importan las mayúsculas, los espacios ni el guion.",
  codeStart: "Empezar",
  codeChecking: "Comprobando…",
  codeEmpty: "Escriba el código de su tarjeta.",
  codeFormat: "Eso no parece un código. Los códigos tienen 10 letras y números, como K7MQ2-XR4TB.",
  codeWrong: "Ese código no funciona. Compare cada letra y número con su tarjeta e inténtelo de nuevo.",
  codeUsed: "Este código ya se usó para enviar respuestas. Gracias.",
  codeRandom: "Las tarjetas se reparten al azar, así que nadie puede ver cuál recibió usted. Sus respuestas se combinan con las de los demás, y los resultados solo se muestran cuando al menos 5 personas han respondido.",
  codeOnce: "Cada código funciona una sola vez. Las respuestas no se guardan a medias, así que responda de una vez y envíelas al terminar.",
  codeLost: "¿Perdió su tarjeta o el código no funciona? Pida uno nuevo a la persona que se la dio.",
  cardLabel: "Su código privado",
  cardHow: "Escríbalo en {address} o escanee el cuadrado.",
  cardPrivacy: "Nadie puede ver qué tarjeta recibió. El código funciona una sola vez.",
  emailHello: "Hola:",
  emailInvite: "{org} quiere conocer su opinión en «{title}».",
  emailReminder: "Un recordatorio: a {org} todavía le gustaría conocer su opinión en «{title}».",
  emailAnswerHere: "Responda aquí (solo lleva unos minutos):",
  emailButton: "Responder a las preguntas",
  emailCopyLink: "O copie este enlace en su navegador:",
  emailLinkNote: "Este enlace es solo para usted; no lo reenvíe.",
  emailReminderLinkNote: "Este enlace es solo para usted. Sustituye a cualquier enlace anterior, y lo que ya haya empezado está guardado.",
  emailCloses: "Se cierra el {date}.",
  emailSubject: "{org} quiere conocer su opinión",
  emailReminderSubject: "Recordatorio: {org} quiere conocer su opinión",
};
