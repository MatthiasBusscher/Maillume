import assert from "node:assert/strict";

import {
  decodePunycodeLabel,
  domainTokenSkeleton,
  hasMixedScriptWord,
  isVisualSubstitution,
  toLatinLookalikes,
} from "./confusables";
import { getClaimedBrands, looksLikeBrandDomainImpersonation } from "./url-evidence";

assert.equal(decodePunycodeLabel("xn--mnchen-3ya"), "münchen");
assert.equal(decodePunycodeLabel("xn--bcher-kva"), "bücher");
assert.equal(decodePunycodeLabel("xn--pypal-4ve"), "pаypal");
assert.equal(decodePunycodeLabel("xn--not-valid-!"), "xn--not-valid-!");
assert.equal(decodePunycodeLabel("plain"), "plain");

assert.equal(domainTokenSkeleton("rnicrosoft"), "microsoft");
assert.equal(domainTokenSkeleton("paypa1"), "paypal");
assert.equal(domainTokenSkeleton("аррlе"), "apple");
assert.equal(toLatinLookalikes("PаyPal"), "PayPal");

assert.ok(hasMixedScriptWord("Uw ІNG-rekening"));
assert.ok(!hasMixedScriptWord("Привіт München Zoë"));
assert.ok(!hasMixedScriptWord("50 μg and 10 kΩ"));
assert.ok(isVisualSubstitution("m", "n") && !isVisualSubstitution("u", "i"));

for (const domain of [
  "rnicrosoft-support.invalid",
  "rabobamk-beveiliging.invalid",
  "beiastingdienst-teruggave.invalid",
  "xn--pypal-4ve.invalid",
  "xn--l-7sbq6ba.invalid",
]) {
  assert.ok(looksLikeBrandDomainImpersonation(domain), domain);
}
for (const domain of [
  "microsoft.com",
  "netflux-games.example",
  "applewood.example",
  "manege-amazone.example",
  "learnhub.example",
]) {
  assert.ok(!looksLikeBrandDomainImpersonation(domain), domain);
}
assert.deepEqual(getClaimedBrands("Your PаyPal account"), ["paypal"]);

console.log("Confusable lookalike checks passed.");
