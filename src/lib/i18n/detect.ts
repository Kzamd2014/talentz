/**
 * The language a comment is written in, worked out from its words alone, with
 * no outside service. Used only to hold comments back in surveys offered in
 * several languages (commentWritersToShow in src/lib/privacy/floor.ts), and
 * never shown.
 *
 * A comment filed under the wrong language would show a lone writer, so it
 * errs heavily on the side of "can't tell": at least two known words, at
 * least half of all the words, and nothing that points to another language.
 * Everything it can't tell starts with "x-" and is never shown. Word lists
 * can't be right every time, least of all for languages that borrow a lot,
 * so the pages say that it can miss.
 */
import type { LanguageCode } from "./languages";

const UNCLEAR = "x-unclear";
export const isMixedLanguage = (language: string) => language.startsWith("x-");

/** Characters only simplified Chinese uses. Without one, a text could as well be traditional Chinese or Japanese. */
const SIMPLIFIED = /[们这个时间说对来为与后开关门问见没还过应该让从并员团队议点么样实发进经长东车书电话里听减压请给觉认识谈导领产业务总决报结绩评计划设备资费钱级职责荐转选换单处难张须顾愿虑气热爱烦轻]/u;
/** Common characters of traditional Chinese and written Cantonese. */
const NOT_SIMPLIFIED = /[們個這時間說對會來為與後開關門問學國沒還過應該讓從並員團隊議點麼樣實發進經長東車書電話裡聽減壓請給覺認識談導領產業務總決報結績評計劃設備資費錢級職責薦轉選換單處難張須顧願慮氣熱愛煩輕見嘅咗唔係啲喺冇嚟哋]/u;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
/** Letters Arabic doesn't have, and Persian words typed on an Arabic keyboard. */
const NOT_ARABIC = /[پچژگکیٹڈڑںےۀەڤ]|(?<!\p{L})(?:است|را|به|كه|با|از|اين|براي|خوب|خيلي|ما را|هاي|شود|مي|ے)(?!\p{L})/u;
/** Everyday Arabic words, or any word with the Arabic "the". */
const ARABIC = /(?<!\p{L})(?:و?ال\p{L}{2,}|لل\p{L}{2,}|بال\p{L}{2,}|في|من|على|إلى|الى|أن|لا|ما|هذا|هذه|مع|عن|كل|لكن|أكثر|نحن|نحتاج|لدينا|ليس|غير|جدا|جدًا)(?!\p{L})/u;

const list = (words: string) => new Set(words.split(/\s+/));

