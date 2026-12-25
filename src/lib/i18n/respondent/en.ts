/**
 * Every word Talentz itself shows to someone answering a survey, in English,
 * the original. Other languages have the same keys (the type checks that).
 * {org}, {title}, {n} and so on are filled in by fill() in ../fill.ts.
 */
export const en = {
  pageTitle: "Your views",
  loading: "Loading…",

  // Top of the survey
  wouldLikeViews: "{org} would like your views.",
  instructions: "For each statement, choose how much you agree.",
  promise:
    "Your answers are combined with everyone else's. Results are only shown when at least 5 people have answered, and nobody can see which answers are yours.",
  welcomeBack: "Welcome back. Your earlier answers are filled in below.",
  closesOn: "This survey closes on {date} (your local time).",
  addToCalendar: "Add closing date to calendar",
  calendarNote: "If this date changes, add it again. Calendars don't update by themselves.",

  // Languages
  language: "Language",
  computerTranslated:
    "Talentz's own words on this page, such as buttons and the privacy notice, were translated by a computer and have not been checked by a person. If something is unclear, ask the person who sent you this survey.",
  commentsByLanguage:
    "This survey is offered in more than one language. Comments in a language are shown only when at least 5 people have written comments in it. Talentz works out the language from the words, so now and then it can be wrong.",

  // Privacy notice
  noticeTitle: "Privacy notice: what is collected and who sees it",
  noticeCollectHeading: "What we collect",
  noticeCollect:
    "Your answers to the questions, any comments you write, the group you were added to (such as a team or location) if there is one, and the date you send your answers. The time is not recorded.",
  noticeProgress:
    "While you're still answering, your progress is saved with your private link so you can come back to it. When you send your answers, that saved copy is deleted and your answers are stored without your name or email address.",
  noticeWhoHeading: "Who sees what",
  noticeWho: "{org} sees only combined results. Nothing is shown for a group until at least 5 people in it have answered.",
  noticeComments:
    "Comments are shown word for word but without names. Please leave out anything that would show who you are or name other people.",
  noticeAi:
    "{org} uses an AI service it chose to group comments into themes. Names, email addresses and phone numbers are taken out of comments before they are sent, and only once at least 5 people have answered.",
  noticeLanguage:
    "The language you choose isn't recorded. Comments in a language stay hidden until at least 5 people have written in it.",
  noticeEmailHeading: "Your email address",
  noticeEmail:
    "It is used only to send you this private link and reminders, and to note whether your link has been used so it can't be used twice. Once you send your answers, nothing links them to your email address.",
  noticeQuestionsHeading: "Questions",
  noticeContact: "If you have questions about this survey or your data, contact {contact}.",
  noticeNoContact: "If you have questions about this survey or your data, ask the person who sent it to you.",
  noticePolicy: "Read the full privacy policy (opens in a new tab)",
  noticeRead: "Read the privacy notice",

  // Added to noticeEmail when the survey repeats with the same people (see wordsFor)
  repeatingEmail:
    "This survey is repeated every few months, so your address is also kept to send you the next one, whether or not you answer this time. Ask to be taken off the list if you don't want that.",

  // A survey that stays open as people join or leave: these take the place of
  // promise, noticeCollect, noticeWho and noticeEmail (see wordsFor)
  ongoingPromise:
    "Your answers are combined with other people's, and nobody can see which are yours. This survey stays open as people come and go, so answers join the results only in groups of 5 or more, after the three-month period they were given in has ended.",
  ongoingCollect:
    "Your answers to the questions, any comments you write, and which three-month period you send them in. The day and time are not recorded.",
  ongoingWho:
    "{org} sees only combined results, and isn't told how many answers are waiting to join them. New answers join only when there are at least 5 of them.",
  ongoingEmail:
    "It is used only to send you this private link, and to note whether your link has been used so it can't be used twice. It is deleted about 30 days after the link is sent, whether or not you answer. Until the survey closes, a scrambled code made from it is kept, only so that nobody is asked twice. Once you send your answers, nothing links them to your email address.",

  // The questions
  scale1: "Strongly disagree",
  scale2: "Disagree",
  scale3: "Neither agree nor disagree",
  scale4: "Agree",
  scale5: "Strongly agree",
  dontKnow: "Don't know",
  openHeading: "In your own words",
  openHint: "These are optional. Please don't include names.",
  chooseAnswer: "Please choose an answer.",
  answeredCount: "{n} of {total} statements answered",
  // Recommend scores and choice questions. The "All" lines are for surveys that have them
  moreHeading: "A few more questions",
  moreHint: "Your answers are counted together with everyone else's. A choice that only a few people made is never shown.",
  preferNot: "Prefer not to say",
  recommendLow: "Not at all likely",
  recommendHigh: "Extremely likely",
  answeredCountAll: "{n} of {total} questions answered",
  missingOneAll: "Please answer 1 more question before sending. It's marked below.",
  missingManyAll: "Please answer {n} more questions before sending. They're marked below.",

  // Saving and sending
  submit: "Send my answers",
  sending: "Sending…",
  saveLater: "Save and finish later",
  saving: "Saving…",
  savedAuto: "Your answers are saved as you go.",
  savedManual: "Saved. Open the same link from your email any time to carry on.",
  previewSaved: "Preview: nothing is saved.",
  notSavedOffline: "Not saved: the connection was lost. Your answers are still on this page, and Talentz will keep trying.",
  notSentOffline:
    "We couldn't confirm that your answers were sent. They are still on this page. Check your internet connection, then send them again. If they did arrive the first time, we'll tell you.",
  notSaved: "Your answers couldn't be saved.",
  codeNoSaving:
    "Answers aren't saved part way when you use a code, so nobody else holding the card could see them. Send them when you're done.",
  missingOne: "Please answer 1 more statement before sending. It's marked below.",
  missingMany: "Please answer {n} more statements before sending. They're marked below.",
  stoppedInvalid: "This link no longer works, so your answers couldn't be saved.",
  stoppedClosed: "This survey has closed, so your answers couldn't be saved.",
  stoppedUsed: "Answers from this link have already been sent.",
  thanksTitle: "Thank you, your answers have been sent",
  thanksText: "There's nothing more to do. You can close this page.",
  previewThanks: "This is the thank-you page people see. In this preview, nothing was sent or saved.",

  // Links that can't be used
  badLinkTitle: "This link doesn't work",
  badLink: "Check that you copied the whole link from your email. If it still doesn't work, ask the person who sent it for a new one.",
  closedTitle: "This survey is closed",
  closed: "It's no longer taking answers. Thank you for your interest.",
  usedTitle: "You've already answered",
  used: "Thank you. Your answers have been saved, and there's nothing more to do.",
  tooManyTitle: "Too many tries",
  tooMany: "Too many codes were tried from here. Please wait 15 minutes, then try again.",
  badCodeTitle: "This code doesn't work",
  badCode:
    "Check the code on your card and type it again. If it still doesn't work, ask the person who gave you the card for a new one.",
  typeCode: "Type your code",

  // 360 feedback: {name} is the first name of the person it is about
  feedbackWouldLike:
    "{org} would like your feedback on how {name} works.",
  feedbackTitle:
    "Feedback for {name}",
  feedbackInstructions:
    "For each statement, choose how much you agree, from what you have seen of {name}'s work. Choose \"Don't know\" if you haven't seen it.",
  feedbackPromise:
    "Your answers are combined with at least 4 other people's and never shown on their own. {name} sees each group's results only where 5 or more people in it answered, and comments only as themes, never word for word. Nobody can see which answers are yours.",

  // Codes from a printed card: the page to type one, and the card itself
  codeTitle: "Enter your code",
  codeIntro: "Type the code from the card you were given to start the survey.",
  codeLabel: "Your code",
  codeHint: "10 letters and numbers. Capitals, spaces and the dash don't matter.",
  codeStart: "Start",
  codeChecking: "Checking…",
  codeEmpty: "Type the code from your card.",
  codeFormat: "That doesn't look like a code. Codes have 10 letters and numbers, like K7MQ2-XR4TB.",
  codeWrong: "That code doesn't work. Check each letter and number against your card and try again.",
  codeUsed: "This code has already been used to send answers. Thank you.",
  codeRandom: "Cards are handed out at random, so nobody can see which card you got. Your answers are combined with everyone else's, and results are only shown when at least 5 people have answered.",
  codeOnce: "Each code works once. Answers aren't saved part way, so answer in one go and send them when you're done.",
  codeLost: "Lost your card, or the code won't work? Ask the person who gave it to you for a new one.",
  cardLabel: "Your private code",
  cardHow: "Type it at {address}, or scan the square.",
  cardPrivacy: "Nobody can see which card you got. The code works once.",

  // Invitation and reminder emails
  emailHello: "Hello,",
  emailInvite: '{org} would like your views in "{title}".',
  emailReminder: 'A reminder: {org} would still like your views in "{title}".',
  emailAnswerHere: "Answer here (it takes a few minutes):",
  emailButton: "Answer the questions",
  emailCopyLink: "Or copy this link into your browser:",
  emailLinkNote: "This link is just for you, so please don't forward it.",
  emailReminderLinkNote: "This link is just for you. It replaces any earlier link, and anything you already started is saved.",
  emailCloses: "It closes on {date}.",
  emailSubject: "{org} would like your views",
  emailReminderSubject: "Reminder: {org} would like your views",
};

export type RespondentWords = Record<keyof typeof en, string>;
