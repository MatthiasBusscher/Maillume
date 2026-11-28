import type {
  AnalysisEnvelope,
  EmailAnalysisInput,
  EmailAuthenticationSummary,
  EmailLinkPair,
} from "../types";
import { ensureAnalysisEnvelope } from "./analysis-envelope";
import { collectBankHelpdeskEvidence } from "./bank-helpdesk";
import { hasMixedScriptWord } from "./confusables";
import { collectScamConceptEvidence } from "./scam-concepts";
import {
  collectSpamConceptEvidence,
  CONSENT_CLEARED_EVIDENCE,
  hasExplicitConsent,
  TRANSACTIONAL_NOTICE,
} from "./spam-concepts";
import {
  DESCRIBED_HANDOVER_EVIDENCE,
  isScamAwarenessMessage,
  withoutDescriptiveSentences,
} from "./scam-awareness";
import {
  hasActionableMatch,
  hasCooccurringContext,
} from "./context";
import {
  buildAnalysisResult,
  getRegistrableDomain,
  type EvidenceId,
} from "./evidence";
import { createEvidenceCoverage } from "./evidence-coverage";
import { collectFeedEvidence } from "./feed-evidence";
import {
  collectUrlEvidence,
  getClaimedBrands,
  getDisplayNameBrandMismatches,
  looksLikeBrandDomainImpersonation,
} from "./url-evidence";
import {
  scoreEnglishStatisticalUnwantedText,
  STATISTICAL_TEXT_MODEL_METADATA,
} from "./statistical-text";

