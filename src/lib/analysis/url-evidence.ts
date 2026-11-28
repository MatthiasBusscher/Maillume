import type { EmailLinkPair } from "../types";
import {
  getRegistrableDomain,
  type EvidenceId,
} from "./evidence";
import {
  decodePunycodeLabel,
  domainTokenSkeleton,
  isVisualSubstitution,
  toLatinLookalikes,
} from "./confusables";

const MAX_INSPECTED_URL_LENGTH = 4_096;
const MAX_NESTED_VALUE_LENGTH = 2_048;
const MAX_NESTED_DECODING_DEPTH = 2;
const MAX_QUERY_VALUES = 24;

const SHORT_LINK_DOMAINS = new Set([
  "bit.ly",
  "is.gd",
  "ow.ly",
  "rebrand.ly",
  "t.co",
  "tinyurl.com",
]);
const RISKY_TLDS = new Set(["click", "mov", "ru", "top", "xyz", "zip"]);
const HOSTED_PAGE_DOMAINS = new Set([
  "firebaseapp.com",
  "netlify.app",
  "pages.dev",
  "vercel.app",
  "web.app",
]);

export const BRAND_DOMAINS: Record<string, string[]> = {
  amazon: ["amazon.com", "amazon.nl", "amazon.de", "amazon.co.uk", "amazon.fr", "amazon.es", "amazon.it", "amazon.com.be"],
  apple: ["apple.com", "icloud.com"],
  belastingdienst: ["belastingdienst.nl"],
  cjib: ["cjib.nl"],
  dhl: ["dhl.com", "dhl.nl", "dhl.de", "dhlparcel.nl"],
  digid: ["digid.nl"],
  facebook: ["facebook.com", "facebookmail.com", "meta.com"],
  fedex: ["fedex.com"],
  google: ["google.com", "google.nl", "gmail.com"],
  ics: ["icsbusiness.nl", "icscards.nl"],
  ing: ["ing.nl", "ing.com", "ing.be"],
  instagram: ["instagram.com", "meta.com"],
  mcafee: ["mcafee.com"],
  mijnoverheid: ["mijnoverheid.nl"],
  microsoft: ["microsoft.com", "office.com", "outlook.com", "microsoftonline.com", "live.com"],
  netflix: ["netflix.com"],
  norton: ["norton.com"],
  paypal: ["paypal.com", "paypal.nl", "paypal.de"],
  postnl: ["postnl.nl", "postnl.com"],
  rabobank: ["rabobank.nl"],
  ups: ["ups.com"],
  uwv: ["uwv.nl"],
};

export type UrlEvidenceInput = {
  links: string[];
  linkPairs: EmailLinkPair[];
  messageContent: string;
  senderEmail?: string;
  sensitiveRequest: boolean;
};

export type UrlInspection = {
  evidence: EvidenceId[];
  nestedUrls: string[];
};

export function collectUrlEvidence(input: UrlEvidenceInput): EvidenceId[] {
  const evidence = new Set<EvidenceId>();
  const inspected = input.links.flatMap((link) => {
    const inspection = inspectUrl(link);
    for (const id of inspection.evidence) evidence.add(id);
    return [link, ...inspection.nestedUrls];
  });

  if (input.linkPairs.some(hasMismatchedLinkPair)) evidence.add("link_mismatch");

  const senderDomain = input.senderEmail
    ? getRegistrableDomain(extractSenderDomain(input.senderEmail) ?? "")
    : null;
  const destinationDomains = inspected
    .map((link) => getRegistrableDomain(link))
    .filter((domain): domain is string => Boolean(domain));
  const claimedBrands = getClaimedBrands(input.messageContent);

  if (
    input.sensitiveRequest
    && destinationDomains.some((domain) =>
      isHostedDomain(domain)
      || isHostedHostname(parseHttpUrl(domain)?.hostname ?? domain)
    )
  ) {
    evidence.add("hosted_destination");
  }

  if (
    input.sensitiveRequest
    && senderDomain
    && destinationDomains.some((domain) =>
      domain !== senderDomain
      && !domain.endsWith(`.${senderDomain}`)
      && !senderDomain.endsWith(`.${domain}`)
    )
  ) {
    evidence.add("sender_destination_mismatch");
  }

  if (input.sensitiveRequest && claimedBrands.length > 0) {
    const disagreesWithClaimedBrand = claimedBrands.some((brand) => {
      const officialDomains = BRAND_DOMAINS[brand] ?? [];
      const senderIsOfficial = Boolean(
        senderDomain && officialDomains.includes(senderDomain),
      );
      return !senderIsOfficial
        && destinationDomains.some((domain) => !officialDomains.includes(domain));
    });
    if (disagreesWithClaimedBrand) evidence.add("brand_destination_mismatch");
  }

  return Array.from(evidence);
}

