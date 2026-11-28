import { PUBLIC_CONTRACT } from "../contracts/public-contract";
import {
  ANALYSIS_ENVELOPE_VERSION,
  isEmailAuthenticationVerdict,
  type AnalysisEnvelope,
  type AnalysisLocale,
  type AttachmentRiskType,
  type EmailAnalysisInput,
  type EmailAuthenticationSummary,
  type EmailLinkPair,
  type ScanSource,
} from "../types";

const HTTP_LINK_PATTERN = /\bhttps?:\/\/[^\s<>"')]+/gi;

export function createAnalysisEnvelope(
  input: EmailAnalysisInput,
  source: ScanSource = "paste",
): AnalysisEnvelope {
  const subject = normalizeOptionalText(input.subject);
  const senderEmail = normalizeOptionalText(input.senderEmail);
  const senderName = normalizeSenderName(input.senderName, senderEmail);
  const body = normalizeBody(input.body);
  const links = normalizeLinks([
    ...(input.links ?? []),
    ...extractVisibleLinks(body),
    ...(input.linkPairs ?? []).map((pair) => pair.destinationUrl),
  ]);
  const linkPairs = normalizeLinkPairs(input.linkPairs ?? []);
  const attachmentRiskTypes = normalizeAttachmentRiskTypes(input.attachmentRiskTypes ?? []);
  const emailAuthentication = normalizeEmailAuthentication(input.emailAuthentication);

  return {
    version: ANALYSIS_ENVELOPE_VERSION,
    source,
    locale: normalizeLocale(input.locale),
    ...(subject ? { subject } : {}),
    ...(senderEmail ? { senderEmail } : {}),
    ...(senderName ? { senderName } : {}),
    body,
    links,
    linkPairs,
    attachmentRiskTypes,
    ...(emailAuthentication ? { emailAuthentication } : {}),
    availability: {
      subject: Boolean(subject),
      sender: Boolean(senderEmail),
      linkDestinations: source !== "screenshot" || links.length > 0,
      authenticationHeaders: Boolean(emailAuthentication),
      attachmentEvidence: source === "eml" || attachmentRiskTypes.length > 0,
      textExtraction: source === "screenshot" ? "ocr" : source === "eml" ? "parsed" : "direct",
      contentComplete: input.evidenceTruncated !== true && source !== "screenshot",
    },
  };
}

export function ensureAnalysisEnvelope(
  input: EmailAnalysisInput | AnalysisEnvelope,
): AnalysisEnvelope {
  if (isAnalysisEnvelope(input)) {
    return input;
  }

  const source = "source" in input && isScanSource(input.source) ? input.source : "paste";
  return createAnalysisEnvelope(input, source);
}

export function isAnalysisEnvelope(value: unknown): value is AnalysisEnvelope {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<AnalysisEnvelope>;
  return candidate.version === ANALYSIS_ENVELOPE_VERSION
    && isScanSource(candidate.source)
    && (candidate.locale === "en" || candidate.locale === "nl")
    && typeof candidate.body === "string"
    && Array.isArray(candidate.links)
    && Array.isArray(candidate.linkPairs)
    && Array.isArray(candidate.attachmentRiskTypes)
    && Boolean(candidate.availability);
}

function normalizeEmailAuthentication(
  summary: EmailAuthenticationSummary | undefined,
): EmailAuthenticationSummary | undefined {
  if (!summary) return undefined;

  const normalized: EmailAuthenticationSummary = {};
  for (const method of ["spf", "dkim", "dmarc"] as const) {
    const verdict = summary[method];
    if (isEmailAuthenticationVerdict(verdict)) normalized[method] = verdict;
  }
  for (const flag of ["replyToMismatch", "returnPathMismatch", "messageIdMismatch"] as const) {
    if (typeof summary[flag] === "boolean") normalized[flag] = summary[flag];
  }
  if (summary.dmarcAlignment === "aligned" || summary.dmarcAlignment === "misaligned") {
    normalized.dmarcAlignment = summary.dmarcAlignment;
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function normalizeAttachmentRiskTypes(types: AttachmentRiskType[]): AttachmentRiskType[] {
  const allowed = new Set<AttachmentRiskType>(PUBLIC_CONTRACT.analysis.attachmentRiskTypes);
  return Array.from(new Set(types.filter((type) => allowed.has(type)))).sort();
}

/**
 * The display name, from the dedicated field or from a pasted "Name <address>"
 * sender. Bounded and stripped of quotes; never the address itself.
 */
function normalizeSenderName(
  value: string | undefined,
  senderEmail: string | undefined,
): string | undefined {
  const fromAddress = senderEmail?.match(/^\s*"?([^"<]*?)"?\s*<[^>]+>\s*$/)?.[1];
  const candidate = normalizeOptionalText(value ?? fromAddress);
  if (!candidate || candidate.includes("@")) return undefined;
  return candidate.slice(0, PUBLIC_CONTRACT.limits.senderNameCharacters);
}

function normalizeLocale(locale: AnalysisLocale | undefined): AnalysisLocale {
  return locale === "nl" ? "nl" : "en";
}

function isScanSource(value: unknown): value is ScanSource {
  return value === "paste" || value === "screenshot" || value === "eml" || value === "chrome";
}

function normalizeOptionalText(value: string | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = normalizeInlineText(value);
  return normalized || undefined;
}

function normalizeInlineText(value: string): string {
  return normalizeUnicode(value).replace(/\s+/g, " ").trim();
}

function normalizeBody(value: string): string {
  return normalizeUnicode(value)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[\t ]+/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeUnicode(value: string): string {
  return value
    .replace(/[\0\u200B-\u200D\u2060\uFEFF]/g, "")
    .normalize("NFKC");
}

function extractVisibleLinks(content: string): string[] {
  return Array.from(content.matchAll(HTTP_LINK_PATTERN), (match) => match[0]);
}

function normalizeLinks(links: string[]): string[] {
  return Array.from(
    new Set(links.map(normalizeHttpUrl).filter((link): link is string => Boolean(link))),
  ).sort();
}

function normalizeLinkPairs(pairs: EmailLinkPair[]): EmailLinkPair[] {
  const normalized = pairs.flatMap((pair) => {
    const displayedUrl = normalizeHttpUrl(pair.displayedUrl);
    const destinationUrl = normalizeHttpUrl(pair.destinationUrl);
    return displayedUrl && destinationUrl ? [{ displayedUrl, destinationUrl }] : [];
  });

  return Array.from(
    new Map(
      normalized.map((pair) => [`${pair.displayedUrl}\n${pair.destinationUrl}`, pair]),
    ).values(),
  ).sort((left, right) =>
    left.destinationUrl.localeCompare(right.destinationUrl)
    || left.displayedUrl.localeCompare(right.displayedUrl),
  );
}

function normalizeHttpUrl(value: string): string | undefined {
  try {
    const url = new URL(normalizeInlineText(value).replace(/[.,!?;:]+$/, ""));
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    url.hash = "";
    return url.toString();
  } catch {
    return undefined;
  }
}
