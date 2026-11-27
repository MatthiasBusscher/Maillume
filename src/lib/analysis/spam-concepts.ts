import { hasCooccurringContext } from "./context";
import type { EvidenceId } from "./evidence";

// Spam families detected from combinations of concepts. Unlike the older
// commercial-pitch check, an "unsubscribe" footer does not suppress these:
// unsolicited mail carries one too. Explicit consent ("you signed up") is
// handled at message level by hasExplicitConsent instead.

const REQUESTED = [
  /\b(?:as requested|you requested|requested by you|as discussed|we discussed|thanks for your call)\b/i,
  /\b(?:zoals besproken|zoals aangevraagd|zoals afgesproken|op uw verzoek|aangevraagde|door u aangevraagd|naar aanleiding van ons gesprek)\b/i,
  /\b(?:as agreed|thank you for sponsoring|bedankt voor uw sponsoring)\b/i,
];
const NEVER = /\b(?:nooit|never)\b/i;

// Cold outreach: "I came across your company" + a call or free audit.
const FIRST_CONTACT = [
  /\b(?:came across|found|noticed|looked at|was looking at)\b.{0,40}\b(?:your|you)\b/i,
  /\b(?:ik kwam|we kwamen|ik zag|wij zagen|ik heb gekeken naar)\b.{0,48}\b(?:uw|je|jullie)\b/i,
  /\b(?:businesses|companies|firms|ondernemers|bedrijven) (?:like yours|zoals u|zoals jij|zoals jullie)\b/i,
];
const PITCH_ACTION = [
  /\b(?:\d{1,2}[- ]minute (?:call|chat)|quick call|short call|free (?:audit|scan|analysis|consultation|quote)|reply (?:with )?["'‘’]?yes|book a (?:demo|call)|send (?:you|over) (?:a|some) (?:free|few))\b/i,
  /\b(?:kort (?:belletje|gesprek)|belletje van \d{1,2} minuten|gratis (?:scan|audit|analyse|offerte|berekening|adviesgesprek)|vrijblijvend(?:e)? (?:offerte|gesprek|kennismaking|demo|advies)|plan (?:een|direct een) (?:gesprek|demo))\b/i,
];

// Unsolicited business offers.
const SALES_HOOK = [
  /\b(?:meer (?:klanten|aanvragen|omzet|leads|bezoekers)|eerste pagina|vindbaarheid|hoger in google|concurrenten|groeien)\b/i,
  /\b(?:more (?:customers|clients|leads|sales|traffic)|page (?:one|1)|first page|ranking|rank higher|competitors|grow your)\b/i,
];
const BUSINESS_OFFER = [
  /\b(?:zonnepanelen|warmtepomp|energiecontract\w*|zakelijke energie|stroom en gas|website laten maken|nieuwe website|webdesign|vindbaarheid|seo|schoonmaak\w*|boekhoud\w*|administratiekantoor|uitzendkrachten|personeel|marketing|social media|drukwerk|bedrijfsfilm|leasewagen|incassobureau)\b/i,
  /\b(?:solar panels|energy (?:contract|bill)s?|new website|website redesign|web design|seo|office cleaning|cleaning|bookkeeping|staffing|marketing|social media|printing|leads?)\b/i,
];
const FREE_OR_SAVING = [
  /\b(?:gratis|kosteloos|vrijblijvend\w*|zonder verplichting|bespaar\w*|besparen|\d{1,2}% (?:goedkoper|lager|besparing))\b/i,
  /\b(?:free|no[- ]obligation|save|saving|\d{1,2}% (?:below|cheaper|less|off))\b/i,
];
const OFFER_ACTION = [
  /\b(?:vraag\b.{0,40}\baan|aanvragen|plan|boek|reageer|antwoord|bel ons|neem contact op)\b/i,
  /\b(?:request|book|schedule|reply|call us|get in touch|contact us)\b/i,
];

// Contact and lead lists for sale.
const CONTACT_LIST = [
  /\b(?:bestand|lijst|database|adressenbestand|bezoekerslijst|deelnemerslijst)\b.{0,48}\b(?:e-mailadressen|contacten|contactgegevens|ondernemers|beslissers|bedrijven)\b/i,
  /\b(?:list|database|file)\b.{0,48}\b(?:contacts|emails|decision[- ]makers|companies|attendees)\b/i,
];
const LIST_HOOK = [
  /\b(?:proefbestand|gratis proef|interesse|kopen|aanschaffen|prijs|prijsopgave)\b/i,
  /\b(?:sample|interested|purchase|buy|pricing)\b/i,
];

// Investment and crypto pitches with guaranteed or implausible returns.
const INVESTMENT = [
  /\b(?:crypto\w*|bitcoin|token\w*|presale|pre-sale|trading ?bot|ai-?trad\w*|forex|beleg\w*|inleg|rendement|investors?|returns?|profit|winst)\b/i,
];
const IMPLAUSIBLE_RETURN = [
  /\b(?:gegarandeerd|guaranteed|risk-free|risicoloos|passief inkomen|passive income|verdubbel\w*|double your|\d{2,3}x)\b/i,
  /\b\d{1,2}(?:[,.]\d)?% (?:rendement |return )?(?:per|a|each) (?:dag|week|maand|day|month)\b/i,
];

// Counterfeit goods.
const COUNTERFEIT = [
  /\b(?:replicas?|namaak|imitatie\w*|fabrieksprijzen|factory prices|swiss-style)\b/i,
];

// Miracle health products.
const HEALTH = [
  /\b(?:afvallen|val\b.{0,16}\baf|kilo|gewicht|vetverbranding|gewrichtspijn|potentie|bloeddruk|diabetes|capsules|supplement\w*|formule)\b/i,
  /\b(?:lose weight|weight loss|fat|joint pain|blood pressure|diabetes|capsules|supplements?|formula|pills?)\b/i,
];
const MIRACLE_CLAIM = [
  /\b(?:zonder (?:dieet|sport|moeite|recept)|klinisch bewezen|100% natuurlijk|wondermiddel|artsen (?:staan|zijn) versteld)\b/i,
  /\b(?:without (?:diet|exercise|a prescription)|no prescription needed|clinically proven|miracle|doctors (?:are|were) (?:stunned|amazed)|in \d{1,2} days)\b/i,
];

// Implausible job pay.
const JOB = [
  /\b(?:bijbaan|vacature|thuiswerk\w*|vanuit huis|parttime|assistent|meld je aan|solliciteer)\b/i,
  /\b(?:hiring|remote|job|assistant|part-time|apply|work from home)\b/i,
];
const HIGH_PAY = [
  /(?:€|\$|£)\s?\d{3,}.{0,20}\b(?:per dag|a day|per day|daily)\b/i,
  /(?:€|\$|£)\s?(?:[4-9]\d|\d{3,}).{0,12}\b(?:per uur|an hour|per hour)\b/i,
];
const EASY_WORK = [
  /\b(?:geen ervaring|1 uur per dag|vanaf je telefoon|flexibel|beperkt aantal plekken)\b/i,
  /\b(?:no experience|one hour a day|1 hour a day|from your phone|flexible|limited spots)\b/i,
];

// Offshore or nearshore developer staffing.
const DEV_STAFFING = [
  /\b(?:developers?|ontwikkelaars|programmeurs|dev team|offshore|nearshore)\b/i,
];
const RATE_OR_SCALE = [
  /(?:€|\$|£)\s?\d{2,3}\s?(?:\/\s?(?:hour|hr|uur)|per (?:hour|uur))/i,
  /\b(?:scale your team|grow your team|breid\b.{0,24}\bteam\b.{0,24}\buit|without recruitment costs|zonder wervingskosten)\b/i,
];
const MEETING = [
  /\b(?:call|meeting|demo|kennismaking|gesprek|afspraak)\b/i,
];

// Pay-to-speak conference invitations.
const SPEAKER = [/\b(?:speaker|spreker|keynote|panelist|sprekersplek)\b/i];
const SELECTED = [/\b(?:selected|chosen|geselecteerd|gekozen|uitgenodigd|invited)\b/i];
const SPEAKER_FEE = [
  /\b(?:fee|bijdrage|deelnamebijdrage|deelnamekosten|participation|investment)\b/i,
];

// Earn money by watching ads or videos.
const WATCH = [/\b(?:watch\w*|bekijk\w*|kijken)\b/i];
const ADS = [/\b(?:ads|adverts|advertenties|reclame\w*|videos|filmpjes)\b/i];
const EARN_BONUS = [/\b(?:earn|verdien\w*|bonus)\b/i];

// Bonds and funds with fixed or guaranteed returns.
const BONDS = [
  /\b(?:obligatie\w*|vastgoedobligatie\w*|bonds?|vastgoedfonds|property fund|minibonds?)\b/i,
];
const FIXED_RETURN = [
  /\b(?:vast rendement|fixed|gegarandeerd|guaranteed)\b/i,
  /\b\d{1,2}(?:[,.]\d)?% (?:per (?:jaar|year|annum)|a year)\b/i,
];

const INVEST_CALL = [
  /\b(?:investeer|beleg nu|inschrijven|schrijf (?:u|je) in|vanaf (?:€|\$|£)|beperkte beschikbaarheid|op=op)\b/i,
  /\b(?:invest now|minimum investment|limited availability|subscribe now|from (?:€|\$|£)\s?\d)/i,
];

// Paid review or rating tasks.
const REVIEW_TASK = [/\b(?:reviews?|beoordeel\w*|rate|rating)\b/i];
const PAY_PER_TASK = [
  /\b(?:per review|each review|per beoordeling|per taak|per task|each task)\b/i,
];
const VOLUME_OR_EASY = [
  /\b(?:per dag|a day|per day|geen ervaring|no experience|vanuit huis|from home)\b/i,
];

// Event sponsorship packages.
const SPONSOR = [/\b(?:sponsor\w*)\b/i];
const REACH = [
  /\b(?:pakket|package|bereik\w*|reach|in front of|exposure|zichtbaarheid)\b/i,
];
const DEADLINE = [/\b(?:reserveer|boek|book|secure|vóór|voor vrijdag|before)\b/i];

// Loans without a credit check.
const LOAN = [/\b(?:lenen|lening|krediet|loan|credit|cash)\b/i];
const NO_CREDIT_CHECK = [
  /\b(?:zonder bkr|zonder (?:bkr-)?toetsing|geen bkr|no credit check|bad credit (?:ok|welcome)|zonder controle)\b/i,
];

type Rule = { groups: RegExp[][]; evidence: EvidenceId; windowSize?: number };

const RULES: Rule[] = [
  { groups: [FIRST_CONTACT, SALES_HOOK, PITCH_ACTION], evidence: "unsolicited_sales", windowSize: 3 },
  { groups: [BUSINESS_OFFER, FREE_OR_SAVING, OFFER_ACTION], evidence: "unsolicited_sales", windowSize: 3 },
  { groups: [CONTACT_LIST, LIST_HOOK], evidence: "unsolicited_sales", windowSize: 3 },
  { groups: [INVESTMENT, IMPLAUSIBLE_RETURN], evidence: "investment_pitch" },
  { groups: [COUNTERFEIT], evidence: "high_risk_spam" },
  { groups: [HEALTH, MIRACLE_CLAIM], evidence: "high_risk_spam" },
  { groups: [JOB, HIGH_PAY, EASY_WORK], evidence: "investment_pitch", windowSize: 3 },
  { groups: [DEV_STAFFING, RATE_OR_SCALE, MEETING], evidence: "unsolicited_sales", windowSize: 3 },
  { groups: [SPEAKER, SELECTED, SPEAKER_FEE], evidence: "unsolicited_sales", windowSize: 3 },
  { groups: [WATCH, ADS, EARN_BONUS], evidence: "investment_pitch" },
  { groups: [BONDS, FIXED_RETURN, INVEST_CALL], evidence: "investment_pitch", windowSize: 3 },
  { groups: [REVIEW_TASK, PAY_PER_TASK, VOLUME_OR_EASY], evidence: "investment_pitch", windowSize: 3 },
  { groups: [SPONSOR, REACH, DEADLINE], evidence: "unsolicited_sales", windowSize: 3 },
  { groups: [LOAN, NO_CREDIT_CHECK], evidence: "investment_pitch" },
];

export function collectSpamConceptEvidence(content: string): EvidenceId[] {
  const evidence = new Set<EvidenceId>();
  for (const rule of RULES) {
    if (
      hasCooccurringContext(content, rule.groups, {
        suppressions: [...REQUESTED, NEVER],
        windowSize: rule.windowSize ?? 2,
      })
    ) {
      evidence.add(rule.evidence);
    }
  }
  return Array.from(evidence);
}

// Explicit consent, not just an unsubscribe link: "you signed up", "as a
// subscriber", "dear member". It clears ordinary promotion signals, never
// dubious content such as guaranteed returns, counterfeits, or miracle cures.
const EXPLICIT_CONSENT = [
  /\b(?:omdat je je hebt aangemeld|omdat u zich hebt aangemeld|als abonnee|als lid|beste lid|ledenportaal|alleen voor leden|gratis voor leden|leden krijgen|(?:je|uw) lidmaatschap|bedankt voor (?:je|uw) (?:bestelling|aankoop)|omdat (?:je|u) klant bij ons (?:bent|is))\b/i,
  /\b(?:because you (?:signed up|subscribed)|as a (?:newsletter )?(?:subscriber|member)|dear member|members[- ]only|member portal|free for members|members get|your (?:\w+ )?membership|thanks for your (?:order|purchase))\b/i,
];
export const CONSENT_CLEARED_EVIDENCE: readonly EvidenceId[] = [
  "unsolicited_sales",
  "prize_promotion",
  "statistical_unwanted_text",
];

export function hasExplicitConsent(content: string): boolean {
  return EXPLICIT_CONSENT.some((pattern) => pattern.test(content));
}

// Transactional notices that the English statistical model tends to mistake
// for unwanted mail: "your prescription is ready", "uw rekening staat klaar".
export const TRANSACTIONAL_NOTICE = [
  /\b(?:your|je|uw)\b.{0,32}\b(?:prescription|medicijnen|herhaalmedicatie|medicatie|storage|opslag|statement|afschrift|bill|rekening|order|bestelling|recording|opname|pension|pensioen|booking|boeking|appointment|afspraak)\b.{0,48}\b(?:is ready|is available|is almost full|has shipped|has been posted|staat klaar|ligt klaar|ligt voor u klaar|is bijna vol|is verzonden|is beschikbaar)\b/i,
];
