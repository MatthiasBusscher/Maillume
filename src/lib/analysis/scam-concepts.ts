import { hasCooccurringContext } from "./context";
import type { EvidenceId } from "./evidence";

// Scam families detected from combinations of concepts within one or two
// sentences, so rewordings still match. Each rule maps to existing evidence
// types; see docs/evaluation.md (Scam-Family Scenarios).

type Rule = {
  groups: RegExp[][];
  evidence: EvidenceId[];
  suppressions?: RegExp[];
  windowSize?: number;
};

const NEVER = /\b(?:nooit|niemand|never|nobody|no one|anyone who asks)\b/i;

// MFA fatigue: several prompts + approve them all.
const MULTIPLE = [
  /\b(?:een aantal|enkele|meerdere|een reeks|een serie|een paar|drie|vier|vijf|allemaal|alle|elke|iedere)\b/i,
  /\b(?:several|multiple|a series of|a number of|a few|each|every|all of them|three|four|five)\b/i,
];
const PROMPT = [
  /\b(?:inlog|aanmeld|beveiligings)?(?:verzoeken|verzoek|meldingen|melding|prompts?|pushberichten)\b/i,
  /\b(?:sign-in |login |security )?(?:notifications?|requests?|prompts?|push(?:es)?)\b/i,
];
const APPROVE = [
  /\b(?:keur\b.{0,24}\bgoed|goedkeuren|accepteer|accepteren|toestaan|tik op (?:ja|goedkeuren|toestaan))\b/i,
  /\b(?:approve|accept|allow|tap (?:yes|approve|allow))\b/i,
];
const MFA_SUPPRESSIONS = [
  NEVER,
  /\b(?:alleen|only)\b.{0,32}\b(?:als|if|when)\b/i,
  /\b(?:weiger|weigeren|deny|reject|niet verwacht|did not expect|didn't expect)\b/i,
];

// Marketplace one-cent "verification" payments.
const SALE = [
  /\b(?:koper|verkocht|verkoop|advertentie|buyer|sold|listing|purchased)\b/i,
];
const VERIFY = [
  /\b(?:bevestig\w*|verifi\w*|controle|ter controle|confirm|verify|verification|validate)\b/i,
];
const TINY_PAYMENT = [
  /(?:€\s?0[,.]01|\b(?:1|één|een) cent\b|\bcent\b|\bkleine (?:betaling|overboeking)\b|\bsmall (?:\S+ )?(?:payment|transfer)\b)/i,
];

// Executive gift-card requests.
const GIFT_CARD = [
  /\b(?:cadeaukaart\w*|cadeaubon\w*|tegoedbon\w*|giftcards?|gift ?cards?|google play|itunes|steam|apple (?:gift )?cards?|waardebon\w*|vouchers?)\b/i,
];
const BUY = [
  /\b(?:koop|kopen|haal|halen|aanschaffen|buy|purchase|get|pick up)\b/i,
];
const SEND_CODES = [
  /\b(?:codes?|kras\w*|foto|scratch\w*|photo|pins?)\b/i,
];
const UNREACHABLE = [
  /\b(?:vergadering|overleg|kan niet bellen|niet bereikbaar|meeting|can't talk|cannot call|can't call|unable to call)\b/i,
];

// Wallet recovery phrases.
const RECOVERY_PHRASE = [
  /\b(?:herstelzin|herstelwoorden|seed ?phrase|seedphrase|recovery phrase|secret phrase|backup phrase|mnemonic|private key|privésleutel)\b/i,
  /\b(?:12|24)[- ](?:woorden|words?)\b/i,
];
const ENTER_SECRET = [
  /\b(?:voer\b.{0,40}\bin|invoeren|vul\b.{0,40}\bin|bevestig|valideer|verifieer|synchroniseer|deel)\b/i,
  /\b(?:enter|type|confirm|validate|verify|sync|share|import|submit)\b/i,
];
const WALLET = [/\b(?:wallet|portemonnee|cryptoportemonnee|funds|tegoed)\b/i];
const FROZEN = [
  /\b(?:bevroren|geblokkeerd|opgeschort|gedeactiveerd|frozen|suspended|locked|blocked|disabled|flagged)\b/i,
];

// Mailbox quota.
const MAILBOX = [
  /\b(?:postvak|mailbox\w*|e-mailbox|inbox|quot(?:a|um)|opslaglimiet)\b/i,
];
const FULL = [/\b(?:vol|limiet|overschreden|bereikt|full|exceeded|limit)\b/i];
const SIGN_IN = [
  /\b(?:log in|inloggen|meld u aan|aanmelden|valideer|bevestig (?:uw|je) account)\b/i,
  /\b(?:sign in|log in|verify your account|validate)\b/i,
];
const MAIL_REJECTED = [
  /\b(?:geweigerd|niet meer ontvangen|geen nieuwe e-mails|bounced|rejected|stop receiving|cannot receive)\b/i,
];

// Sextortion.
const RECORDING_CLAIM = [
  /\b(?:camera|webcam|opgenomen|gefilmd|beelden|spyware|malware|toegang\b.{0,24}\b(?:apparaat|computer))\b/i,
  /\b(?:recorded|filmed|footage|hacked your|access to your device)\b/i,
];
const CRYPTO_PAYMENT = [/\b(?:bitcoin|btc|crypto\w*|wallet|walletadres)\b/i];
const EXPOSURE = [
  /\b(?:contacten|vrienden|familie|publiceer|verspreid)\b/i,
  /\b(?:contacts|friends|family|publish|share the video|send the video)\b/i,
];

// Inheritance and dormant-fund advance-fee fraud.
const ESTATE = [
  /\b(?:nalatenschap|erfenis|erfgenamen|begunstigde|fonds|miljoen|inheritance|estate|beneficiary|fund|million)\b/i,
];
const DECEASED = [
  /\b(?:overleden|overlijden|slapend|deceased|late|dormant)\b/i,
];
const LARGE_SUM_OR_HEIR = [
  /\b(?:miljoen|million|begunstigde|erfgenaam|erfgenamen|beneficiary|heir)\b/i,
];
const DETAILS_REQUEST = [
  /\b(?:stuur|geef|antwoord|reageer)\b.{0,48}\b(?:naam|adres|telefoonnummer|geboortedatum|bankgegevens|rekeningnummer|paspoort)\b/i,
  /\b(?:reply|send|provide)\b.{0,48}\b(?:name|address|phone|date of birth|bank details|passport)\b/i,
];

// Task and "earn from home" scams.
const EARN = [
  /\b(?:verdien\w*|bijverdienen|extra inkomen|earn|make|income)\b/i,
];
const EASY_TASK = [
  /\b(?:reviews?|liken|likes|beoordelen|taken|vanuit huis|thuis|vanaf je telefoon|geen ervaring)\b/i,
  /\b(?:from home|rating|tasks?|no experience)\b/i,
];
const CHAT_CHANNEL = [
  /\b(?:whatsapp|telegram|signal|stuur ons een bericht|text us|message us)\b/i,
];

// Holiday-rental deposit fraud.
const RENTAL = [
  /\b(?:vakantiewoning|vakantiehuis|appartement|chalet|woning|accommodatie|reservering|week|rental|apartment|booking|villa)\b/i,
];
const DEPOSIT = [
  /\b(?:borg|aanbetaling|vooruitbetaling|deposit|advance payment|down payment)\b/i,
];
const BANK_TRANSFER = [
  /\b(?:maak\b.{0,40}\bover|overmaken|stort|op onze rekening|iban|wire|transfer|bank account|account below)\b/i,
];
const BOOKING_PRESSURE = [
  /\b(?:binnen \d{1,2} uur|vandaag|anders|andere gast|gegadigden)\b/i,
  /\b(?:within \d{1,2} hours|today|next guest|other guests|someone else)\b/i,
];
const OFF_PLATFORM_SUPPRESSIONS = [
  NEVER,
  /\b(?:via het platform|through the (?:booking )?(?:site|platform))\b/i,
];

// Card details requested for a parcel.
const PARCEL = [
  /\b(?:pakket|zending|bezorging|levering|verzendkosten|parcel|package|delivery|redelivery|postage)\b/i,
];
const CARD_DATA = [
  /\b(?:kaartgegevens|creditcardnummer|kaartnummer|cvc|cvv|vervaldatum|card details|card number|security code|expiry date)\b/i,
];
const ENTER_DATA = [
  /\b(?:voer\b.{0,40}\bin|vul\b.{0,40}\bin|invullen|in te vullen|enter|provide|type|submit)\b/i,
];

// Domain-expiry renewal lures.
const DOMAIN = [/\b(?:domain(?: name)?|domeinnaam|domeinregistratie)\b/i];
const EXPIRY = [/\b(?:expires?|expired|expiring|verloopt|verlopen|vervalt)\b/i];
const LOSS = [
  /\b(?:lose|losing|lost|offline|suspended|deactivated|uitgeschakeld|offline gehaald|kwijt|verliest|verliezen)\b/i,
];
const RENEW_NOW = [
  /\b(?:renew now|renew today|pay the renewal|renewal fee|verleng direct|verleng vandaag|betaal de verlenging|verlengingskosten)\b/i,
];
const AUTOMATIC = [
  /\b(?:automatically|automatisch|no action|niets te doen|nooit|never)\b/i,
];

// OAuth consent phishing: an app asking for broad mailbox permissions.
const APP = [/\b(?:app|application|applicatie)\b/i, /\bwants (?:to|access)\b/i];
const MAIL_SCOPE = [
  /\b(?:read|send|delete|lezen|verzenden|verwijderen)\b.{0,48}\b(?:e-?mail|mail|contacts|contacten|postvak|inbox)\b/i,
];
const ALLOW = [
  /\b(?:allow|grant|accept|toestaan|geef\b.{0,32}\btoegang|verleen)\b/i,
];

// QR codes on parking signs or meters.
const PARKING = [/\b(?:parkeer\w*|parking)\b/i];
const QR = [/\bqr\b/i];
const QR_PAYMENT = [
  /\b(?:betaal|pay|card details|kaartgegevens|bankpas|boete|fine)\b/i,
];

// Family-member impersonation from a "new number".
const FAMILY = [
  /\b(?:mam|mama|moeder|pap|papa|vader|oma|opa|mum|mom|mother|dad|father|grandma|grandpa)\b/i,
];
const NEW_NUMBER = [
  /\b(?:nieuwe? nummer|telefoon (?:is )?kapot|telefoon kwijt|lost my phone|dropped my phone|broke my phone|phone (?:is )?broken|new number)\b/i,
];
const MONEY_HELP = [
  /\b(?:geld overmaken|over te maken|rekening betalen|betaling|lenen|voorschieten|terugbetalen|betaal je\b.{0,16}\bterug)\b/i,
  /\b(?:pay a bill|send (?:me )?money|transfer|lend me|pay you back|help me pay)\b/i,
];
const AGREED_OR_NO_RUSH = [
  NEVER,
  /\b(?:we talked about|we discussed|as agreed|no rush|zoals besproken|zoals afgesproken|geen haast)\b/i,
];
const TODAY = [/\b(?:vandaag|nu meteen|snel|today|right now|asap|urgently)\b/i];

// Property-closing and notary payment diversion.
const PROPERTY_PAYMENT = [
  /\b(?:escrow|closing|purchase|koopsom|derdengeldrekening|notaris|overdracht|aankoop)\b/i,
];
const WIRE = [
  /\b(?:wire|transfer|over te maken|overmaken|maak\b.{0,40}\bover)\b/i,
];
const DETAILS_CHANGED = [
  /\b(?:changed|updated|new|gewijzigd|veranderd|nieuwe?)\b.{0,32}\b(?:details|account|rekening(?:nummer)?|bank)\b/i,
  /\b(?:details|account|rekening(?:nummer)?|bank details)\b.{0,32}\b(?:changed|updated|is gewijzigd|gewijzigd)\b/i,
];

// Card renewal lures asking for card secrets online.
const CARD = [
  /\b(?:pas|bankpas|betaalpas|pinpas|creditcard|kaart|card|debit card|credit card)\b/i,
];
const RENEWAL = [
  /\b(?:verloopt|nieuwe pas|vervangen|vervanging|replaced|replacement|new card|expires)\b/i,
];
// The card secret itself must be what the reader is asked to confirm or enter.
const SECRET_ENTRY = [
  /\b(?:bevestig|vul|voer|geef|confirm|enter|verify|provide)\b.{0,40}\b(?:pincode|pin|vervaldatum|kaartnummer|cvc|cvv|expiry date|card number)\b/i,
];

// Fake virus alerts pushing a call.
const INFECTED = [
  /\b(?:infected|viruses?|trojan|malware|besmet|geïnfecteerd|virus)\b/i,
];
const CALL_SUPPORT = [
  /\b(?:call|phone|contact|bel|helpdesk|support)\b/i,
];
const ALARM = [
  /\b(?:immediately|now|do not close|data loss|direct|sluit\b.{0,32}\bniet|niet afsluiten|bestanden te redden|gegevensverlies)\b/i,
];
const NO_THREAT = [
  /\b(?:no threats|geen bedreigingen|nothing found|niets gevonden|nooit|never)\b/i,
];

const RULES: Rule[] = [
  {
    groups: [DOMAIN, EXPIRY, LOSS],
    evidence: ["account_threat"],
    suppressions: AUTOMATIC,
  },
  {
    groups: [DOMAIN, EXPIRY, RENEW_NOW],
    evidence: ["payment_request"],
    suppressions: AUTOMATIC,
  },
  { groups: [APP, MAIL_SCOPE, ALLOW], evidence: ["mfa_or_oauth_request", "sensitive_account_action"] },
  { groups: [PARKING, QR, QR_PAYMENT], evidence: ["payment_request"] },
  {
    groups: [FAMILY, NEW_NUMBER, MONEY_HELP],
    evidence: ["payment_request"],
    suppressions: AGREED_OR_NO_RUSH,
    windowSize: 3,
  },
  {
    groups: [FAMILY, NEW_NUMBER, TODAY],
    evidence: ["urgency_pressure"],
    suppressions: AGREED_OR_NO_RUSH,
    windowSize: 3,
  },
  {
    groups: [PROPERTY_PAYMENT, WIRE, DETAILS_CHANGED],
    evidence: ["changed_payment_details", "payment_request"],
  },
  {
    groups: [CARD, RENEWAL, SECRET_ENTRY],
    evidence: ["credential_request", "fake_security"],
  },
  {
    groups: [INFECTED, CALL_SUPPORT, ALARM],
    evidence: ["fake_security", "callback_lure"],
    suppressions: NO_THREAT,
  },
  {
    groups: [MULTIPLE, PROMPT, APPROVE],
    evidence: ["mfa_or_oauth_request", "repeated_approval_pressure"],
    suppressions: MFA_SUPPRESSIONS,
  },
  { groups: [SALE, VERIFY, TINY_PAYMENT], evidence: ["identity_reverification"] },
  { groups: [GIFT_CARD, BUY, SEND_CODES], evidence: ["payment_request"] },
  { groups: [GIFT_CARD, BUY, UNREACHABLE], evidence: ["executive_impersonation"] },
  { groups: [RECOVERY_PHRASE, ENTER_SECRET], evidence: ["credential_request"] },
  { groups: [WALLET, FROZEN], evidence: ["account_threat"] },
  { groups: [MAILBOX, FULL, SIGN_IN], evidence: ["credential_request"] },
  { groups: [MAILBOX, MAIL_REJECTED], evidence: ["account_threat"] },
  { groups: [RECORDING_CLAIM, CRYPTO_PAYMENT], evidence: ["payment_request"] },
  // The claim and the demand are often several sentences apart.
  { groups: [RECORDING_CLAIM, EXPOSURE], evidence: ["fake_security"], windowSize: 3 },
  {
    groups: [ESTATE, DECEASED, LARGE_SUM_OR_HEIR, DETAILS_REQUEST],
    evidence: ["identity_reverification"],
    windowSize: 3,
  },
  { groups: [EARN, EASY_TASK, CHAT_CHANNEL], evidence: ["investment_pitch"], windowSize: 3 },
  {
    groups: [RENTAL, DEPOSIT, BANK_TRANSFER, BOOKING_PRESSURE],
    evidence: ["payment_request", "urgency_pressure"],
    suppressions: OFF_PLATFORM_SUPPRESSIONS,
  },
  { groups: [PARCEL, CARD_DATA, ENTER_DATA], evidence: ["credential_request", "payment_request"] },
];

export function collectScamConceptEvidence(content: string): EvidenceId[] {
  const evidence = new Set<EvidenceId>();
  for (const rule of RULES) {
    if (
      hasCooccurringContext(content, rule.groups, {
        suppressions: rule.suppressions ?? [NEVER],
        windowSize: rule.windowSize ?? 2,
      })
    ) {
      for (const id of rule.evidence) evidence.add(id);
    }
  }
  return Array.from(evidence);
}
