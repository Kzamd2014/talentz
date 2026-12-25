import type { RespondentWords } from "./en";

/** Brazilian Portuguese. Translated by a computer; not yet checked by a fluent speaker (LANGUAGES["pt-BR"].reviewed). */
export const ptBR: RespondentWords = {
  pageTitle: "Sua opinião",
  loading: "Carregando…",
  wouldLikeViews: "{org} gostaria de saber a sua opinião.",
  instructions: "Em cada afirmação, escolha o quanto você concorda.",
  promise:
    "Suas respostas são combinadas com as de todas as outras pessoas. Os resultados só aparecem quando pelo menos 5 pessoas responderam, e ninguém pode ver quais respostas são suas.",
  welcomeBack: "Que bom ter você de volta. Suas respostas anteriores já estão preenchidas abaixo.",
  closesOn: "Esta pesquisa termina em {date} (no seu horário local).",
  addToCalendar: "Adicionar a data de término ao calendário",
  calendarNote: "Se esta data mudar, adicione-a de novo. Os calendários não se atualizam sozinhos.",
  language: "Idioma",
  computerTranslated:
    "Os textos do próprio Talentz nesta página, como os botões e o aviso de privacidade, foram traduzidos por um computador e não foram revisados por uma pessoa. Se algo não estiver claro, pergunte à pessoa que enviou esta pesquisa a você.",
  commentsByLanguage:
    "Esta pesquisa é oferecida em mais de um idioma. Os comentários em um idioma só aparecem quando pelo menos 5 pessoas escreveram comentários nesse idioma. O Talentz identifica o idioma pelas palavras, então às vezes pode errar.",
  noticeTitle: "Aviso de privacidade: o que é coletado e quem vê",
  noticeCollectHeading: "O que coletamos",
  noticeCollect:
    "Suas respostas às perguntas, os comentários que você escrever, o grupo em que você foi incluído(a) (como uma equipe ou um local), se houver, e a data em que você envia suas respostas. O horário não é registrado.",
  noticeProgress:
    "Enquanto você responde, seu progresso fica salvo com o seu link privado para você poder continuar depois. Quando você envia as respostas, essa cópia é apagada e as respostas são guardadas sem o seu nome nem o seu e-mail.",
  noticeWhoHeading: "Quem vê o quê",
  noticeWho: "{org} vê apenas resultados combinados. Nada aparece para um grupo até que pelo menos 5 pessoas dele tenham respondido.",
  noticeComments:
    "Os comentários aparecem palavra por palavra, mas sem nomes. Não escreva nada que mostre quem você é nem cite o nome de outras pessoas.",
  noticeAi:
    "{org} usa um serviço de inteligência artificial de sua escolha para agrupar os comentários por temas. Nomes, e-mails e telefones são retirados dos comentários antes do envio, e só depois que pelo menos 5 pessoas responderam.",
  noticeLanguage:
    "O idioma que você escolhe não é registrado. Os comentários em um idioma ficam ocultos até que pelo menos 5 pessoas tenham escrito nesse idioma.",
  noticeEmailHeading: "Seu e-mail",
  noticeEmail:
    "Ele é usado apenas para enviar a você este link privado e lembretes, e para registrar se o seu link já foi usado, para que não seja usado duas vezes. Depois que você envia suas respostas, nada as liga ao seu e-mail.",
  noticeQuestionsHeading: "Dúvidas",
  noticeContact: "Se você tiver dúvidas sobre esta pesquisa ou sobre seus dados, este é o contato: {contact}.",
  noticeNoContact: "Se você tiver dúvidas sobre esta pesquisa ou sobre seus dados, pergunte à pessoa que a enviou a você.",
  noticePolicy: "Ler a política de privacidade completa (abre em uma nova aba)",
  noticeRead: "Ler o aviso de privacidade",
  repeatingEmail:
    "Esta pesquisa se repete a cada poucos meses, por isso seu endereço também é guardado para enviar a próxima a você, quer você responda desta vez ou não. Se não quiser isso, peça para sair da lista.",

  // A survey that stays open
  ongoingPromise:
    "Suas respostas são combinadas com as de outras pessoas, e ninguém pode ver quais são suas. Esta pesquisa fica aberta conforme as pessoas chegam e saem, por isso as respostas entram nos resultados somente em grupos de 5 ou mais, depois que termina o período de três meses em que foram dadas.",
  ongoingCollect:
    "Suas respostas às perguntas, os comentários que você escrever e o período de três meses em que você as envia. O dia e o horário não são registrados.",
  ongoingWho:
    "{org} vê apenas resultados combinados e não é informada de quantas respostas estão esperando para entrar. Novas respostas entram somente quando há pelo menos 5.",
  ongoingEmail:
    "Ele é usado apenas para enviar a você este link privado e para registrar se o seu link já foi usado, para que não seja usado duas vezes. Ele é excluído cerca de 30 dias depois do envio do link, quer você responda ou não. Até a pesquisa terminar, um código embaralhado criado a partir dele é guardado, só para que ninguém seja convidado duas vezes. Depois que você envia suas respostas, nada as liga ao seu e-mail.",

  scale1: "Discordo totalmente",
  scale2: "Discordo",
  scale3: "Não concordo nem discordo",
  scale4: "Concordo",
  scale5: "Concordo totalmente",
  dontKnow: "Não sei",
  openHeading: "Com suas próprias palavras",
  openHint: "Estas perguntas são opcionais. Não inclua nomes.",
  chooseAnswer: "Escolha uma resposta.",
  answeredCount: "{n} de {total} afirmações respondidas",
  moreHeading: "Mais algumas perguntas",
  moreHint: "Suas respostas são contadas junto com as das outras pessoas. Uma opção escolhida por poucas pessoas nunca é mostrada.",
  preferNot: "Prefiro não dizer",
  recommendLow: "Nada provável",
  recommendHigh: "Extremamente provável",
  answeredCountAll: "{n} de {total} perguntas respondidas",
  missingOneAll: "Responda a mais 1 pergunta antes de enviar. Ela está marcada abaixo.",
  missingManyAll: "Responda a mais {n} perguntas antes de enviar. Elas estão marcadas abaixo.",
  submit: "Enviar minhas respostas",
  sending: "Enviando…",
  saveLater: "Salvar e terminar depois",
  saving: "Salvando…",
  savedAuto: "Suas respostas são salvas conforme você responde.",
  savedManual: "Salvo. Abra o mesmo link do seu e-mail quando quiser para continuar.",
  previewSaved: "Prévia: nada é salvo.",
  notSavedOffline: "Não foi salvo: a conexão caiu. Suas respostas continuam nesta página, e o Talentz vai continuar tentando.",
  notSentOffline:
    "Não conseguimos confirmar o envio das suas respostas. Elas continuam nesta página. Verifique sua conexão com a internet e envie de novo. Se elas chegaram da primeira vez, avisaremos você.",
  notSaved: "Não foi possível salvar suas respostas.",
  codeNoSaving:
    "Com um código, as respostas não são salvas no meio do caminho, para que ninguém mais com o cartão possa vê-las. Envie quando terminar.",
  missingOne: "Responda a mais 1 afirmação antes de enviar. Ela está marcada abaixo.",
  missingMany: "Responda a mais {n} afirmações antes de enviar. Elas estão marcadas abaixo.",
  stoppedInvalid: "Este link não funciona mais, por isso não foi possível salvar suas respostas.",
  stoppedClosed: "Esta pesquisa foi encerrada, por isso não foi possível salvar suas respostas.",
  stoppedUsed: "As respostas deste link já foram enviadas.",
  thanksTitle: "Obrigado, suas respostas foram enviadas",
  thanksText: "Não há mais nada a fazer. Você pode fechar esta página.",
  previewThanks: "Esta é a página de agradecimento que as pessoas veem. Nesta prévia, nada foi enviado nem salvo.",
  badLinkTitle: "Este link não funciona",
  badLink: "Verifique se você copiou o link inteiro do seu e-mail. Se ainda não funcionar, peça um novo à pessoa que o enviou.",
  closedTitle: "Esta pesquisa está encerrada",
  closed: "Ela não aceita mais respostas. Agradecemos o seu interesse.",
  usedTitle: "Você já respondeu",
  used: "Obrigado. Suas respostas foram salvas e não há mais nada a fazer.",
  tooManyTitle: "Tentativas demais",
  tooMany: "Muitos códigos foram tentados a partir daqui. Espere 15 minutos e tente de novo.",
  badCodeTitle: "Este código não funciona",
  badCode: "Verifique o código no seu cartão e digite de novo. Se ainda não funcionar, peça um novo à pessoa que lhe deu o cartão.",
  typeCode: "Digitar seu código",

  // 360 feedback: {name} is the first name of the person it is about
  feedbackWouldLike:
    "{org} gostaria de saber sua opinião sobre como {name} trabalha.",
  feedbackTitle:
    "Opiniões sobre {name}",
  feedbackInstructions:
    "Em cada frase, escolha o quanto você concorda, com base no que já viu do trabalho de {name}. Escolha \"Não sei\" se você não viu.",
  feedbackPromise:
    "Suas respostas são combinadas com as de pelo menos outras 4 pessoas e nunca aparecem sozinhas. {name} vê os resultados de cada grupo somente quando 5 ou mais pessoas dele responderam, e os comentários apenas como temas, nunca palavra por palavra. Ninguém pode ver quais respostas são suas.",

  // Codes from a printed card: the page to type one, and the card itself
  codeTitle: "Digite seu código",
  codeIntro: "Digite o código do cartão que você recebeu para começar a pesquisa.",
  codeLabel: "Seu código",
  codeHint: "10 letras e números. Maiúsculas, espaços e o hífen não fazem diferença.",
  codeStart: "Começar",
  codeChecking: "Verificando…",
  codeEmpty: "Digite o código do seu cartão.",
  codeFormat: "Isso não parece um código. Os códigos têm 10 letras e números, como K7MQ2-XR4TB.",
  codeWrong: "Esse código não funciona. Confira cada letra e número com o seu cartão e tente de novo.",
  codeUsed: "Este código já foi usado para enviar respostas. Obrigado.",
  codeRandom: "Os cartões são distribuídos ao acaso, então ninguém pode ver qual você recebeu. Suas respostas são combinadas com as de todos, e os resultados só aparecem quando pelo menos 5 pessoas responderam.",
  codeOnce: "Cada código funciona uma vez. As respostas não são salvas no meio do caminho, então responda de uma vez e envie quando terminar.",
  codeLost: "Perdeu o cartão ou o código não funciona? Peça um novo à pessoa que o entregou.",
  cardLabel: "Seu código particular",
  cardHow: "Digite em {address} ou escaneie o quadrado.",
  cardPrivacy: "Ninguém pode ver qual cartão você recebeu. O código funciona uma vez.",
  emailHello: "Olá,",
  emailInvite: "{org} gostaria de saber a sua opinião em “{title}”.",
  emailReminder: "Um lembrete: {org} ainda gostaria de saber a sua opinião em “{title}”.",
  emailAnswerHere: "Responda aqui (leva só alguns minutos):",
  emailButton: "Responder às perguntas",
  emailCopyLink: "Ou copie este link no seu navegador:",
  emailLinkNote: "Este link é só para você; não o encaminhe.",
  emailReminderLinkNote: "Este link é só para você. Ele substitui qualquer link anterior, e o que você já começou está salvo.",
  emailCloses: "A pesquisa termina em {date}.",
  emailSubject: "{org} gostaria de saber a sua opinião",
  emailReminderSubject: "Lembrete: {org} gostaria de saber a sua opinião",
};
