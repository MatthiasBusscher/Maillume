import { hasCooccurringContext } from "./context";
import type { EvidenceId } from "./evidence";

// Bank-helpdesk fraud is detected from combinations of concepts within one or
// two sentences instead of fixed phrases, so rewordings still match: a secret
// (card, PIN, code, savings, screen) plus a handover, a caller, or framing.

const CARD = [
  /\b(?:pas|bankpas|betaalpas|pinpas|creditcard|kaart|card|debit card|credit card|visa|mastercard)\b/i,
];
const PIN = [/\b(?:pin|pincode|pin-code)\b/i];
const CODE = [
  /\b(?:sms|verificatie|bevestigings|beveiligings|toegangs|inlog|activatie)-?code\b/i,
  /\b(?:code|passcode|otp|one-time (?:code|password|passcode))\b/i,
  /\b(?:zes|vier|vijf|acht)cijferige\b/i,
  /\b(?:\d|four|five|six|eight)[- ]digit\b/i,
  /\b(?:session|sessie)[- ]?id\b/i,
];
const PHYSICAL_HANDOVER = [
  /\b(?:ophalen|op te halen|haalt\b.{0,24}\bop|innemen|in te nemen|afgeven|af te geven|overhandig(?:en)?|klaarleggen|klaar te leggen|leg\b.{0,32}\bklaar|gereed|insturen|opsturen|op te sturen|stuur\b.{0,32}\bop|koerier|komt\b.{0,24}\blangs)\b/i,
  /\b(?:courier|collect|pick(?:s|ing)? up|retrieve|hand(?: it)? over|hand the|seal|keep\b.{0,32}\bready|put\b.{0,32}\bready|send\b.{0,24}\b(?:back|to us)|will visit|come by)\b/i,
];
const COLLECTOR = [
  /\b(?:medewerker|collega|koerier|iemand van|vertegenwoordiger)\b/i,
  /\b(?:staff|member of (?:our )?staff|team member|courier|employee|representative|someone from)\b/i,
];
const COLLECT = [
  /\b(?:ophalen|op te halen|haalt\b.{0,40}\bop|innemen|in te nemen|ingenomen)\b/i,
  /\b(?:pick(?:s|ing)? up|collect(?:s|ing)?|retrieve)\b/i,
];
const RETURN_CARD = [
  /\b(?:retourneren|terugsturen|terug te sturen|opsturen|op te sturen|stuur\b.{0,48}\b(?:terug|op))\b/i,
  /\b(?:return|send\b.{0,24}\bback|post\b.{0,24}\bback)\b.{0,32}\b(?:card|to us|by post)\b/i,
];
const VERBAL_HANDOVER = [
  /\b(?:noem|zeg|vertel|lees\b.{0,40}\bvoor|voorlezen|voor te lezen|doorgeven|door te geven|geef\b.{0,40}\bdoor|deel|delen|bevestig|herhaal)\b/i,
  /\b(?:tell|read(?: out| back)?|give|share|confirm|repeat|provide)\b/i,
];
const CALLER = [
  /\b(?:medewerker|adviseur|collega|specialist|technicus|helpdesk|fraudedesk|fraudeafdeling)\b/i,
  /\b(?:belt u|wordt\b.{0,24}\bgebeld|gaat u bellen|telefonisch|aan de lijn)\b/i,
  /\b(?:agent|staff|advis[eo]r|technician|specialist|team member|member of our team|caller)\b/i,
  /\b(?:will (?:call|phone|ring)|phone you|call you|on the phone)\b/i,
];
const INCOMING_CONTACT = [
  /\b(?:belt u|wordt\b.{0,24}\bgebeld|gaat u bellen|neemt\b.{0,32}\bcontact\b.{0,24}\bop|komt\b.{0,24}\blangs)\b/i,
  /\b(?:will (?:call|phone|ring|contact|visit)|phone you|call you|contact you|come by)\b/i,
];
const FRAUD_FRAMING = [
  /\b(?:misbruik\w*|fraude\w*|frauduleus|verdacht\w*|onregelmatigheden|afwijkend(?:e)?|ongebruikelijk(?:e)?|gehackt|hackers?|gekopieerd|gekloond|geskimd|onbevoegd(?:en)?|criminelen|oplichters|virus|malware)\b/i,
  /\b(?:fraud|suspicious|unusual|irregular|misused|compromised|hacked|hackers?|cloned|skimmed|unauthori[sz]ed|criminals|scammers|malware|virus|breach)\b/i,
];
const MONEY = [
  /\b(?:saldo|spaargeld|tegoed|geld|bedrag|balance|savings|funds|money)\b/i,
];
const MONEY_MOVE = [
  /\b(?:maak|boek|zet|stort|schrijf)\b.{0,40}\bover\b/i,
  /\b(?:overboeken|overmaken|over te maken|over te boeken)\b/i,
  /\b(?:transfer|move|wire|send)\b/i,
];
const OTHER_ACCOUNT = [
  /\b(?:onderstaande|andere|nieuwe|tijdelijke|veilige|beveiligde|aparte)\s+(?:spaar)?rekening\b/i,
  /\brekening\b.{0,24}\b(?:op naam van|hieronder)\b/i,
  /\b(?:safe|protected|holding|secure|temporary|new|another|separate)\s+account\b/i,
  /\baccount\b.{0,16}\b(?:below|provided)\b/i,
];
const PROTECTION_OR_RETURN = [
  /\b(?:bescherming|beschermen|veilig(?:e)?|veiligstellen|apart|onderzoek|terug|retour)\b/i,
  /\b(?:protect(?:ion)?|safe(?:ty)?|secure|investigation|returned|back to you|give it back)\b/i,
];
const REMOTE_TOOL = [
  /\b(?:support ?tool|ondersteuningsapp|hulpprogramma|op afstand|meekijk(?:en)?|schermdeling|anydesk|teamviewer|quicksupport|rustdesk)\b/i,
  /\b(?:remote(?:ly|[- ]access)?|screen[- ]?shar(?:e|ing)|take over (?:your|the) (?:screen|computer|device)|overnemen)\b/i,
];
const DEVICE = [
  /\b(?:scherm|telefoon|computer|apparaat|toestel)\b/i,
  /\b(?:screen|device|computer|phone|laptop)\b/i,
];
const INSTALL_OR_GIVE = [
  /\b(?:installeer|download|open|geef|deel)\b/i,
  /\b(?:install|download|open|give|share)\b/i,
];