/** Common words. A word used in several languages is in the list of each. */
const WORDS: Record<LatinLanguage | "x-latin", Set<string>[]> = {
  en: [
    list(
      "a the and is are was were of to in that it its we our us my i you your they their them he she his her him me with for not but have has had having more less be been being this these those on at by from as if so than then when what who whom how why which where there here can could should would will shall may might must do does did done don't doesn't didn't isn't aren't wasn't weren't won't wouldn't can't cannot couldn't shouldn't it's that's there's we're they're i'm we've i've you're he's she's very too much many need needs needed want wants wanted time times work works working worked people person good great better best bad worse worst clear clearer clearly help helps helpful manager managers leader leaders leadership listen listens listened meeting meetings every all any some none no nothing nobody somebody someone anyone everyone everything anything something each other others another about into out up down over under an or also only just really sometimes always never often usually rarely still keep keeps stop start make makes making made get gets getting give gives given take takes taken know knows known feel feels felt think thinks thought like likes love enjoy between because before after during while until since new enough together own same different long longer short shorter high higher low lower big small lot lots few fewer little most well day days week weeks month year today late early hours hour job jobs team teams office company business staff colleagues boss support supports supported supportive supporting feedback regular training tools tool project projects plan plans planning plenty decisions decision change changes changing priorities priority workload pay paid career growth learn learning skills communication communicate information questions question answers answer ideas idea problems problem issues issue customers customer care cares valued respected heard fair fairly unfair happy unhappy busy tired stressed pressure hard harder easy easier difficult slow slower fast faster quick quickly right wrong first last next one two three hire hiring using use used see seen say says said tell told ask asked asks explain explained talk talks talking share shares shared sharing trust trusts respect flexible flexibility home remote coffee room quiet space money budget deadlines deadline email emails system systems process processes simple please thank thanks everybody without across within around through again already even ever yet instead rather way ways things thing place places kind lack lacks missing improve improved improving improvement doing going goes go come comes back find finds found seem seems left leave leaves let run running set put call calls allow allowed able try trying real nice",
    ),
  ],
  es: [
    list(
      "el la los las de que y en un una unos unas es son era fue ser no nos nuestro nuestra nuestros nuestras mi mis su sus con por para más mas menos pero se lo le les hay muy mucho mucha muchos muchas demasiado demasiada demasiados demasiadas cuando está están estamos estoy como del al me yo tú usted ustedes ellos nosotros tenemos tengo tiene tienen falta faltan todo todos toda todas equipo equipos tiempo trabajo trabajar trabajamos gente personas reuniones reunión necesitamos necesito necesita mejor mejores mejorar peor bien mal buena bueno buen buenos poca poco pocas pocos jefe jefa jefes gracias nada nadie siempre nunca también tampoco sin sobre entre hacer hace hacemos puede pueden podemos o si sí ya aquí este esta esto estos estas ese esa eso porque qué cómo quién cada otro otra otros otras vez veces día días dia dias semana horas empresa oficina apoyo apoya ayuda ayudar escucha escuchan escuchar comunicación información decisiones cambios cambio carga horario sueldo salario formación proyecto proyectos planificar planificación claro clara clientes compañeros larga largas largo largos cansado cansados hasta desde antes después ahora solo sólo algo alguien quiero queremos creo parece gusta gustaría debería deberían herramientas prioridades respeto confianza presión excelente contento contenta",
    ),
  ],
  fr: [
    list(
      "le la les l de des du d et est sont était été être que qui qu quoi nous notre nos mon ma mes votre vos vous leur leurs avec pour pas plus moins mais ne n se ce c c'est n'est s'est qu'on qu'il d'une d'un cette ces cet un une dans sur sous il elle ils elles on y a ai as ont avons avez au aux je j'ai j'aime tu trop très quand équipe équipes temps travail travailler gens personnes réunions réunion manque manquent besoin mieux meilleur meilleure améliorer bien bon bonne bons mal beaucoup peu tout tous toute toutes rien personne toujours jamais souvent aussi sans entre faire fait peut peuvent pouvons faut si ou où comme par chaque autre autres jour jours semaine heures entreprise bureau chef cheffe responsable responsables soutien aide écoute écouter écoutent communication information informations décisions changements changement charge salaire formation projet projets planifier clair claire clairs clients collègues longues longue long fatigué fatiguée avant après maintenant encore merci même alors parce car outils priorités respect confiance pression content contente agréable assez",
    ),
  ],
  de: [
    list(
      "der die das des den dem und ist sind war waren sein nicht kein keine keinen wir uns unser unsere unseren unserem mein meine meinen meiner mit für zu zum zur viel viele vielen wenig wenige mehr weniger aber es ein eine einen einem einer im in auf auch sehr wenn weil dass ich man sie er ihr ihre von vom haben hat habe hatte wird werden wurde zeit arbeit arbeiten leute besser gut gute guten guter schlecht immer nie oft alle alles allen nichts niemand brauchen brauche braucht besprechungen meetings führung wie was wer wo oder ohne zwischen machen macht kann können könnte sollte sollten muss müssen sich bei nach nur noch als an am aus über unter durch vor bis seit schon jetzt hier dort diese dieser dieses jeder jede jeden tag tage woche stunden firma unternehmen büro chef chefin vorgesetzte vorgesetzter vorgesetzten unterstützung unterstützt hilfe hilft zuhören hört kommunikation informationen entscheidungen veränderungen gehalt schulung weiterbildung projekt projekte planung klare klarer klar kunden kollegen kolleginnen lange lang müde danke genug wichtig werkzeuge prioritäten respekt vertrauen druck zufrieden bitte mir mich dir ihnen",
    ),
  ],
  "pt-BR": [
    list(
      "o a os as de que e em um uma uns umas é são era foi ser não nos nós nosso nossa nossos nossas meu minha meus minhas seu sua seus suas com por para pra mais menos mas se do da dos das no na nas ao aos à muito muita muitos muitas demais quando está estão estamos estou como eu você vocês eles temos tenho tem têm falta faltam equipe equipes tempo trabalho trabalhar trabalhamos gente pessoas reuniões reunião precisamos preciso precisa melhor melhores melhorar pior bem mal bom boa bons boas pouco pouca poucos chefe chefes gestor gestora obrigado obrigada nada ninguém sempre nunca também sem sobre entre fazer faz pode podem podemos tudo todos toda todas ou já aqui este esta isto esse essa isso porque cada outro outra outros outras vez vezes dia dias semana horas empresa escritório apoio apoia ajuda ajudar escuta escutam ouve ouvir comunicação informação informações decisões mudanças mudança carga salário treinamento projeto projetos planejar planejamento claro clara clientes colegas longas longa longo cansado cansados até desde antes depois agora só algo alguém quero acho parece gosto gostaria deveria ferramentas prioridades respeito confiança pressão contente excelente pela pelo num numa",
    ),
  ],
  // Kept apart so that each counts on its own: together they would outvote the languages above.
  "x-latin": [
    list("de het een en van is zijn was niet geen wij we ons onze mijn met voor te veel meer minder maar dat die er op aan bij ook als ik je hebben heb heeft wordt worden tijd werk mensen beter goed altijd nooit alles niets om naar uit over wat hoe in orde prima manager super geweldig fijn leuk werkt collega's vergaderingen nog kan zou"),
    list("il lo la gli le i di che e è sono in un una uno non ci nostro nostra mio mia con per più meno ma si del della dei delle nel nella al alla molto molti troppo troppe troppi quando come io abbiamo ho manca tempo lavoro gente persone riunioni meglio bene male poco sempre mai anche senza tra fare può tutto tutti"),
    list("mange få nok ledelse leder folk og er det den de en et at i på til af av for med ikke vi vores våre vår jeg har var mere mer mindre men som om der når kan skal meget veldig mye tid arbejde arbeid møder møter bedre godt alt ingen alltid altid aldrig aldri også"),
    list("många få nog ledning chef folk och är det den de en ett att i på till av för med inte vi våra vår jag har var mer mindre men som om när kan ska mycket tid arbete möten bättre bra allt inga alltid aldrig också"),
    list("i w z na do nie się jest są to że co jak my nasz nasza nasze mam mamy za dużo mało więcej mniej ale czy tak przez dla od po przy oraz lub czas czasu pracy praca pracę ludzi ludzie spotkań lepiej zawsze nigdy wszystko żeby bardzo"),
    list("și şi este sunt nu ne noi nostru noastră cu pentru mai mult multe mulți puțin dar că să în pe la un o din de a fi avem am timp muncă oameni ședințe bine foarte prea când cum tot"),
    list("ve bir bu çok daha az için ile değil var yok biz bizim ben ama ne nasıl zaman iş insanlar toplantı iyi her şey de da mi gibi olarak olan ihtiyacımız"),
    list("và là của có không chúng tôi ta cho với nhiều ít hơn nhưng rất thời gian công việc người họp tốt được trong một các những cần khi để"),
    list("komunikasi manajer tim gaji kerjasama dan yang di ke dari ini itu tidak ada kami kita saya untuk dengan lebih kurang tapi sangat terlalu banyak waktu kerja orang rapat baik selalu tidak bisa perlu pada juga"),
    list("ang ng mga sa na at ay ko namin natin kami tayo hindi may wala para mas marami may sana siya ang manager mabait po namin yung lang ba wala more time very supportive kulang pero oras trabaho tao lang po din rin"),
    list("a az és nem van egy hogy mi több kevés de is meg ez nagyon idő munka emberek jobb sok"),
    list("a je v na se že to není jsou my náš více méně ale pro s z do o jak čas práce lidé schůzek velmi moc sa nie sú viac pre"),
    list("ja on ei se että me meidän olla mutta enemmän liian paljon aikaa työ hyvä kun kuin myös"),
    // Catalan, Galician, Asturian.
    list("el la els les de que i en un una és es són no ens nostre nostra meu meva mi amb per més menys però molt massa temps feina gent reunions cap escolta escolten parla parlen mai sempre tot tots bé millor necessitem falta comunicació direcció dolenta llargues equip"),
    list("o a os as de que e é en un unha non nos noso nosa meu miña con por para máis menos pero moi moito moitas demasiado tempo traballo xente xefe xefa escoita reunións son longas facer ben mellor falta persoal temos sempre nunca equipo nun el escucha"),
    // Hindi and Urdu in Latin letters, Nigerian Pidgin, Haitian Creole, Vietnamese without accents, Papiamento.
    list("hai hain nahi nahin ka ki ke ko se mein aur bahut zyada kam hum hamara hamare mera mere liye kaam accha acha achha chahiye hota milta milti log samay par bhi toh kya sab to me tha ho gaya raha rahe"),
    list("dey no na wey una oga abeg pikin dem e be sef sabi wetin don go make we fit for us chop plenty wahala am too much and di dat"),
    list("li nou pa yo mwen ou ak pou nan yon gen bezwen tan travay moun plis twop bon anpil se ki fè tout sa men lè ekip pi"),
    list("va la cua co khong chung toi ta cho voi nhieu it hon nhung rat thoi gian cong viec nguoi hop tot duoc trong mot cac can khi de them qua nhan"),
    list("nos tin mester di mas tempo e ta no un hopi pa ku den mi bo nan trabou hende bon"),
    list("mir brauchen méi zäit d'aarbecht an ass sinn net eis vill ze keng mat fir de den gutt wéi och hunn"),
    list("na ya wa kwa ni za katika sisi yetu zaidi lakini sana muda kazi watu"),
  ],
};
type LatinLanguage = Extract<LanguageCode, "en" | "es" | "fr" | "de" | "pt-BR">;