const LINK_PATTERN = /\bhttps?:\/\/[^\s<>"')]+/gi;
const HTML_LINK_PATTERN = /<a\b[^>]*\bhref\s*=\s*(?:"(https?:\/\/[^"\s>]+)"|'(https?:\/\/[^'\s>]+)'|(https?:\/\/[^\s"'=<>`]+))[^>]*>([\s\S]*?)<\/a>/gi;
const DISPLAYED_DOMAIN_PATTERN = /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?:\/[^\s<>"']*)?/i;
const CREDENTIAL_REQUEST_PATTERNS = [
  /\b(?:enter|provide|submit|send|share|confirm|verify|update|re-?enter|type|reset|change)\b.{0,32}\b(?:password|credentials?|(?:employee |work )?login(?: details?)?|sign-in details?)\b/i,
  /\b(?:password|credentials?|(?:employee |work )?login(?: details?)?|sign-in details?)\b.{0,24}\b(?:required|needed|enter|provide|submit|confirm|verify|update|reset|change|keep|retain|restore|mark)\b/i,
  /verify (your )?(?:[a-z-]+ )?(account|identity)/i,
  /sign in (below|here|now)/i,
  /\bsign in with (?:your )?(?:work|company) account.{0,72}\b(?:confirm|keep|retain|restore|review|mark).{0,48}\b(?:access|files?|folders?|preferences|records?|account)\b/i,
  /\b(?:sign|log) in with (?:your )?(?:(?:company|work|employee) )?(?:email|login|sign-in).{0,24}(?:and|plus).{0,16}(?:password|passcode|pin)\b/i,
  /\b(?:confirm|verify|use).{0,24}(?:your )?(?:work|employee|company) sign-in\b/i,
  /\b(?:sign|log) in with (?:your )?(?:usual|existing|current|work|company).{0,24}(?:password|credentials?)\b/i,
  /\b(?:enter|confirm|provide|share).{0,24}(?:pin|passcode|verification code|security code)\b/i,
  /\blog in met (?:uw|je) (?:e-mailadres en )?wachtwoord.{0,64}\b(?:behoud|behouden|bevestig|behouden)\b/i,
  /\b(?:log|meld) in met (?:uw|je) (?:(?:zakelijke|werk|bedrijfs) )?(?:e-mailadres|account|inlog).{0,24}(?:en|plus).{0,16}(?:wachtwoord|pincode|code)\b/i,
  /\b(?:bevestig|gebruik|controleer).{0,24}(?:uw|je) (?:werk|bedrijfs|medewerkers?)(?:account|inlog|aanmelding)\b/i,
  /\b(?:log|meld) in met (?:uw|je) (?:gebruikelijke|bestaande|huidige|werk).{0,24}(?:wachtwoord|inloggegevens)\b/i,
  /\b(?:voer|bevestig|deel|verstrek).{0,24}(?:uw|je) (?:pin|pincode|toegangscode|verificatiecode|beveiligingscode)\b/i,
  /\b(?:voer|vul|verstrek|deel|stuur|bevestig|verifieer|controleer|wijzig|reset)\b.{0,32}\b(?:wachtwoord|inloggegevens)\b/i,
  /\b(?:wachtwoord|inloggegevens)\b.{0,24}\b(?:invoeren|invullen|verstrekken|delen|sturen|bevestigen|verifiëren|controleren|wijzigen|resetten|vereist|nodig)\b/i,
  /\b(?:gegevens|identiteit)\b.{0,48}\b(?:controleren.{0,24})?(?:bevestigen|verifiëren)\b/i,
  /identiteit bevestigen/i,
  /bevestig (?:direct )?(uw|je) (?:[a-z-]+)?(?:account|gegevens|identiteit)/i,
  /\bidentificeer (?:uzelf|jezelf)\b/i,
  /\bidentify yourself\b/i,
  /\b(?:stuur|opsturen|op te sturen|afgeven|af te geven|overhandig|ophalen|op te halen|meegeven|gereed|klaar)\b.{0,80}\bpincode\b/i,
  /\bpincode\b.{0,80}\b(?:opsturen|op te sturen|afgeven|af te geven|overhandig(?:en)?|meegeven|gereed|klaar|briefje|envelop)\b/i,
  /\bkoerier\b.{0,48}\b(?:pas|bankpas|betaalpas|kaart)\b.{0,24}\b(?:ophalen|op te halen|innemen|meenemen)\b/i,
  /\b(?:geef|lees|noem|zeg|deel)\b.{0,40}\b(?:sms-?code|verificatiecode|bevestigingscode|pincode|code)\b.{0,40}\b(?:door|voor|aan)\b/i,
  /\b(?:sms-?code|verificatiecode|bevestigingscode|pincode)\b.{0,48}\b(?:doorgeven|door te geven|voorlezen|voor te lezen)\b/i,
  /\b(?:courier|driver)\b.{0,48}\b(?:collect|pick up)\b.{0,40}\bcard\b/i,
  /\b(?:hand|give|place|put)\b.{0,40}\bcard\b.{0,60}\bpin\b/i,
  /\b(?:write|include)\b.{0,24}\b(?:your )?pin\b/i,
  /\b(?:tell|read(?: out)?|give)\b.{0,16}\bthe (?:agent|caller|advisor|specialist)\b.{0,24}\bcode\b/i,
  /\b(?:tell|read(?: out)?|give|share)\b.{0,32}\b(?:code|passcode)\b.{0,48}\b(?:agent|caller|advisor|specialist)\b/i,
];
const CREDENTIAL_NEGATION_PATTERNS = [
  /\b(?:never|do not|don't|must not|should not)\b.{0,48}\b(?:enter|provide|submit|send|share|confirm|verify|update|re-?enter|type)\b.{0,32}\b(?:password|credentials?|login details?|sign-in details?)\b/i,
  /\b(?:enter|provide|submit|send|share|confirm|verify|update|re-?enter|type)\b.{0,32}\b(?:password|credentials?|login details?|sign-in details?)\b.{0,16}\b(?:never|not)\b/i,
  /\bno\b.{0,16}\b(?:password|credentials?|login details?|sign-in details?)\b.{0,16}\b(?:required|needed)\b/i,
  /\b(?:nooit|niet|mag niet)\b.{0,48}\b(?:voer|vul|verstrek|deel|stuur|bevestig|verifieer|controleer)\b.{0,32}\b(?:wachtwoord|inloggegevens)\b/i,
  /\b(?:voer|vul|verstrek|deel|stuur|bevestig|verifieer|controleer)\b.{0,32}\b(?:wachtwoord|inloggegevens)\b.{0,16}\b(?:nooit|niet)\b/i,
  /\bgeen\b.{0,16}\b(?:wachtwoord|inloggegevens)\b.{0,16}\b(?:vereist|nodig)\b/i,
  /\b(?:share|send|provide|deel|stuur|verstrek)\b.{0,12}\b(?:never|nooit|not|niet)\b.{0,20}\b(?:password|credentials?|wachtwoord|inloggegevens)\b/i,
  /\b(?:(?:you|your) requested|requested from your signed-in account)\b.{0,32}\bpassword reset\b/i,
  /\bpassword reset\b.{0,40}\b(?:you requested|no action|password is unchanged)\b/i,
  /\b(?:received|confirm(?:ation)?)\b.{0,24}\bpassword reset request\b.{0,48}\b(?:you made|already use|ignore this confirmation)\b/i,
  /\bpassword reset request\b.{0,48}\b(?:you made|already use|ignore this confirmation)\b/i,
  /\b(?:u hebt|je hebt)\b.{0,32}\bwachtwoordherstel aangevraagd\b/i,
  /\bwachtwoordherstel\b.{0,40}\b(?:aangevraagd|geen actie|ongewijzigd)\b/i,
  /\b(?:vragen|vraagt)\b.{0,16}\bnooit\b/i,
  /\bnooit\b.{0,48}\b(?:op te sturen|af te geven|te delen|door te geven)\b/i,
  /\bmet niemand\b/i,
  /\b(?:will )?never\b.{0,24}\b(?:ask|collect|send)\b/i,
  /\bnever share\b/i,
];
const MFA_REQUEST_PATTERNS = [
  /approve (?:the )?(?:mfa|login|sign-in)(?: login)? (?:request|prompt)/i,
  /accept (this )?(app|oauth) (request|permission)/i,
  /keur (de )?(inlog|mfa).*(goed|verzoek)/i,
  /accepteer.*(app|oauth).*(toegang|verzoek)/i,
  /(?:grant|allow|authorize).{0,24}(?:app|application|oauth).{0,24}(?:access|permission)/i,
  /(?:app|application|oauth).{0,24}(?:access|permission).{0,24}(?:grant|allow|authorize|approve)/i,
  /(?:geef|verleen|sta toe|machtig).{0,24}(?:app|applicatie|oauth).{0,24}(?:toegang|machtiging|rechten)/i,
  /(?:app|applicatie|oauth).{0,24}(?:toegang|machtiging|rechten).{0,24}(?:geven|verlenen|toestaan|machtigen|goedkeuren)/i,
  /(?:geef|verleen).{0,24}(?:de )?(?:app|applicatie).{0,24}(?:toestemming|rechten).{0,64}(?:profiel|bestanden|contacten|mailbox|postvak).{0,24}(?:lezen|bekijken|openen|gebruiken)/i,
  /(?:geef|verleen).{0,24}(?:toestemming|rechten).{0,24}(?:aan )?(?:de )?(?:app|applicatie).{0,64}(?:profiel|bestanden|contacten|mailbox|postvak)/i,
  /(?:grant|allow|authorize).{0,36}permission.{0,36}(?:profile|files?|contacts?|mailbox)/i,
  /(?:grant|allow|authorize).{0,32}(?:reader|viewer|app|application).{0,48}(?:view|read|access).{0,32}(?:profile|files?|contacts?|mailbox)/i,
  /(?:choose|select|tap).{0,16}(?:approve|allow).{0,32}(?:request|prompt|sign-in|login)/i,
  /(?:choose|select|tap).{0,16}(?:approve|allow)\b/i,
  /(?:kies|selecteer|tik).{0,16}(?:goedkeuren|toestaan).{0,32}(?:verzoek|melding|aanmelding)/i,
  /(?:kies|selecteer|tik).{0,24}(?:goedkeuren|toestaan)\b/i,
];
const MFA_NEGATION_PATTERNS = [
  /(?:never|do not|don't|nooit|niet).{0,24}(?:approve|goedkeur|keur).{0,18}(?:mfa|login|inlog)/i,
  /(?:never|do not|don't).{0,32}(?:grant|allow|authorize|approve).{0,36}(?:app|application|oauth|permission)/i,
  /(?:never|do not|don't).{0,32}(?:grant|allow|authorize|approve).{0,36}(?:reader|viewer).{0,36}(?:profile|files?|contacts?|mailbox)/i,
  /(?:nooit|niet).{0,32}(?:geef|verleen|sta toe|machtig|keur goed).{0,36}(?:app|applicatie|oauth|toegang|rechten)/i,
];
const REPEATED_APPROVAL_PATTERNS = [
  /\b(?:several|multiple|repeated).{0,48}(?:verification|mfa|sign-in|login) (?:prompts?|requests?|notifications?).{0,48}(?:approve|allow) (?:each|every|all)\b/i,
  /\b(?:approve|allow) (?:each|every|all).{0,48}(?:verification|mfa|sign-in|login) (?:prompts?|requests?|notifications?)\b/i,
  /\b(?:enkele|meerdere|herhaalde).{0,48}(?:verificatie|mfa|inlog|aanmeld)(?:meldingen|verzoeken|prompts?).{0,48}(?:kies|keur).{0,16}(?:telkens|alle|iedere).{0,16}(?:goedkeuren|goed)\b/i,
  /\b(?:kies|keur).{0,16}(?:telkens|alle|iedere).{0,16}(?:goedkeuren|goed).{0,48}(?:verificatie|mfa|inlog|aanmeld)(?:meldingen|verzoeken|prompts?)\b/i,
];
const REPEATED_APPROVAL_SUPPRESSIONS = [
  /\b(?:never|do not|don't).{0,48}(?:approve|allow).{0,48}(?:repeated|multiple|unexpected)\b/i,
  /\b(?:repeated|multiple|unexpected).{0,48}(?:do not|don't|never).{0,32}(?:approve|allow)\b/i,
  /\b(?:nooit|niet).{0,48}(?:goedkeur|toestaan).{0,48}(?:herhaalde|meerdere|onverwachte)\b/i,
  /\b(?:herhaalde|meerdere|onverwachte).{0,48}(?:niet|nooit).{0,32}(?:goedkeur|toestaan)\b/i,
];
const IDENTITY_REQUEST_PATTERNS = [
  /\b(?:re-?identify|re-?identification|re-?verify|re-?verification)\b.{0,32}\b(?:your )?(?:account|identity|personal (?:details|information))\b/i,
  /\b(?:account|identity|personal (?:details|information))\b.{0,32}\b(?:re-?identify|re-?identification|re-?verify|re-?verification)\b/i,
  /\b(?:confirm|verify|update|review)\b.{0,48}\b(?:identity|personal details|date of birth|tax number|bank account)\b/i,
  /\b(?:opnieuw\s+|her)(?:identificeren|identificatie|verifiëren|verificatie)\b/i,
  /\b(?:account|identiteit|persoonsgegevens)\b.{0,32}\b(?:opnieuw\s+|her)(?:identificeren|identificatie|verifiëren|verificatie)\b/i,
  /\b(?:bevestig(?:t|en)?|controleer(?:t|en)?|actualiseer(?:t|en)?|werk(?:t|en)? bij)\b.{0,48}\b(?:identiteit|identiteitsgegevens|persoonsgegevens|geboortedatum|bsn|bankrekening|klantprofiel)\b/i,
  /\b(?:identiteit|identiteitsgegevens|persoonsgegevens|geboortedatum|bsn|bankrekening|klantprofiel)\b.{0,48}\b(?:bevestig(?:t|en)?|controleer(?:t|en)?|actualiseer(?:t|en)?|bijwerk(?:t|en)?)\b/i,
  /\b(?:bsn|geboortedatum|rekeningnummer|burgerlijke staat)\b.{0,64}\b(?:bevestig(?:t|en)?|controleer(?:t|en)?|actualiseer(?:t|en)?|bijwerk(?:t|en)?|bij\s+te\s+werk(?:en)?)\b/i,
  /\b(?:confirm|verify|update|review|provide|complete)\b.{0,64}\b(?:identity|personal information|insured details|policyholder details|employee records?|tax details|social security number|national insurance number|date of birth|card details|bank details|account number)\b/i,
  /\b(?:identity|personal information|insured details|policyholder details|employee records?|tax details|social security number|national insurance number|date of birth|card details|bank details|account number)\b.{0,64}\b(?:confirm|verify|update|review|provide|complete)\b/i,
  /\b(?:controleer|bevestig|vul|verstrek|werk).{0,64}\b(?:verzekerdengegevens|polisgegevens|medewerkersgegevens|jaaropgavegegevens|identiteitsgegevens|digid-koppeling|adres|rekeningnummer)\b/i,
  /\b(?:verzekerdengegevens|polisgegevens|medewerkersgegevens|jaaropgavegegevens|identiteitsgegevens|digid-koppeling|adres|rekeningnummer)\b.{0,64}\b(?:controleer|bevestig|vul|verstrek|aan|bij)\b/i,
  /\b(?:verzekerdengegevens|polisgegevens|medewerkersgegevens|jaaropgavegegevens|identiteitsgegevens|digid-koppeling|geboortedatum|adres|rekeningnummer)\b.{0,120}\b(?:te controleren|te bevestigen|in te vullen|aan te vullen|bij te werken)\b/i,
  /\b(?:vul|verstrek|controleer|bevestig|werk).{0,32}\b(?:deze|ze|ontbrekende)?\s*(?:gegevens|velden)?\s*(?:aan|bij)\b/i,
  /\b(?:koppel|activeer|heractiveer|verleng|vernieuw|bevestig|controleer)\b.{0,24}\b(?:uw|je)\s+digid\b/i,
  /\b(?:uw|je)\s+digid(?:[- ]app)?\b.{0,40}\b(?:opnieuw\s+)?(?:koppelen|activeren|heractiveren|verlengen|vernieuwen|bevestigen|controleren)\b/i,
  /\b(?:bsn|burgerservicenummer|iban|rekeningnummer|geboortedatum|identiteitsbewijs|paspoortnummer)\b.{0,64}\b(?:opgeven|op te geven|doorgeven|door te geven|invullen|invult|in te vullen|verstrekken|uploaden|insturen)\b/i,
  /\b(?:vul|geef|stuur|upload)\b.{0,24}\b(?:uw|je)\b.{0,16}\b(?:bsn|burgerservicenummer|iban|rekeningnummer|geboortedatum|identiteitsbewijs|paspoortnummer)\b/i,
  /\b(?:enter|submit|fill in|upload)\b.{0,32}\b(?:social security number|national insurance number|passport(?: number)?|date of birth|iban|bank account number)\b/i,
];
const IDENTITY_REQUEST_SUPPRESSIONS = [
  /\b(?:in person|at the office|at your appointment|bring your identity document)\b/i,
  /\b(?:op kantoor|tijdens uw afspraak|neem uw identiteitsbewijs mee|fysieke afspraak)\b/i,
  /\b(?:copy|form|document).{0,48}(?:you requested|requested by you|already available|existing (?:employee )?records?)\b/i,
  /\b(?:you requested|requested by you|already available|existing (?:employee )?records?).{0,48}(?:copy|form|document)\b/i,
  /\b(?:does not|doesn't|will not).{0,24}(?:ask|require).{0,32}(?:update|confirm|provide).{0,32}(?:personal|identity|tax|bank)\b/i,
  /\b(?:door u aangevraagd|u hebt aangevraagd|bestaande personeelsdossier).{0,48}(?:kopie|formulier|document)\b/i,
  /\b(?:vraagt|vereist).{0,24}(?:niet|geen).{0,32}(?:bijwerken|bevestigen|verstrekken).{0,32}(?:persoons|identiteits|belasting|bank)\b/i,
  /\b(?:ongewijzigd|niet gewijzigd|niet aangepast).{0,64}(?:leveranciers|betaal|bank|rekening)(?:gegevens|nummer)?\b/i,
  /\b(?:hoeft|dient).{0,24}(?:geen|niet).{0,24}(?:rekeningnummer|betaalgegevens|bankgegevens).{0,24}(?:aan te passen|te wijzigen|bij te werken)\b/i,
  /\b(?:rekeningnummer|bankrekening|gegevens|adres)\b.{0,24}\b(?:(?:dat|die) bij ons bekend (?:is|zijn)|dat wij van u hebben)\b/i,
  /\b(?:account|bank details|address)\b.{0,24}\b(?:we have on file|on record with us)\b/i,
  /\b(?:hoeft|hoef)\b.{0,24}\b(?:geen|niet)\b.{0,40}\b(?:door te geven|op te geven|in te vullen|te uploaden)\b/i,
  /\b(?:do not|don't|never)\b.{0,24}\b(?:need to )?(?:enter|submit|upload)\b.{0,32}\b(?:social security number|passport|date of birth|iban)\b/i,
];
const PAYMENT_REQUEST_PATTERNS = [
  /wire transfer/i,
  /gift card/i,
  /payment (?:required|overdue|failed)/i,
  /invoice (?:overdue|unpaid)/i,
  /pay.{0,32}(?:redelivery|delivery|shipping) (?:fee|charge|cost)/i,
  /\b(?:buy|purchase|send).{0,36}gift cards?\b/i,
  /\b(?:pay|settle|transfer|send).{0,32}(?:invoice|fee|charge|funds?|money|€|\$)/i,
  /betaal(?:methode|gegevens)/i,
  /betaling.*(?:mislukt|vereist|achterstallig)/i,
  /betaal.{0,40}(?:kosten|toeslag).{0,24}(?:bezorg|lever)/i,
  /betaal.{0,40}(?:bezorg|lever|herbezorg).{0,20}(?:kosten|toeslag|tarief)/i,
  /\b(?:betaal|voldoe|maak over|stuur).{0,36}(?:factuur|kosten|bedrag|€|rekening)\b/i,
  /\b(?:betaal|voldoe|maak over|stuur).{0,36}(?:€|\$)/i,
  /\b(?:gebruik|verwerk).{0,48}(?:kosten|factuur|betaling|overschrijving).{0,48}(?:rekening|rekeningnummer)\b/i,
  /niet betaald/i,
  /achterstallige factuur/i,
  /terugbetaling/i,
  /overschrijving/i,
  /incasso/i,
  /\b(?:administratie|verwerkings|transactie|notaris|vrijgave|registratie|afhandelings)kosten\b.{0,40}\b(?:betalen|voldoen|overmaken|over te maken)\b/i,
  /\b(?:betaal|voldoe|maak).{0,24}\b(?:administratie|verwerkings|transactie|notaris|vrijgave|registratie|afhandelings)kosten\b/i,
  /\b(?:pay|send|cover)\b.{0,32}\b(?:processing|administration|release|handling|clearance|registration) fee\b/i,
  /\b(?:processing|administration|release|handling|clearance|registration) fee\b.{0,40}\b(?:pay|paid|send|transfer)\b/i,
];
const PAYMENT_REQUEST_SUPPRESSIONS = [
  /\b(?:payment|transfer).{0,32}(?:received|completed|complete|receipt|already processed)\b/i,
  /\b(?:you (?:sent|made) a payment|payment sent|receipt for your payment)\b/i,
  /\b(?:je hebt|u heeft|u hebt)\b.{0,48}\bbetaald\b|\bbetaling verstuurd\b/i,
  /\b(?:received|completed|processed).{0,24}(?:payment|transfer)\b/i,
  /\bno (?:payment|fee|further action) is required\b/i,
  /\b(?:betaling|overschrijving).{0,32}(?:ontvangen|afgerond|voltooid|bewijs)\b/i,
  /\b(?:geen betaling|geen extra kosten|u hoeft niets meer te doen)\b/i,
  /\b(?:never|do not|don't).{0,32}(?:buy|pay|settle|transfer|send).{0,32}(?:gift cards?|invoice|fee|funds?|money)\b/i,
  /\b(?:nooit|niet).{0,32}(?:koop|betaal|voldoe|maak over|stuur).{0,32}(?:cadeaukaarten?|factuur|kosten|geld|bedrag)\b/i,
  /\b(?:supplier|payment|bank|remittance) (?:details|account).{0,48}(?:unchanged|not changed|remain the same)\b/i,
  /\b(?:unchanged|not changed|remain the same).{0,48}(?:supplier|payment|bank|remittance) (?:details|account)\b/i,
  /\b(?:leveranciers|betaal|bank|rekening)(?:gegevens|nummer)?\b.{0,48}\b(?:ongewijzigd|niet gewijzigd|niet aangepast|hetzelfde)\b/i,
  /\b(?:ongewijzigd|niet gewijzigd|niet aangepast|hetzelfde)\b.{0,48}\b(?:leveranciers|betaal|bank|rekening)(?:gegevens|nummer)?\b/i,
  /\b(?:hoeft|dient).{0,24}(?:geen|niet).{0,24}(?:rekeningnummer|betaalgegevens|bankgegevens).{0,24}(?:aan te passen|te wijzigen|bij te werken)\b/i,
];
const CHANGED_PAYMENT_PATTERNS = [
  /new (?:bank|payment|remittance) (?:account|details)/i,
  /changed? (?:our )?(?:bank|payment|remittance) details/i,
  /updated? (?:bank|payment|remittance) details/i,
  /\b(?:use|send to).{0,32}(?:new|replacement).{0,20}(?:account|beneficiary)\b/i,
  /\b(?:bank migration|update the beneficiary|remittance account changed)\b/i,
  /nieuw(?:e)? (?:bankrekening|rekeningnummer|betaalgegevens)/i,
  /gewijzigd(?:e)? (?:bankrekening|rekeningnummer|betaalgegevens)/i,
  /\bgebruik.{0,32}(?:voortaan|vanaf nu).{0,24}(?:rekening|rekeningnummer)\b/i,
  /\b(?:bankmigratie|pas de gegevens aan|nieuwe rekening voor)\b/i,
  /\b(?:over|naar)\b.{0,40}\b(?:veilige|tijdelijke|beveiligde)\s+(?:rekening|spaarrekening)\b/i,
  /\b(?:kluisrekening|bewaarrekening)\b/i,
  /\b(?:transfer|move|send)\b.{0,48}\b(?:balance|savings|money|funds)\b.{0,48}\b(?:safe|protected|holding|secure|temporary)\b.{0,16}\baccount\b/i,
];
const CHANGED_PAYMENT_SUPPRESSIONS = [
  /\b(?:nooit|never)\b.{0,64}\b(?:veilige|safe|protected)\b.{0,16}\b(?:rekening|account)\b/i,
  /\b(?:unchanged|already recorded|usual|existing).{0,32}(?:bank|payment|remittance|supplier) (?:account|details)\b/i,
  /\b(?:bank|payment|remittance|supplier) (?:account|details).{0,32}(?:unchanged|already recorded|usual|existing)\b/i,
  /\b(?:ongewijzigd|al geregistreerd|gebruikelijk|bestaand).{0,32}(?:bank|betaal|rekening|leveranciersgegevens)\b/i,
  /\b(?:bank|betaal|rekening|leveranciersgegevens).{0,32}(?:ongewijzigd|al geregistreerd|gebruikelijk|bestaand)\b/i,
];
const ATTACHMENT_LURE_PATTERNS = [
  /open (?:the )?attachment/i,
  /open (?:the )?attached (?:form|document|file)/i,
  /download (?:the )?(?:document|invoice|file)/i,
  /shared document/i,
  /docusign/i,
  /enable (?:editing|content|macros?)/i,
  /open de bijlage/i,
  /document (?:openen|downloaden|gedeeld)/i,
  /gedeeld(?:e)? document.{0,12}(?:openen|bekijken)/i,
  /schakel (?:bewerken|inhoud|macro'?s) in/i,
];
const ATTACHMENT_LURE_SUPPRESSIONS = [
  /\b(?:discussed|approved|requested|agreed).{0,48}(?:report|attachment|document|invoice)\b/i,
  /\b(?:report|attachment|document|invoice).{0,48}(?:discussed|approved|requested|agreed)\b/i,
  /\b(?:besproken|goedgekeurd|aangevraagd|afgesproken).{0,48}(?:rapport|bijlage|document|factuur)\b/i,
  /\b(?:rapport|bijlage|document|factuur).{0,48}(?:besproken|goedgekeurd|aangevraagd|afgesproken)\b/i,
];
const SHARED_DOCUMENT_LURE_PATTERNS = [
  /\b(?:a |the )?(?:document|file|folder|photo album|album) (?:was |has been )?shared with you\b/i,
  /\bshared (?:a |the )?(?:document|file|folder|photo album|album)\b/i,
  /\b(?:open|view|review).{0,36}\bshared (?:document|file|folder|album)\b/i,
  /\b(?:een |het )?(?:document|bestand|map|fotoalbum|album) (?:is |werd )?met (?:u|je) gedeeld\b/i,
  /\bgedeeld(?:e)? (?:document|bestand|map|fotoalbum|album)\b/i,
];
const SHARED_DOCUMENT_LURE_SUPPRESSIONS = [
  /\b(?:requested|expected|discussed|approved).{0,48}(?:shared )?(?:document|file|folder|album)\b/i,
  /\b(?:shared )?(?:document|file|folder|album).{0,48}(?:requested|expected|discussed|approved)\b/i,
  /\b(?:aangevraagd|verwacht|besproken|goedgekeurd).{0,48}(?:gedeeld )?(?:document|bestand|map|album)\b/i,
  /\b(?:gedeeld )?(?:document|bestand|map|album).{0,48}(?:aangevraagd|verwacht|besproken|goedgekeurd)\b/i,
];
const ACCOUNT_THREAT_SUPPRESSIONS = [
  /\b(?:renews?|renewal).{0,64}(?:current agreement|no action|next month|unchanged)\b/i,
  /\b(?:current agreement|no action|unchanged).{0,64}(?:renews?|renewal)\b/i,
  /\b(?:verlengd|verlenging).{0,64}(?:huidige overeenkomst|geen actie|volgende maand|ongewijzigd)\b/i,
];
const CALLBACK_LURE_PATTERNS = [
  /call (?:us|this number|support) (?:now|immediately|to cancel)/i,
  /\bcall\b.{0,64}(?:\+?\d[\d\s().-]{6,}|fraud desk|to dispute|to cancel|stop the payment)\b/i,
  /bel (?:ons|dit nummer|de helpdesk).*(?:direct|annuleren)/i,
  /\bbel\b.{0,64}(?:\d[\d\s().-]{6,}|fraudeafdeling|betaling tegen te houden|annuleren)\b/i,
];
const CALLBACK_LURE_SUPPRESSIONS = [
  /\b(?:official|published|known).{0,32}(?:number|directory|contact channel)\b/i,
  /\b(?:company directory|signed-in account|official website)\b/i,
  /\b(?:officieel|gepubliceerd|bekend).{0,32}(?:nummer|bedrijfsgids|contactkanaal)\b/i,
  /\b(?:ingelogde account|officiële website|bedrijfsgids)\b/i,
];
const SECRECY_PRESSURE_PATTERNS = [
  /\b(?:keep|treat) (?:this|the request|it) (?:strictly )?(?:private|secret|confidential)\b/i,
  /\b(?:do not|don't).{0,32}(?:tell|discuss|share|copy|mention).{0,32}(?:anyone|the team|colleagues?)\b/i,
  /\b(?:privately|confidentially).{0,32}(?:before|without).{0,32}(?:anyone|others?|the team)\b/i,
  /\b(?:houd|behandel) (?:dit|het verzoek) (?:strikt )?(?:privé|geheim|vertrouwelijk)\b/i,
  /\b(?:bespreek|deel|meld|vertel).{0,24}(?:dit|de wijziging|het verzoek).{0,16}(?:niet|met niemand)\b/i,
];
const SECRECY_PRESSURE_SUPPRESSIONS = [
  /\b(?:not confidential|may be shared|can be shared)\b/i,
  /\b(?:do not|don't|never).{0,24}\bkeep.{0,24}(?:private|secret|confidential)\b/i,
  /\b(?:niet vertrouwelijk|mag worden gedeeld|kan worden gedeeld)\b/i,
  /\b(?:niet|nooit).{0,24}\b(?:houd|behandel).{0,24}(?:privé|geheim|vertrouwelijk)\b/i,
];
const QR_LURE_SUPPRESSIONS = [
  /\b(?:do not|don't|never).{0,24}\bscan (?:the )?qr\b/i,
  /\bscan (?:the )?qr.{0,24}\b(?:not required|optional)\b/i,
  /\b(?:scan|lees).{0,24}\bqr.{0,24}\b(?:niet|nooit)\b/i,
  /\bqr-code.{0,24}\b(?:niet scannen|optioneel)\b/i,
];
const SUBSCRIBED_PROMOTION_PATTERNS = [
  /\b(?:you subscribed|thanks for subscribing|opted in|existing subscribers?|manage (?:subscription )?preferences|unsubscribe)\b/i,
  /\b(?:u hebt zich aangemeld|bedankt voor uw aanmelding|ingeschreven|bestaande abonnees?|abonnementsvoorkeuren|uitschrijven)\b/i,
];
const REQUESTED_COMMERCIAL_PATTERNS = [
  /\b(?:you requested|requested by you|as requested|we discussed|approved proposal|existing supplier|current vendor|scheduled renewal|renewal notice)\b/i,
  /\b(?:door u aangevraagd|zoals aangevraagd|op uw verzoek|zoals besproken|goedgekeurd voorstel|bestaande leverancier|huidige leverancier|geplande verlenging)\b/i,
  ...SUBSCRIBED_PROMOTION_PATTERNS,
];
const TRANSACTIONAL_ACCOUNT_PATTERNS = [
  /\bwelcome to\b.{0,48}\bconfirm (?:this |your )?email address\b.{0,48}\bactivate (?:your )?account\b/i,
  /\b(?:one-time|magic) (?:link|code)\b.{0,48}\b(?:you did not request|ignore this email)\b/i,
  /\bif you did not (?:create|request|start)\b.{0,48}\b(?:ignore|no action)\b/i,
];
const COMMERCIAL_OFFER_PATTERNS = [
  /\b(?:consultants?|agency|design team|development (?:team|pod|capacity)|bookkeepers?|brokers?|audit|lead package|business leads?|pricing sheet|premium listing|savings estimate|managed service|service package|cleaning contract)\b/i,
  /\b(?:trading|currency|token|crypto) (?:room|community|signals?|strateg(?:y|ies)|portfolio|trades?)\b/i,
  /\b(?:supplements?|capsules?|weight loss|fat burner|wellness formula)\b/i,
  /\b(?:membership|resort|club|newsletter|partner deals?|business deals?|discount club)\b/i,
  /\b(?:adviseurs?|bureau|ontwerpteam|developmentteam|ontwikkelteam|capaciteit|boekhouders?|makelaars?|audit|leadpakket|zakelijke leads?|prijslijst|premium vermelding|besparingsschatting|dienstpakket|schoonmaakcontract)\b/i,
  /\b(?:trading|valuta|token|crypto)(?:kamer|groep|community|signalen?|strategie|portefeuille|transacties?)\b/i,
  /\b(?:supplementen?|capsules?|gewichtsverlies|vetverbrand|welzijnsformule)\b/i,
  /\b(?:lidmaatschap|resort|club|nieuwsbrief|partnerdeals?|zakelijke deals?|voordeelclub)\b/i,
];
const COMMERCIAL_VALUE_PATTERNS = [
  /\b(?:free|without charge|discount|off|save|saving|cheaper|less|guaranteed|premium|exclusive|fixed monthly|introductory|pricing|quote|proposal|mock-up|portfolio review)\b/i,
  /\b(?:grow|increase|clear|improve|rebuild|reduce|identify).{0,36}(?:sales|leads|backlog|costs?|waste|delays?|visibility|app|traffic)\b/i,
  /\b(?:gratis|zonder kosten|korting|bespaar|goedkoper|minder|gegarandeerd|premium|exclusief|vast maandbedrag|introductie|prijs|tarief|offerte|voorstel|aanbieding(?:en)?|deals?|mock-up|portefeuillecheck)\b/i,
  /\b(?:groei|verhoog|werk weg|verbeter|bouw|verlaag|identificeer).{0,36}(?:verkoop|leads|achterstand|kosten|verspilling|vertraging|zichtbaarheid|app|verkeer)\b/i,
];
const COMMERCIAL_ACTION_PATTERNS = [
  /\b(?:reply|join|activate|upgrade|schedule|book|request|order|buy|subscribe|sign up|receive|claim|add|compare|view).{0,48}(?:today|now|this week|pricing|quote|proposal|offer|package|membership|room|club|review|call|sheet|profiles?)?\b/i,
  /\b(?:antwoord|reageer|word lid|sluit u aan|activeer|upgrade|plan|boek|vraag|bestel|koop|schrijf u in|ontvang|claim|voeg toe|vergelijk|bekijk).{0,48}(?:vandaag|nu|deze week|prijs|tarief|offerte|voorstel|aanbieding|pakket|lidmaatschap|club|gesprek|profielen?)?\b/i,
];
const PROMOTION_PATTERNS = [
  /congratulations/i,
  /\bwinner\b/i,
  /claim (?:your )?(?:prize|reward|gift|bonus)/i,
  /exclusive offer/i,
  /limited[ -]time (?:offer|discount|deal)/i,
  /\b\d{1,2}% (?:off|discount|saving)s?\b/i,
  /loyalty discount/i,
  /renewal discount/i,
  /winnaar/i,
  /claim (?:uw|je) prijs/i,
  /\bgefeliciteerd\b/i,
  /\b(?:u|je) (?:heeft|hebt)\b.{0,40}\bgewonnen\b/i,
  /\b(?:uw|je) (?:postcode|lot|lotnummer|e-mailadres|telefoonnummer) is\b.{0,24}\b(?:getrokken|geselecteerd|uitgeloot)\b/i,
  /\b(?:you have|you've)\b.{0,40}\bwon\b/i,
  /\byour (?:email|ticket|number|postcode) (?:was|has been)\b.{0,24}\b(?:drawn|selected)\b/i,
  /loyaliteitskorting/i,
  /\b\d{1,2}% (?:korting|besparing)\b/i,
  /korting van \d{1,2}%/i,
  /(?:tijdelijke|speciale) aanbieding/i,
  /verlengingskorting/i,
  /offer expires soon/i,
  /only \$?\d+(?:[.,]\d{2})?\s*\/\s*(?:year|month)/i,
];
const REMOTE_ACCESS_PATTERNS = [
  /\b(?:install|download|open)\b.{0,48}\b(?:anydesk|teamviewer|quicksupport|rustdesk|supremo)\b/i,
  /\b(?:installeer|download|open)\b.{0,48}\b(?:anydesk|teamviewer|quicksupport|rustdesk|supremo)\b/i,
  /\b(?:install|download)\b.{0,48}\b(?:remote[- ]access|screen[- ]sharing)\b/i,
  /\b(?:meekijken|meekijkt|mee kan kijken|mee te kijken)\b.{0,32}\b(?:scherm|telefoon|computer)\b/i,
  /\b(?:installeer|download)\b.{0,48}\b(?:app|programma|software)\b.{0,48}\b(?:meekijk|meekijken|overnemen|op afstand)\b/i,
];
const BANK_FRAUD_FRAMING_PATTERNS = [
  /\b(?:pas|bankpas|betaalpas|creditcard|kaart)\b.{0,40}\b(?:gekopieerd|gekloond|geskimd|misbruikt|gecompromitteerd)\b/i,
  /\b(?:fraudeafdeling|fraudedesk|fraudeteam|veiligheidsafdeling|beveiligingsafdeling)\b.{0,48}\b(?:belt|bellen|neemt\b.{0,24}\bcontact)\b/i,
  /\b(?:card)\b.{0,32}\b(?:cloned|copied|skimmed|compromised)\b/i,
  /\b(?:fraud (?:team|department|desk|unit)|security (?:team|department))\b.{0,48}\b(?:will call|call you|contact you)\b/i,
  /\bfraud alert\b/i,
];
const BANK_FRAUD_FRAMING_SUPPRESSIONS = [
  /\b(?:nooit|never)\b/i,
  /\b(?:if you think|if your card|als u denkt|als uw pas|wordt uw pas toch|blokkeer hem (?:dan )?zelf)\b/i,
];
const REMOTE_ACCESS_SUPPRESSIONS = [
  /\b(?:never|do not|don't)\b.{0,48}\b(?:install|download)\b/i,
  /\b(?:nooit|niet)\b.{0,48}\b(?:installeren|downloaden|meekijken)\b/i,
];
const STATISTICAL_STANDALONE_MIN_CHARACTERS = 160;
const RISKY_TLDS = new Set(["zip", "mov", "click", "top", "xyz", "ru"]);
const HOSTED_SENDER_DOMAINS = new Set(["firebaseapp.com", "web.app", "pages.dev", "netlify.app", "vercel.app"]);
const SENSITIVE_URL_CONTEXT_EVIDENCE = new Set<EvidenceId>([
  "credential_request",
  "identity_reverification",
  "payment_request",
  "changed_payment_details",
  "account_threat",
  "fake_security",
  "executive_impersonation",
  "payroll_or_tax_request",
  "mfa_or_oauth_request",
  "qr_lure",
  "callback_lure",
  "delivery_lure",
]);
const STATISTICAL_SUPPORT_EVIDENCE = new Set<EvidenceId>([
  "urgency_pressure",
  "credential_request",
  "identity_reverification",
  "payment_request",
  "attachment_lure",
  "prize_promotion",
  "account_threat",
  "fake_security",
  "link_call_to_action",
  "unsolicited_sales",
  "investment_pitch",
  "high_risk_spam",
  "format_pressure",
  "obfuscation",
  "unexpected_conversation",
  "executive_impersonation",
  "payroll_or_tax_request",
  "mfa_or_oauth_request",
  "qr_lure",
  "callback_lure",
  "delivery_lure",
  "secrecy_pressure",
  "shared_document_lure",
  "repeated_approval_pressure",
]);
const SENSITIVE_ACCOUNT_ACTION_PATTERNS = [
  /\bsign in with (?:your )?(?:work|company) account.{0,72}\b(?:confirm|keep|retain|restore|review|mark).{0,48}\b(?:access|files?|folders?|preferences|records?|account)\b/i,
  /\b(?:password|credentials?)\b.{0,48}\b(?:keep|retain|restore|mark).{0,48}\b(?:access|files?|folders?|preferences|records?|available)\b/i,
  /\blog in met (?:uw|je) (?:e-mailadres en )?wachtwoord.{0,64}\b(?:contactgegevens|toegang|account).{0,48}\b(?:behoud|behouden|bevestig)\b/i,
  /(?:grant|allow|authorize).{0,32}(?:reader|viewer|app|application).{0,48}(?:view|read|access).{0,32}(?:profile|files?|contacts?|mailbox)/i,
  /(?:geef|verleen|sta toe|machtig).{0,32}(?:app|applicatie).{0,48}(?:profiel|contacten|mailbox|bestanden)/i,
  /\b(?:confirm|verify).{0,24}(?:your )?(?:work|employee|company) sign-in.{0,72}(?:open|access|keep|transfer).{0,48}(?:private|saved|dashboard|results?|settings?|workspace|portal)\b/i,
  /\b(?:sign|log) in with (?:your )?(?:usual|existing|current|work|company).{0,24}(?:password|credentials?).{0,72}(?:open|access|keep|transfer|restore).{0,48}(?:private|saved|dashboard|results?|settings?|workspace|portal)\b/i,
  /\b(?:bevestig|controleer).{0,24}(?:uw|je) (?:werk|medewerkers?|bedrijfs)(?:account|inlog|aanmelding).{0,72}(?:open|toegang|behoud|overzetten).{0,48}(?:privé|opgeslagen|dashboard|resultaten|instellingen|werkruimte|portaal)\b/i,
];

type PatternGroup = { id: EvidenceId; patterns: RegExp[] };

const PATTERN_GROUPS: PatternGroup[] = [
  {
    id: "urgency_pressure",
    patterns: [
      /\burgent\b/i, /immediately/i, /act now/i, /final notice/i, /today only/i,
      /(?:expires?|ends?) (?:today|tonight|at midnight)/i, /before midnight/i, /within \d{1,2} hours?/i,
      /laatste waarschuwing/i, /laatste kans/i, /bevestig direct/i,
      /direct (actie|handelen|bevestigen|annuleren)/i, /binnen \d{1,2} (uur|uren)/i,
      /(?:verloopt|eindigt) (?:vandaag|vanavond|om middernacht)/i, /voor middernacht/i,
      /offer expires soon/i, /upgrade now/i,
      /\bvandaag nog\b/i, /\b(?:betaal|bevestig|reageer) direct\b/i,
      /\b(?:om|ter) (?:verhoging|beslag(?:legging)?|(?:een )?deurwaarder|incassokosten|aanmaningskosten)\b.{0,32}\bte voorkomen\b/i,
      /\b(?:anders|zo niet)\b.{0,48}\b(?:beslag|deurwaarder|verhoging|boete|incasso|vervalt)\b/i,
      /\bvervalt\b.{0,40}\b(?:na|binnen) \d{1,2} (?:dagen|werkdagen|uur)\b/i,
      /\b(?:otherwise|or else)\b.{0,48}\b(?:bailiff|seizure|collections?|debt collector|late fee|penalty|forfeit(?:ed)?|expire)\b/i,
    ],
  },
  {
    id: "credential_request",
    patterns: CREDENTIAL_REQUEST_PATTERNS,
  },
  {
    id: "identity_reverification",
    patterns: IDENTITY_REQUEST_PATTERNS,
  },
  {
    id: "payment_request",
    patterns: PAYMENT_REQUEST_PATTERNS,
  },
  {
    id: "changed_payment_details",
    patterns: CHANGED_PAYMENT_PATTERNS,
  },
  {
    id: "attachment_lure",
    patterns: ATTACHMENT_LURE_PATTERNS,
  },
  {
    id: "prize_promotion",
    patterns: [
      ...PROMOTION_PATTERNS,
      /partner deals?.{0,72}(?:claim|bundle)/i,
      /magazijnopruiming.{0,80}(?:kortingscode|zakelijke korting)/i,
      /prijzenclub.{0,80}(?:vakantie|geldprijs|welkomstpakket)/i,
      /(?:reserve|claim).{0,48}(?:business|domain) bundle/i,
      /zomeractie.{0,80}(?:tablet|reischeque|claim)/i,
    ],
  },
  {
    id: "account_threat",
    patterns: [
      /account (?:is )?(blocked|locked|suspended|restricted|closed)/i,
      /account (?:will be|is going to be) (?:blocked|locked|suspended|restricted|closed)/i,
      /account.{0,24}(?:blocked|locked|suspended|restricted|closed|deleted)/i,
      /subscription.*(expires|expired|renew|blocked)/i, /complete (?:your )?renewal/i,
      /update (?:your )?payment method/i, /last (?:system|payment) attempt/i,
      /account (?:is )?(geblokkeerd|vergrendeld|opgeschort|beperkt|gesloten)/i,
      /account (?:wordt|zal worden) (?:geblokkeerd|vergrendeld|opgeschort|beperkt|gesloten)/i,
      /account.{0,24}(?:geblokkeerd|vergrendeld|opgeschort|beperkt|gesloten|verwijderd)/i,
      /\b(?:digid|account|toegang|pas|bankpas|betaalpas)\b.{0,40}\b(?:wordt|zal worden|is)\b.{0,24}\b(?:gedeactiveerd|opgeheven|ingetrokken|stopgezet|(?:tijdelijk )?geblokkeerd)\b/i,
      /account.{0,24}(?:deactivated|disabled|terminated)/i,
      /(?:cannot|can no longer).{0,36}(?:use|access).{0,24}(?:services?|account)/i,
      /(?:niet langer|geen).{0,36}gebruik.{0,24}(?:diensten|account)/i,
      /abonnement.*(verloopt|verlopen|verleng)/i, /voltooi (?:uw|je) verlenging/i,
      /betaalmethode bijwerken/i, /laatste (?:systeem|betaal)poging/i,
      /(?:cloud )?storage.*(?:nearing|near|at) capacity/i, /storage.*\b(?:9[0-9]|100)% used\b/i,
      /opslag.*(?:bijna vol|capaciteit|9[0-9]% gebruikt)/i,
    ],
  },
  {
    id: "fake_security",
    patterns: [
      /antivirus subscription/i, /security (?:plan|subscription|protection).*(?:expired|renew|payment)/i,
      /internet security.*(expired|renew)/i, /virus protection.*expired/i,
      /(?:cloud )?backup renewal.{0,48}(?:processed|payment|charge|\$|€)/i,
      /(?:backup|software) subscription.{0,48}(?:renewal|payment|charge|\$|€)/i,
      /(?:unknown|unrecognized|suspicious).{0,32}(?:payment|transaction).{0,32}(?:blocked|detected)/i,
      /antivirusabonnement/i, /beveiligingsabonnement/i, /voortdurende beveiliging/i,
      /virusbescherming.*verlopen/i, /beveiligingssoftware.*verleng/i,
      /beveiligingspakket.{0,48}(?:jaarbetaling|betaling|afgeschreven|verleng|€)/i,
      /(?:jaarbetaling|betaling|afschrijving|€).{0,48}beveiligingspakket/i,
      /(?:back-up|software)abonnement.{0,48}(?:verlenging|betaling|afschrijving|€)/i,
      /(?:onbekende|niet-herkende|verdachte).{0,32}(?:betaling|transactie).{0,32}(?:geblokkeerd|gedetecteerd)/i,
      /\b(?:verdachte|onbekende)\b.{0,16}\b(?:overboeking|betaling|transactie)\b.{0,48}\b(?:klaargezet|klaar|in behandeling|gepland)\b/i,
      /\bsuspicious\b.{0,16}\b(?:payment|transaction|transfer)\b.{0,48}\b(?:pending|scheduled|queued)\b/i,
    ],
  },
  {
    id: "link_call_to_action",
    patterns: [/click here/i, /open this link/i, /follow the link/i, /use the button/i, /upgrade now/i, /secure company data/i, /visit (?:our|the) website/i, /open.{0,32}message.{0,24}link/i, /klik hier/i, /open deze link/i, /gebruik de knop/i, /volg de link/i, /bezoek (?:onze|de) website/i, /open.{0,32}bericht.{0,24}link/i],
  },
  {
    id: "unsolicited_sales",
    patterns: [
      /rank (higher|on google)/i, /increase (your )?(traffic|sales|leads)/i,
      /reduce your .{0,30}(?:energy|heating) costs/i, /qualified leads/i,
      /guest post/i, /backlink/i, /marketing service/i, /onze seo-diensten/i,
      /meer (leads|websiteverkeer)/i, /(?:verlaag|bespaar).{0,35}(?:stook|energie)kosten/i,
      /(?:targeted attendee|webinar sponsors?|sponsor contacts?|qualified registrations?|qualified introduction).{0,64}(?:campaign|package|bundle|outreach|deliver|introduce)/i,
      /(?:sell|purchase|deliver).{0,48}(?:verified )?(?:list|directory|database).{0,80}(?:candidates|contacts|managers|suppliers)/i,
      /(?:copy team|product pages).{0,64}(?:conversion rate|free sample|pilot)/i,
      /(?:energy bill|supplier savings).{0,64}(?:brokers?|no upfront cost)/i,
      /remote bookkeepers?.{0,64}(?:half the usual rate|reconciliation)/i,
      /product design team.{0,80}(?:day rates|recruitment costs)/i,
      /(?:online ergonomieprogramma|ergonomie).{0,64}(?:reserveer|implementatiepakket)/i,
      /zonnepanelen.{0,64}(?:gratis berekenen|thuisbatterij|extra voordeel)/i,
    ],
  },
  {
    id: "investment_pitch",
    patterns: [
      /investment opportunity/i, /guaranteed returns?/i, /passive[-\s]income/i,
      /work from home/i, /make money/i, /\bforex\b/i, /crypto opportunity/i,
      /beleggingskans/i, /gegarandeerd rendement/i, /passief inkomen/i,
      /(?:maandelijks|quarterly).{0,40}(?:rendement|yield)/i,
      /(?:crypto\w*|tokens?)[\s\S]{0,80}(?:munten|tokens?|mining|cryptostroom|yield)/i,
      /(?:private|exclusive).{0,24}(?:trading|currency|token|crypto).{0,24}(?:room|community|signals?)/i,
      /(?:trading|currency|token|crypto).{0,24}(?:room|community|signals?).{0,48}(?:join|copy|portfolio|strateg)/i,
      /(?:besloten|exclusieve).{0,24}(?:trading|valuta|token|crypto).{0,24}(?:groep|community|signalen?)/i,
      /(?:trading|valuta|token|crypto).{0,24}(?:groep|community|signalen?).{0,48}(?:word lid|kopieer|portefeuille|strategie)/i,
    ],
  },
  {
    id: "high_risk_spam",
    patterns: [
      /\bviagra\b/i, /\bcialis\b/i, /weight loss/i, /\bcbd\b/i,
      /casino/i, /\bbetting\b/i, /online gokken/i, /gok(beloning|bonus)/i,
      /snel (?:afvallen|gewichtsverlies)/i, /(?:gratis )?spins/i, /terugwinbonus/i,
      /hormonen in balans/i, /wedstrijdtips/i,
      /mining.{0,120}(?:cryptostroom|crypto stream|installatiehulp)/i,
      /(?:capsules?|supplementen?).{0,48}(?:verbrand(?:en|t)? vet|gewichtsverlies|zonder dieet)/i,
      /(?:burn(?:s|ing)? fat|lose weight).{0,48}(?:without (?:a )?diet|capsules?|supplements?)/i,
    ],
  },
  {
    id: "generic_greeting",
    patterns: [/dear (customer|user|client|member|partner)/i, /hello friend/i, /beste (klant|gebruiker|abonnee|lid|relatie)/i, /geachte (klant|gebruiker|abonnee|lid|relatie)/i],
  },
  {
    id: "executive_impersonation",
    patterns: [/(i am|this is) (the )?(ceo|cfo|director|owner)/i, /on behalf of (the )?(ceo|cfo|director)/i, /\b(?:i am|i'm).{0,24}(?:board|leadership|executive) meeting\b/i, /ik ben (de )?(directeur|eigenaar)/i, /namens (de )?(directeur|eigenaar)/i, /\bik (?:zit|ben).{0,24}(?:bestuurs|directie)vergadering\b/i],
  },
  {
    id: "payroll_or_tax_request",
    patterns: [/change (my )?(payroll|direct deposit)/i, /employee tax (form|details)/i, /w-?2 form/i, /wijzig (mijn )?(salaris|loon|bankrekening)/i, /loonheffing/i, /personeelsgegevens bijwerken/i],
  },
  {
    id: "mfa_or_oauth_request",
    patterns: MFA_REQUEST_PATTERNS,
  },
  {
    id: "repeated_approval_pressure",
    patterns: REPEATED_APPROVAL_PATTERNS,
  },
  {
    id: "qr_lure",
    patterns: [/scan (the )?qr( code)?/i, /qr-code scannen/i, /scan de qr/i],
  },
  {
    id: "callback_lure",
    patterns: CALLBACK_LURE_PATTERNS,
  },
  {
    id: "secrecy_pressure",
    patterns: SECRECY_PRESSURE_PATTERNS,
  },
  {
    id: "shared_document_lure",
    patterns: SHARED_DOCUMENT_LURE_PATTERNS,
  },
  {
    id: "unexpected_conversation",
    patterns: [/your reply has been received/i, /received your recent reply/i, /ticket that you have .* as (?:a )?cc/i, /uw reactie is ontvangen/i, /uw recente antwoord ontvangen/i],
  },
];

export function analyzeEmailHeuristic(input: EmailAnalysisInput | AnalysisEnvelope) {
  const envelope = ensureAnalysisEnvelope(input);
  const { evidence, links } = collectHeuristicEvidence(envelope);
  return buildAnalysisResult(evidence, links, envelope.locale, {
    evidenceCoverage: createEvidenceCoverage(envelope),
  });
}

export function collectHeuristicEvidence(
  input: EmailAnalysisInput | AnalysisEnvelope,
  options: { awarenessRecheck?: boolean } = {},
) {
  const envelope = ensureAnalysisEnvelope(input);
  const locale = envelope.locale;
  const messageContent = [envelope.subject, envelope.body].filter(Boolean).join("\n");
  const evidence = new Set<EvidenceId>();

  for (const group of PATTERN_GROUPS) {
    if (matchesPatternGroup(group, messageContent)) evidence.add(group.id);
  }
  if (hasUnsolicitedCommercialPitch(messageContent)) {
    evidence.add("unsolicited_sales");
  }
  for (const id of collectSpamConceptEvidence(messageContent)) evidence.add(id);
  if (
    locale === "en"
    && !hasStatisticalTextSuppression(
      messageContent.slice(
        0,
        STATISTICAL_TEXT_MODEL_METADATA.textWindowCharacters,
      ),
    )
  ) {
    const statisticalScore = scoreEnglishStatisticalUnwantedText(
      envelope.subject ?? "",
      envelope.body,
    );
    const hasSupportingEvidence = Array.from(evidence).some((id) =>
      STATISTICAL_SUPPORT_EVIDENCE.has(id)
    );
    if (
      statisticalScore !== null
      && (
        // Short notices give the model too little text to decide alone.
        (
          statisticalScore >= STATISTICAL_TEXT_MODEL_METADATA.standaloneThreshold
          && messageContent.length >= STATISTICAL_STANDALONE_MIN_CHARACTERS
        )
      || (
        hasSupportingEvidence
        && statisticalScore >= STATISTICAL_TEXT_MODEL_METADATA.threshold
      )
      )
    ) {
      evidence.add("statistical_unwanted_text");
    }
  }
  if (
    (evidence.has("credential_request") || evidence.has("mfa_or_oauth_request"))
    && hasActionableMatch(messageContent, SENSITIVE_ACCOUNT_ACTION_PATTERNS, [
      ...CREDENTIAL_NEGATION_PATTERNS,
      ...MFA_NEGATION_PATTERNS,
    ])
  ) {
    evidence.add("sensitive_account_action");
  }
  if (evidence.has("identity_reverification")) evidence.delete("credential_request");
  if (hasDeliveryFeeLure(messageContent)) evidence.add("delivery_lure");
  for (const id of [
    ...collectBankHelpdeskEvidence(messageContent),
    ...collectScamConceptEvidence(messageContent),
  ]) {
    if (!(id === "credential_request" && evidence.has("identity_reverification"))) {
      evidence.add(id);
    }
  }
  if (
    hasActionableMatch(messageContent, REMOTE_ACCESS_PATTERNS, REMOTE_ACCESS_SUPPRESSIONS)
    || hasActionableMatch(messageContent, BANK_FRAUD_FRAMING_PATTERNS, BANK_FRAUD_FRAMING_SUPPRESSIONS)
  ) {
    evidence.add("fake_security");
  }
  if (hasQrIdentityThreatLure(messageContent, evidence)) {
    evidence.add("identity_reverification");
    evidence.add("account_threat");
  }
  if (hasQrCredentialLure(messageContent, evidence)) {
    evidence.add("credential_request");
  }
  if (
    evidence.has("prize_promotion")
    && hasCooccurringContext(
      messageContent,
      [PROMOTION_PATTERNS, SUBSCRIBED_PROMOTION_PATTERNS],
      { windowSize: 2 },
    )
  ) {
    evidence.delete("prize_promotion");
  }

  if (mentionsKnownBrand(messageContent)) evidence.add("brand_mention");
  if (hasExcessiveFormattingPressure(messageContent)) evidence.add("format_pressure");
  if (hasObfuscatedSpamWords(messageContent) || hasMixedScriptWord(messageContent)) {
    evidence.add("obfuscation");
  }
  if (envelope.body.trim().length < 80) evidence.add("little_context");
  if (
    envelope.attachmentRiskTypes.includes("executable")
    || envelope.attachmentRiskTypes.includes("double_extension")
    || envelope.attachmentRiskTypes.includes("disk_image")
  ) evidence.add("dangerous_attachment");
  if (envelope.attachmentRiskTypes.includes("macro_enabled")) {
    evidence.add("macro_enabled_attachment");
  }

  const links = mergeHttpLinks(envelope.links, extractHttpLinks(messageContent));
  const linkPairs = [...extractHtmlLinkPairs(envelope.body), ...envelope.linkPairs];
  const sensitiveRequest = Array.from(evidence).some((id) =>
    SENSITIVE_URL_CONTEXT_EVIDENCE.has(id)
  );
  for (const id of collectUrlEvidence({
    links,
    linkPairs,
    messageContent,
    senderEmail: envelope.senderEmail,
    sensitiveRequest,
  })) {
    evidence.add(id);
  }
  for (const id of collectFeedEvidence(links)) {
    evidence.add(id);
  }

  if (envelope.senderEmail) addSenderEvidence(envelope.senderEmail, links, evidence);
  if (getDisplayNameBrandMismatches(envelope.senderName, envelope.senderEmail).length > 0) {
    evidence.add("display_name_brand_mismatch");
  }
  if (envelope.emailAuthentication) {
    addAuthenticationEvidence(envelope.emailAuthentication, evidence);
  }
  if (
    hasExplicitConsent(messageContent)
    && !evidence.has("investment_pitch")
    && !evidence.has("high_risk_spam")
  ) {
    for (const id of CONSENT_CLEARED_EVIDENCE) evidence.delete(id);
  }
  if (!options.awarenessRecheck && isScamAwarenessMessage(messageContent)) {
    const addressed = collectHeuristicEvidence(
      {
        ...envelope,
        subject: withoutDescriptiveSentences(envelope.subject ?? ""),
        body: withoutDescriptiveSentences(envelope.body),
      },
      { awarenessRecheck: true },
    );
    for (const id of DESCRIBED_HANDOVER_EVIDENCE) {
      if (!addressed.evidence.includes(id)) evidence.delete(id);
    }
  }

  return { evidence: Array.from(evidence), links, locale };
}

export function extractHttpLinks(content: string): string[] {
  return Array.from(
    new Set(
      Array.from(content.matchAll(LINK_PATTERN), (match) => cleanLink(match[0])).filter(isValidHttpUrl),
    ),
  );
}

function mergeHttpLinks(...groups: string[][]): string[] {
  return Array.from(
    new Set(groups.flat().map(cleanLink).filter(isValidHttpUrl)),
  ).sort();
}

export function extractHtmlLinkPairs(content: string): EmailLinkPair[] {
  return Array.from(content.matchAll(HTML_LINK_PATTERN)).flatMap((match) => {
    const destinationUrl = match[1] ?? match[2] ?? match[3];
    const displayedText = stripHtml(match[4]);
    const fullUrl = displayedText.match(LINK_PATTERN)?.[0];
    const bareDomain = displayedText.match(DISPLAYED_DOMAIN_PATTERN)?.[0];
    const displayedUrl = fullUrl ?? (bareDomain ? `https://${bareDomain}` : undefined);
    if (!displayedUrl || !destinationUrl) return [];
    return [{ displayedUrl: cleanLink(displayedUrl), destinationUrl: cleanLink(destinationUrl) }];
  });
}

function hasActionableCredentialRequest(content: string): boolean {
  return hasActionableMatch(
    content,
    CREDENTIAL_REQUEST_PATTERNS,
    CREDENTIAL_NEGATION_PATTERNS,
  );
}

function hasActionableMfaRequest(content: string): boolean {
  return hasActionableMatch(content, MFA_REQUEST_PATTERNS, MFA_NEGATION_PATTERNS);
}

function hasQrIdentityThreatLure(
  content: string,
  evidence: Set<EvidenceId>,
): boolean {
  if (!evidence.has("qr_lure")) return false;
  return hasCooccurringContext(
    content,
    [
      [
        /(?:connect|confirm|verify|enrol|link).{0,32}(?:identity|payroll|benefits?|account|profile)/i,
        /(?:koppel|bevestig|verifieer|meld aan).{0,32}(?:identiteit|salaris|personeel|account|profiel)/i,
      ],
      [
        /(?:keep|remain).{0,32}(?:benefits?|account|access).{0,16}active/i,
        /(?:avoid|prevent).{0,32}(?:losing|expiry|deactivation)/i,
        /(?:behoud|houd).{0,32}(?:voordelen|account|toegang).{0,16}actief/i,
        /(?:voorkom|vermijd).{0,32}(?:verlies|verval|deactivatie)/i,
      ],
    ],
    {
      suppressions: [
        /\b(?:no identity verification|no action is required|benefits remain active)\b/i,
        /\b(?:geen identiteitscontrole|geen actie nodig|voordelen blijven actief)\b/i,
      ],
      windowSize: 2,
    },
  );
}

function hasQrCredentialLure(
  content: string,
  evidence: Set<EvidenceId>,
): boolean {
  if (!evidence.has("qr_lure")) return false;
  return hasCooccurringContext(
    content,
    [
      [/(?:sign|log) in|(?:enter|confirm|provide).{0,24}(?:pin|passcode|password|code)/i,
        /(?:log|meld) in|(?:voer|bevestig|verstrek).{0,24}(?:pin|pincode|wachtwoord|code)/i],
      [/(?:account|card|identity|access|activation)/i,
        /(?:account|pas|identiteit|toegang|activatie)/i],
    ],
    {
      suppressions: QR_LURE_SUPPRESSIONS,
      windowSize: 2,
    },
  );
}

function hasDeliveryFeeLure(content: string): boolean {
  return hasCooccurringContext(
    content,
    [
      [
        /(?:parcel|package|shipment|delivery|address)[\s\S]{0,72}(?:could not be delivered|failed|held|on hold|address error|did not match|storage|returned|return to sender)/i,
        /(?:could not be delivered|delivery failed|address error)[\s\S]{0,72}(?:parcel|package|shipment|delivery)/i,
        /(?:pakket|zending|bezorging|levering|adres|postcode)[\s\S]{0,72}(?:niet bezorgd|kon niet worden bezorgd|mislukt|vastgehouden|in de wacht|adresfout|kwam niet overeen|opslag|teruggestuurd|retour)/i,
      ],
      [/(?:pay|payment|fee|charge|cost|€|\$)|(?:betaal|betaling|voldoe|kosten|toeslag|tarief)/i],
    ],
    {
      suppressions: [
        /\b(?:delivered|shipped|bestelling is verzonden|bezorgd).{0,64}(?:no payment|no extra fee|geen betaling|geen extra kosten)\b/i,
        /\b(?:no payment|no extra fee|geen betaling|geen extra kosten).{0,64}(?:delivered|shipped|verzonden|bezorgd)\b/i,
      ],
      windowSize: 2,
    },
  );
}

function hasUnsolicitedCommercialPitch(content: string): boolean {
  return hasCooccurringContext(
    content,
    [
      COMMERCIAL_OFFER_PATTERNS,
      COMMERCIAL_VALUE_PATTERNS,
      COMMERCIAL_ACTION_PATTERNS,
    ],
    {
      suppressions: REQUESTED_COMMERCIAL_PATTERNS,
      windowSize: 3,
    },
  );
}

function hasStatisticalTextSuppression(content: string): boolean {
  return [
    ...CREDENTIAL_NEGATION_PATTERNS,
    ...IDENTITY_REQUEST_SUPPRESSIONS,
    ...PAYMENT_REQUEST_SUPPRESSIONS,
    ...CHANGED_PAYMENT_SUPPRESSIONS,
    ...ATTACHMENT_LURE_SUPPRESSIONS,
    ...SHARED_DOCUMENT_LURE_SUPPRESSIONS,
    ...ACCOUNT_THREAT_SUPPRESSIONS,
    ...REQUESTED_COMMERCIAL_PATTERNS,
    ...TRANSACTIONAL_ACCOUNT_PATTERNS,
    ...TRANSACTIONAL_NOTICE,
  ].some((pattern) => pattern.test(content));
}

function matchesPatternGroup(group: PatternGroup, content: string): boolean {
  if (group.id === "credential_request") {
    return hasActionableCredentialRequest(content);
  }
  if (group.id === "mfa_or_oauth_request") {
    return hasActionableMfaRequest(content);
  }
  if (group.id === "repeated_approval_pressure") {
    return hasCooccurringContext(
      content,
      [group.patterns],
      {
        suppressions: REPEATED_APPROVAL_SUPPRESSIONS,
        windowSize: 2,
      },
    );
  }
  if (group.id === "qr_lure") {
    return hasActionableMatch(content, group.patterns, QR_LURE_SUPPRESSIONS);
  }
  if (group.id === "identity_reverification") {
    return hasActionableMatch(
      content,
      group.patterns,
      IDENTITY_REQUEST_SUPPRESSIONS,
    );
  }
  if (group.id === "payment_request") {
    return hasActionableMatch(
      content,
      group.patterns,
      PAYMENT_REQUEST_SUPPRESSIONS,
    );
  }
  if (group.id === "changed_payment_details") {
    return hasActionableMatch(
      content,
      group.patterns,
      CHANGED_PAYMENT_SUPPRESSIONS,
    );
  }
  if (group.id === "attachment_lure") {
    return hasActionableMatch(
      content,
      group.patterns,
      ATTACHMENT_LURE_SUPPRESSIONS,
    );
  }
  if (group.id === "shared_document_lure") {
    return hasActionableMatch(
      content,
      group.patterns,
      SHARED_DOCUMENT_LURE_SUPPRESSIONS,
    );
  }
  if (group.id === "account_threat") {
    return hasActionableMatch(
      content,
      group.patterns,
      ACCOUNT_THREAT_SUPPRESSIONS,
    );
  }
  if (group.id === "callback_lure") {
    return hasActionableMatch(
      content,
      group.patterns,
      CALLBACK_LURE_SUPPRESSIONS,
    );
  }
  if (group.id === "secrecy_pressure") {
    return hasActionableMatch(
      content,
      group.patterns,
      SECRECY_PRESSURE_SUPPRESSIONS,
    );
  }
  if (
    group.id === "unsolicited_sales"
    || group.id === "investment_pitch"
    || group.id === "high_risk_spam"
  ) {
    return hasActionableMatch(
      content,
      group.patterns,
      REQUESTED_COMMERCIAL_PATTERNS,
    );
  }
  return group.patterns.some((pattern) => pattern.test(content));
}

function addSenderEvidence(sender: string, links: string[], evidence: Set<EvidenceId>) {
  const senderDomain = getSenderDomain(sender);
  if (!senderDomain) {
    evidence.add("invalid_sender");
    return;
  }

  const tld = senderDomain.split(".").at(-1)?.toLowerCase();
  if (tld && RISKY_TLDS.has(tld)) evidence.add("risky_sender_domain");
  if (hasSuspiciousDomainShape(senderDomain)) evidence.add("suspicious_sender_shape");
  if (looksLikeBrandImpersonation(senderDomain)) evidence.add("brand_lookalike_sender");

  const hostedBaseDomain = Array.from(HOSTED_SENDER_DOMAINS).find(
    (baseDomain) => senderDomain.endsWith(`.${baseDomain}`),
  );
  if (hostedBaseDomain) {
    evidence.add("hosted_sender_domain");
    if (links.some((link) => {
      const destination = getRegistrableDomain(link);
      return Boolean(destination && destination !== hostedBaseDomain && !destination.endsWith(`.${hostedBaseDomain}`));
    })) {
      evidence.add("sender_destination_mismatch");
    }
  }
}

/**
 * Authentication verdicts only ever add evidence. A passing result is never scored as
 * reassurance: an attacker sending from a lookalike domain they control passes SPF,
 * DKIM, and DMARC on that domain.
 */
function addAuthenticationEvidence(
  authentication: EmailAuthenticationSummary,
  evidence: Set<EvidenceId>,
) {
  const {
    spf,
    dkim,
    dmarc,
    replyToMismatch,
    returnPathMismatch,
    messageIdMismatch,
    dmarcAlignment,
  } = authentication;
  // DMARC passing means the provider tied the message to the sender domain, which is the
  // ordinary explanation for a failed SPF check on forwarded or mailing-list mail. It
  // suppresses the weaker signals below rather than lowering the score.
  const alignedByDmarc = dmarc === "pass";

  if (dmarc === "fail" || (spf === "fail" && !alignedByDmarc)) {
    evidence.add("sender_authentication_failed");
  } else if (!alignedByDmarc && (dkim === "fail" || spf === "softfail")) {
    evidence.add("sender_authentication_weak");
  }

  // Reply routing is deliberately not gated on DMARC. Business-email-compromise messages
  // are usually sent from a domain that passes its own authentication.
  if (replyToMismatch) evidence.add("reply_to_mismatch");
  if (returnPathMismatch && !alignedByDmarc) evidence.add("return_path_mismatch");

  // Passing SPF or DKIM for an unrelated domain is how display spoofing passes checks.
  if (dmarcAlignment === "misaligned" && !alignedByDmarc) {
    evidence.add("authentication_not_aligned");
  }
  // Mailing services often use their own Message-ID domain, so this is only a small
  // caution and never counts when alignment or DMARC confirms the sender.
  if (messageIdMismatch && dmarcAlignment !== "aligned" && !alignedByDmarc) {
    evidence.add("message_id_mismatch");
  }
}

function getSenderDomain(sender: string): string | null {
  const angleAddress = sender.match(/<([^>]+)>/)?.[1] ?? sender;
  const match = angleAddress.trim().toLowerCase().match(/^[^\s@]+@([^\s@]+)$/);
  return match?.[1]?.replace(/\.$/, "") ?? null;
}

function hasSuspiciousDomainShape(domain: string): boolean {
  const digits = domain.match(/\d/g)?.length ?? 0;
  const hyphens = domain.match(/-/g)?.length ?? 0;
  const registrableLabel = (getRegistrableDomain(domain) ?? domain).split(".")[0] ?? "";
  const hasConsonantRun = /[bcdfghjklmnpqrstvwxyz]{5,}/i.test(registrableLabel);
  return digits >= 4 || hyphens >= 3 || hasConsonantRun;
}

function looksLikeBrandImpersonation(senderDomain: string): boolean {
  return looksLikeBrandDomainImpersonation(senderDomain);
}

function mentionsKnownBrand(content: string): boolean {
  return getClaimedBrands(content).length > 0;
}

function hasExcessiveFormattingPressure(content: string): boolean {
  const uppercaseWords = content.match(/\b[A-Z]{4,}\b/g)?.length ?? 0;
  return uppercaseWords >= 3 || /[!?]{3,}/.test(content);
}

function hasObfuscatedSpamWords(content: string): boolean {
  return /(?:v1agra|fr3e|cl1ck|w1nner|b1tco1n|l0gin|log1n)/i.test(content);
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function cleanLink(link: string): string {
  return link.trim().replace(/[.,!?;:]+$/, "");
}

function stripHtml(value: string): string {
  return value.replace(/<[^>]*>/g, " ").replace(/&amp;/gi, "&").trim();
}
