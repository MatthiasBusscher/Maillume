import assert from "node:assert/strict";

import { validateAnalyzeRequest } from "./validate-input";

const dutch = validateAnalyzeRequest({
  source: "paste",
  locale: "nl",
  body: "Synthetic message",
});
assert.equal(dutch.ok, true);
if (dutch.ok) assert.equal(dutch.input.locale, "nl");

const chrome = validateAnalyzeRequest({
  source: "chrome",
  body: "Synthetic captured message",
  linkPairs: [{
    displayedUrl: "https://portal.example.test/security",
    destinationUrl: "https://short.example.test/review",
  }],
});
assert.equal(chrome.ok, true);
if (chrome.ok) assert.equal(chrome.input.source, "chrome");

const fallback = validateAnalyzeRequest({ body: "Synthetic message" });
assert.equal(fallback.ok, true);
if (fallback.ok) assert.equal(fallback.input.locale, "en");

const truncatedEml = validateAnalyzeRequest({
  source: "eml",
  body: "Synthetic truncated message",
  evidenceTruncated: true,
});
assert.equal(truncatedEml.ok, true);
if (truncatedEml.ok) assert.equal(truncatedEml.input.evidenceTruncated, true);

const invalidCompleteness = validateAnalyzeRequest({
  source: "eml",
  body: "Synthetic message",
  evidenceTruncated: "yes",
});
assert.equal(invalidCompleteness.ok, false);

// Extension 0.5.1 sends senderName; it is accepted and bounded but not used yet.
const withSenderName = validateAnalyzeRequest({ source: "chrome", body: "Synthetic message", senderName: "Synthetic Sender" });
assert.equal(withSenderName.ok, true);
if (withSenderName.ok) assert.equal("senderName" in withSenderName.input, false);
assert.equal(validateAnalyzeRequest({ body: "Synthetic message", senderName: "n".repeat(161) }).ok, false);
assert.equal(validateAnalyzeRequest({ body: "Synthetic message", senderName: 42 }).ok, false);

const unsupportedLocale = validateAnalyzeRequest({ body: "Synthetic message", locale: "de" });
assert.equal(unsupportedLocale.ok, false);

const unknownField = validateAnalyzeRequest({ body: "Synthetic message", rawEmail: "must not be accepted" });
assert.equal(unknownField.ok, false);
if (!unknownField.ok) assert.equal(unknownField.error, "Request contains unsupported fields.");

const linkPairs = validateAnalyzeRequest({
  body: "Synthetic message",
  linkPairs: [{
    displayedUrl: "https://service.example/account",
    destinationUrl: "https://service-review.invalid/account",
  }],
});
assert.equal(linkPairs.ok, true);
if (linkPairs.ok) assert.equal(linkPairs.input.linkPairs?.length, 1);

const links = validateAnalyzeRequest({
  body: "Synthetic message",
  links: ["https://service-review.invalid/account"],
});
assert.equal(links.ok, true);
if (links.ok) assert.deepEqual(links.input.links, ["https://service-review.invalid/account"]);

const malformedLinks = validateAnalyzeRequest({
  body: "Synthetic message",
  links: ["javascript:alert(1)"],
});
assert.equal(malformedLinks.ok, false);

const malformedLinkPairs = validateAnalyzeRequest({
  body: "Synthetic message",
  linkPairs: [{ displayedUrl: "javascript:alert(1)", destinationUrl: "https://example.test" }],
});
assert.equal(malformedLinkPairs.ok, false);

const attachmentRisks = validateAnalyzeRequest({
  body: "Synthetic message",
  attachmentRiskTypes: ["macro_enabled", "executable", "executable"],
});
assert.equal(attachmentRisks.ok, true);
if (attachmentRisks.ok) {
  assert.deepEqual(attachmentRisks.input.attachmentRiskTypes, ["executable", "macro_enabled"]);
}
assert.equal(validateAnalyzeRequest({
  body: "Synthetic message",
  attachmentRiskTypes: ["archive"],
}).ok, false);
assert.equal(validateAnalyzeRequest({
  body: "Synthetic message",
  attachmentNames: ["private-name.pdf.exe"],
}).ok, false);

const emailAuthentication = validateAnalyzeRequest({
  source: "eml",
  body: "Synthetic message",
  emailAuthentication: { spf: "fail", dkim: "pass", dmarc: "fail", replyToMismatch: true },
});
assert.equal(emailAuthentication.ok, true);
if (emailAuthentication.ok) {
  assert.deepEqual(emailAuthentication.input.emailAuthentication, {
    spf: "fail",
    dkim: "pass",
    dmarc: "fail",
    replyToMismatch: true,
  });
}

// Only an exported message carries provider authentication headers.
for (const source of ["paste", "screenshot", "chrome"]) {
  assert.equal(validateAnalyzeRequest({
    source,
    body: "Synthetic message",
    emailAuthentication: { dmarc: "fail" },
  }).ok, false, `${source} must not supply authentication verdicts`);
}

for (const invalid of [
  { spf: "spoofed" },
  { dmarc: true },
  { replyToMismatch: "yes" },
  { headerText: "Authentication-Results: mx.example.test; dmarc=fail" },
  ["dmarc=fail"],
  "dmarc=fail",
  null,
]) {
  assert.equal(validateAnalyzeRequest({
    source: "eml",
    body: "Synthetic message",
    emailAuthentication: invalid,
  }).ok, false, `rejected: ${JSON.stringify(invalid)}`);
}

console.log("Checked hosted analysis request validation.");