export function inspectUrl(value: string): UrlInspection {
  const url = parseHttpUrl(value);
  if (!url) return { evidence: [], nestedUrls: [] };

  const evidence = new Set<EvidenceId>();
  const hostname = url.hostname.toLowerCase();

  if (isIpLiteral(hostname)) evidence.add("ip_literal_url");
  if (url.port) evidence.add("non_standard_port_url");
  if (url.username || url.password) evidence.add("url_userinfo");
  if (hostname.split(".").some((label) => label.startsWith("xn--"))) {
    evidence.add("punycode_hostname");
  }
  if (isShortHostname(hostname)) evidence.add("short_url");
  if (hasRiskyHostnameTld(hostname)) evidence.add("risky_link_domain");

  const registrableDomain = getRegistrableDomain(hostname);
  if (
    registrableDomain
    && looksLikeBrandDomainImpersonation(registrableDomain)
  ) {
    evidence.add("brand_lookalike_destination");
  }

  const nestedUrls = extractNestedHttpUrls(url);
  if (nestedUrls.length > 0) evidence.add("nested_url");

  for (const nestedUrl of nestedUrls) {
    const nested = parseHttpUrl(nestedUrl);
    if (!nested) continue;
    if (isIpLiteral(nested.hostname)) evidence.add("ip_literal_url");
    if (nested.port) evidence.add("non_standard_port_url");
    if (nested.username || nested.password) evidence.add("url_userinfo");
    if (nested.hostname.split(".").some((label) => label.startsWith("xn--"))) {
      evidence.add("punycode_hostname");
    }
    const nestedDomain = getRegistrableDomain(nested.hostname);
    if (nestedDomain && looksLikeBrandDomainImpersonation(nestedDomain)) {
      evidence.add("brand_lookalike_destination");
    }
  }

  return {
    evidence: Array.from(evidence),
    nestedUrls,
  };
}

export function getClaimedBrands(content: string): string[] {
  // Read brand names through lookalike letters, so "P\u0430yPal" still counts.
  const latin = toLatinLookalikes(content);
  return Object.keys(BRAND_DOMAINS).filter((brand) =>
    new RegExp(`\\b${escapeRegExp(brand)}\\b`, "i").test(latin),
  );
}

/**
 * Brands a sender display name claims but the sender's registrable domain does
 * not belong to. A missing name or a name without a known brand claims nothing.
 */
export function getDisplayNameBrandMismatches(
  senderName: string | undefined,
  senderEmail: string | undefined,
): string[] {
  if (!senderName || !senderEmail) return [];
  const senderDomain = getRegistrableDomain(extractSenderDomain(senderEmail) ?? "");
  if (!senderDomain) return [];
  return getClaimedBrands(senderName).filter((brand) =>
    !(BRAND_DOMAINS[brand] ?? []).includes(senderDomain),
  );
}

export function looksLikeBrandDomainImpersonation(domain: string): boolean {
  const registrable = getRegistrableDomain(domain);
  if (!registrable) return false;
  const tokens = registrable
    .split(".")
    .map(decodePunycodeLabel)
    .join(".")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

  return Object.entries(BRAND_DOMAINS).some(([brand, officialDomains]) =>
    tokens.some((token) => isBrandTokenLookalike(token, brand))
    && !officialDomains.includes(registrable),
  );
}

