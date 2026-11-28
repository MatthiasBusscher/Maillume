import { segmentMessage } from "./context";
import type { EvidenceId } from "./evidence";

// Genuine fraud warnings describe the scam they warn about ("criminals pretend
// to be our fraud team and send a courier for your card"). In a message that
// both describes impersonation and says the organisation never asks for this,
// sentences that describe what criminals do, or that say "we never ...", are
// set aside and the rest is checked again. A handover signal only stays if
// the sentences addressed to the reader still produce it, so a scam that
// prepends warning boilerplate to a real request is still caught.

const IMPERSONATION = [
  /\b(?:criminelen|oplichters|fraudeurs|nepmedewerkers)\b.{0,48}\b(?:doen zich\b.{0,24}\bvoor|zich voordoen|geven zich\b.{0,24}\buit)\b/i,
  /\bdoen zich (?:steeds vaker |soms |vaak )?voor als\b/i,
  /\b(?:fraudsters|criminals|scammers|crooks)\b.{0,48}\b(?:pretend\w*|pos(?:e|ing) as|impersonat\w*|claim(?:ing)? to be)\b/i,
  /\b(?:pretending to be|posing as|impersonating)\b/i,
];
const NEVER_ASKS = [
  /\b(?:wij|we)\b.{0,24}\b(?:doen dit nooit|vragen (?:u |je )?(?:dit )?nooit|zullen (?:u |je )?nooit)\b/i,
  /\b(?:we|our bank|our staff)\b.{0,16}\b(?:will never|never ask|would never)\b/i,
];
const DESCRIPTIVE_OR_NEVER = [
  /\b(?:ze|zij|hun|criminelen|oplichters|fraudeurs|nepmedewerkers)\b/i,
  /\b(?:they|them|their|fraudsters|criminals|scammers|crooks)\b/i,
  /\b(?:nooit|never|niemand|nobody|no one)\b/i,
];

export const DESCRIBED_HANDOVER_EVIDENCE: readonly EvidenceId[] = [
  "credential_request",
  "identity_reverification",
  "payment_request",
  "changed_payment_details",
  "fake_security",
  "callback_lure",
  "mfa_or_oauth_request",
  "repeated_approval_pressure",
  "sensitive_account_action",
];

export function isScamAwarenessMessage(content: string): boolean {
  return IMPERSONATION.some((pattern) => pattern.test(content))
    && NEVER_ASKS.some((pattern) => pattern.test(content));
}

/** Keeps only the sentences that are addressed to the reader. */
export function withoutDescriptiveSentences(text: string): string {
  return segmentMessage(text)
    .map((segment) => segment.text)
    .filter((sentence) => !DESCRIPTIVE_OR_NEVER.some((pattern) => pattern.test(sentence)))
    .join(" ");
}
