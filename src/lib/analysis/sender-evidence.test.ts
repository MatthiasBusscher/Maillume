import assert from "node:assert/strict";

import { parseEml } from "../eml/parse-eml";
import { createAnalysisEnvelope } from "./analysis-envelope";
import { analyzeEmailHeuristic, collectHeuristicEvidence } from "./heuristic-analysis";
import { validateAnalyzeRequest as validateScanInput } from "./validate-input";

// analysis-v14: display names (#235), Message-ID and alignment (#231), disk images (#234).

const spoofed = parseEml(`From: "PayPal Support" <billing@account-review.invalid>
Message-ID: <a1b2c3@bulk-sender.invalid>
Authentication-Results: mx.example.test;
 spf=pass smtp.mailfrom=bounce@bulk-sender.invalid;
 dkim=pass header.d=bulk-sender.invalid;
 dmarc=none
Subject: Account review
Content-Type: multipart/mixed; boundary="b"

--b
Content-Type: text/plain

Please review the attached statement and confirm your details today.
--b
Content-Type: application/octet-stream; name="statement.iso"
Content-Disposition: attachment; filename="statement.iso"

AAAA
--b--`);

assert.equal(spoofed.senderEmail, "billing@account-review.invalid");
assert.equal(spoofed.senderName, "PayPal Support");
assert.equal(spoofed.emailAuthentication?.messageIdMismatch, true);
assert.equal(spoofed.emailAuthentication?.dmarcAlignment, "misaligned");
assert.deepEqual(spoofed.attachmentRiskTypes, ["disk_image"]);

const spoofedEvidence = collectHeuristicEvidence(createAnalysisEnvelope({ ...spoofed, locale: "en" }, "eml")).evidence;
for (const id of ["display_name_brand_mismatch", "authentication_not_aligned", "message_id_mismatch", "dangerous_attachment"]) {
  assert.ok(spoofedEvidence.includes(id as never), id);
}
assert.equal(
  analyzeEmailHeuristic(createAnalysisEnvelope({ ...spoofed, locale: "en" }, "eml")).classification,
  "likely_phishing",
);

// A genuine bulk sender: Message-ID from the mailing service, DKIM aligned with the sender.
const newsletter = parseEml(`From: Example Shop <news@shop.example>
Message-ID: <x9@mail.esp.example>
Authentication-Results: mx.example.test;
 spf=pass smtp.mailfrom=bounce@esp.example;
 dkim=pass header.d=shop.example;
 dmarc=pass
Subject: November news
Content-Type: text/plain

Our November newsletter is online.`);
assert.equal(newsletter.emailAuthentication?.dmarcAlignment, "aligned");
assert.equal(newsletter.emailAuthentication?.messageIdMismatch, true);
const newsletterEvidence = collectHeuristicEvidence(createAnalysisEnvelope({ ...newsletter, locale: "en" }, "eml")).evidence;
assert.ok(!newsletterEvidence.includes("message_id_mismatch"));
assert.ok(!newsletterEvidence.includes("authentication_not_aligned"));
assert.ok(!newsletterEvidence.includes("display_name_brand_mismatch"));

// No authentication headers and no display name: nothing is inferred.
const bare = parseEml(`From: pat@company.example
Subject: Notes
Content-Type: text/plain

Here are the notes.`);
assert.equal(bare.senderName, undefined);
assert.equal(bare.emailAuthentication, undefined);

// Display names: brand owner, unknown company, lookalike letters, pasted "Name <address>".
function displayEvidence(senderEmail: string, senderName?: string) {
  return collectHeuristicEvidence(createAnalysisEnvelope(
    { body: "A short synthetic message for testing.", senderEmail, senderName, locale: "en" },
    "chrome",
  )).evidence.includes("display_name_brand_mismatch");
}
assert.ok(displayEvidence("billing@account-review.invalid", "PayPal Support"));
assert.ok(displayEvidence("alerts@notice.invalid", "PаyPal"));
assert.ok(!displayEvidence("service@paypal.com", "PayPal"));
assert.ok(!displayEvidence("orders@amazon.nl", "Amazon.nl"));
assert.ok(!displayEvidence("info@bakkerijjansen.example", "Bakkerij Jansen"));
assert.ok(!displayEvidence("billing@account-review.invalid"));
assert.ok(displayEvidence("\"Rabobank\" <service@rabo-melding.invalid>"));
assert.equal(createAnalysisEnvelope({ body: "x", senderEmail: "Sam <sam@company.example>" }).senderName, "Sam");
assert.equal(createAnalysisEnvelope({ body: "x", senderEmail: "sam@company.example" }).senderName, undefined);

// Validation: new fields are accepted, bounded, and enum-checked.
const accepted = validateScanInput({
  source: "eml",
  body: "Synthetic body",
  senderName: "Example Shop",
  attachmentRiskTypes: ["disk_image"],
  emailAuthentication: { dmarcAlignment: "aligned", messageIdMismatch: true },
});
assert.equal(accepted.ok, true);
assert.equal(validateScanInput({ body: "x", senderName: "n".repeat(161) }).ok, false);
assert.equal(validateScanInput({
  source: "eml",
  body: "x",
  emailAuthentication: { dmarcAlignment: "partly" },
}).ok, false);

console.log("analysis-v14 sender and attachment evidence passed.");