const SUPPRESSIONS = [
  /\b(?:nooit|niemand|never|nobody|no one|not even|ook niet)\b/i,
  /\b(?:(?:do not|don't|niet)\s+(?:share|deel|delen|give|geef))\b/i,
  /\b(?:u belde|you called|thanks for calling|as discussed|(?:u heeft|heeft u)\b.{0,32}\bgebeld)\b/i,
];

const WINDOW = { suppressions: SUPPRESSIONS, windowSize: 2 };

export function collectBankHelpdeskEvidence(content: string): EvidenceId[] {
  const evidence = new Set<EvidenceId>();
  const has = (...groups: RegExp[][]) =>
    hasCooccurringContext(content, groups, WINDOW);

  if (
    has(CARD, PIN, PHYSICAL_HANDOVER)
    || has(CARD, PHYSICAL_HANDOVER, FRAUD_FRAMING)
    || has(CODE, VERBAL_HANDOVER, CALLER)
  ) {
    evidence.add("credential_request");
  }
  if (has(MONEY, MONEY_MOVE, OTHER_ACCOUNT, PROTECTION_OR_RETURN)) {
    evidence.add("changed_payment_details");
  }
  if (has(REMOTE_TOOL, INSTALL_OR_GIVE) || has(FRAUD_FRAMING, INCOMING_CONTACT)) {
    evidence.add("fake_security");
  }
  // Banks never collect cards at home or ask for them back by post, so these
  // count as both a credential handover and a false security claim.
  if (has(CARD, COLLECTOR, COLLECT) || has(CARD, RETURN_CARD)) {
    evidence.add("credential_request");
    evidence.add("fake_security");
  }
  // Remote access to the device is a handover of account access. Counting it
  // under credential_request (intent) means it still scores when failed
  // sender authentication has already filled the identity-family cap.
  if (has(REMOTE_TOOL, INSTALL_OR_GIVE, DEVICE)) {
    evidence.add("credential_request");
  }

  return Array.from(evidence);
}