/** Words that give away Nigerian Pidgin or Hindi in Latin letters, which otherwise read much like English. */
const GIVEAWAY = list("dey wetin abeg sabi oga una nahi nahin hai hain bahut zyada chahiye");

/** Letters beyond a to z that each language uses, with a few that borrowed words bring in. */
const LETTERS: Record<LatinLanguage, RegExp> = {
  en: /^[a-zéï]+$/,
  es: /^[a-záéíóúüñ]+$/,
  fr: /^[a-zàâæçéèêëîïôœùûüÿ]+$/,
  de: /^[a-zäöüßé]+$/,
  "pt-BR": /^[a-záàâãçéêíóôõúü]+$/,
};

export function commentLanguage(text: string): string {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (letters === 0) return UNCLEAR;
  const latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  if (latin < letters / 2) {
    const mostly = (script: RegExp) => (text.match(script)?.length ?? 0) >= letters * 0.8;
    if (mostly(/\p{Script=Han}/gu)) return !KANA.test(text) && SIMPLIFIED.test(text) && !NOT_SIMPLIFIED.test(text) ? "zh-Hans" : UNCLEAR;
    if (mostly(/\p{Script=Arabic}/gu)) return ARABIC.test(text) && !NOT_ARABIC.test(text) ? "ar" : UNCLEAR;
    return UNCLEAR;
  }
  if (latin < letters * 0.9) return UNCLEAR;

  const words = text.toLowerCase().normalize("NFC").replaceAll("’", "'").match(/\p{L}+(?:'\p{L}+)*/gu) ?? [];
  if (words.some((w) => GIVEAWAY.has(w))) return UNCLEAR;
  const scores = Object.entries(WORDS)
    .map(([code, lists]) => ({ code, lists, hits: Math.max(...lists.map((l) => words.filter((w) => l.has(w)).length)) }))
    .sort((a, b) => b.hits - a.hits);
  const [best, second] = scores;
  if (best.code === "x-latin" || best.hits < 2 || best.hits < words.length / 2 || best.hits === second.hits) return UNCLEAR;
  const rest = words.filter((w) => !best.lists.some((l) => l.has(w)));
  // Even one word that belongs to another language and not to this one: perhaps two languages in one comment.
  if (scores.some((s) => s.code !== best.code && s.lists.some((l) => rest.some((w) => l.has(w))))) return UNCLEAR;
  // A letter the language doesn't have means other words are mixed in.
  const known = LETTERS[best.code as LatinLanguage];
  return words.every((w) => known.test(w.replaceAll("'", ""))) ? best.code : UNCLEAR;
}