function extractNestedHttpUrls(url: URL): string[] {
  const found = new Set<string>();
  const values = Array.from(url.searchParams.values()).slice(0, MAX_QUERY_VALUES);

  for (const rawValue of values) {
    let value = rawValue.slice(0, MAX_NESTED_VALUE_LENGTH);
    for (let depth = 0; depth <= MAX_NESTED_DECODING_DEPTH; depth += 1) {
      const nested = parseHttpUrl(value);
      if (nested) found.add(nested.toString());

      if (depth === MAX_NESTED_DECODING_DEPTH) break;
      let decoded: string;
      try {
        decoded = decodeURIComponent(value).slice(0, MAX_NESTED_VALUE_LENGTH);
      } catch {
        break;
      }
      if (decoded === value) break;
      value = decoded;
    }
  }

  return Array.from(found).slice(0, MAX_QUERY_VALUES);
}

function parseHttpUrl(value: string): URL | null {
  if (!value || value.length > MAX_INSPECTED_URL_LENGTH) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function hasMismatchedLinkPair(pair: EmailLinkPair): boolean {
  const displayed = getRegistrableDomain(pair.displayedUrl);
  const destination = getRegistrableDomain(pair.destinationUrl);
  return Boolean(displayed && destination && displayed !== destination);
}

function isShortHostname(hostname: string): boolean {
  return Array.from(SHORT_LINK_DOMAINS).some(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
  );
}

function hasRiskyHostnameTld(hostname: string): boolean {
  if (isIpLiteral(hostname)) return false;
  const tld = hostname.split(".").at(-1)?.toLowerCase();
  return Boolean(tld && RISKY_TLDS.has(tld));
}

function isIpLiteral(hostname: string): boolean {
  const unwrapped = hostname.replace(/^\[|\]$/g, "");
  if (unwrapped.includes(":")) {
    return /^[0-9a-f:.]+$/i.test(unwrapped);
  }
  const parts = unwrapped.split(".");
  return parts.length === 4
    && parts.every((part) =>
      /^\d{1,3}$/.test(part)
      && Number(part) >= 0
      && Number(part) <= 255
    );
}

function isHostedDomain(domain: string): boolean {
  return Array.from(HOSTED_PAGE_DOMAINS).some(
    (base) => domain === base || domain.endsWith(`.${base}`),
  );
}

function isHostedHostname(hostname: string): boolean {
  return isHostedDomain(hostname.toLowerCase());
}

function extractSenderDomain(sender: string): string | null {
  const angleAddress = sender.match(/<([^>]+)>/)?.[1] ?? sender;
  return angleAddress.trim().toLowerCase().match(/^[^\s@]+@([^\s@]+)$/)?.[1]
    ?.replace(/\.$/, "") ?? null;
}

function isBrandTokenLookalike(token: string, brand: string): boolean {
  if (token.toLowerCase() === brand) return true;
  if (brand.length < 5) return false;

  const skeleton = domainTokenSkeleton(token);
  if (skeleton === brand) return true;
  // Longer brands also match at one lookalike substitution or one swap.
  return brand.length >= 7 && isOneEditAway(skeleton, brand);
}

function isOneEditAway(candidate: string, brand: string): boolean {
  if (candidate.length !== brand.length) return false;
  const differences: number[] = [];
  for (let index = 0; index < brand.length; index += 1) {
    if (candidate[index] !== brand[index]) differences.push(index);
    if (differences.length > 2) return false;
  }
  if (differences.length === 1) {
    const [index] = differences;
    return isVisualSubstitution(candidate[index], brand[index]);
  }
  const [first, second] = differences;
  return differences.length === 2
    && second === first + 1
    && candidate[first] === brand[second]
    && candidate[second] === brand[first];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
