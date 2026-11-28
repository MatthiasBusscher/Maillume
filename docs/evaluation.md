# Synthetic Evaluation

Maillume uses repository-only synthetic and sanitized public-advisory corpora to calibrate `analysis-v12` without retaining or collecting users' email.

The risk score is a versioned, capped index of observed evidence. It is not the probability that a message is malicious and these synthetic checks are not a claim of real-world accuracy.

## Corpus Shape

The generated corpus in `src/lib/evaluation/synthetic-corpus.ts` contains exactly 300 cases:

- 100 phishing or fraud cases;
- 50 spam cases;
- 150 legitimate hard negatives;
- 150 English and 150 Dutch cases;
- 200 development and 100 locked cases.

Every paraphrase and format variant shares a `scenario_id`. A scenario may appear in only one split, preventing closely related examples from leaking into both development and locked checks.

Coverage includes credentials, business email compromise, changed payment details, invoices, delivery, MFA, OAuth, QR lures, callbacks, gift cards, government requests, attachments, promotions, and ordinary business messages that use similar vocabulary.

## Fixture Rules

- Use synthetic examples or fully sanitized examples only.
- Do not commit real private email bodies, screenshots, raw `.eml` files, headers, tracking links, names, account identifiers, phone numbers, addresses, or real inbox data.
- Prefer reserved or clearly synthetic domains such as `.example`, `.test`, or intentionally fake phishing domains.
- Derive abstract patterns from public advisories, never from retained production scans.
- Include both English and Dutch examples before advertising bilingual support for a pattern.
- Mark each fixture as `phishing`, `spam`, or `legitimate`.
- Keep all corpus code outside the runtime analysis path and database.

## Locked Release Gates

The locked split must maintain:

- phishing non-low recall of at least 95%;
- phishing high recall of at least 80%;
- legitimate high rate of at most 2%;
- legitimate non-low rate of at most 10%;
- spam non-low recall of at least 85%;
- an English/Dutch gap no larger than ten percentage points for each metric.

These gates catch code regressions against known synthetic scenarios. Public-beta testing and cautious user messaging remain necessary because new attacks and real email distributions differ from the corpus.

For `analysis-v12`, the separate fresh release holdout also requires at least
90% phishing recall, phishing precision, spam recall, and spam precision. A
malicious case counts as recalled only when it receives the correct
classification above low risk. Legitimate non-low and high-risk rates must stay
at or below 10% and 2%, and English/Dutch gaps must stay within ten percentage
points. All denominators and numerators are reported so a balanced average
cannot hide a weak class.

The v12 holdout contains 36 frozen public-advisory adaptations: 12 phishing, 12
spam, and 12 legitimate hard negatives, balanced equally across English/Dutch
and across paste, Chrome, screenshot, and `.eml` sources. Its structure can be
validated without running the detector. The one-time scoring command is
`npm run eval:v12-holdout`; it must run only after detector logic, contract
metadata, and release documentation are frozen.

## Public Advisory Regressions

Confirmed public advisories may contribute independently written, sanitized regression fixtures. Each fixture records the advisory URL and publication date, but replaces real recipients, sender addresses, destinations, identifiers, and message-specific details with reserved synthetic data. The fixture should preserve only the attack mechanism and the wording needed to exercise it.

The frozen advisory holdout currently contains 12 independently written phishing and legitimate hard-negative cases, including two Maillume product-template regressions. It is evaluated separately from the generated 300-case corpus and is never imported by runtime scoring code.

This is deliberately not a production database of known phishing emails. Maillume does not retain user scans or perform exact-message lookup. Campaign text and infrastructure change too quickly for signatures to be a sufficient detector; advisory-derived phishing fixtures must be paired with similar legitimate hard negatives so a new rule cannot improve recall by silently degrading precision.

## Independent Development, Validation, and Holdout Corpus

The independent corpus contains 108 distinct, independently written scenarios,
with 36 cases in each of the development, validation, and locked holdout splits.
Cases live in separate modules and are counted once each; there are no generated
reference-number or language variants in this set.

The corpus covers English and Dutch, paste, Chrome, screenshot/OCR, and `.eml`
sources, plus different levels of sender, link, authentication, attachment, and
content completeness. Its first baseline was captured before detection tuning.
See [the independent corpus review](independent-corpus-review.md) for the review
checklist, frozen revision, and documented failures.

## Scam-Family Scenarios

`src/lib/evaluation/scam-families.ts` holds focused scenario sets for scam
families that the broader corpora under-represent. Every phishing case has a
legitimate hard negative from the same kind of organisation. Each family's
cases are written before the detector change for that family.

- `scam-families-development` is the tuning target. Its cases are asserted in
  `scam-families.test.ts`.
- `scam-families-check` is only measured. Do not tune lexicons against it; add
  new development cases instead and leave check cases as they are. Once a check
  miss has been inspected and fixed, write a fresh check round for that family.

All sets were written by the same author, so check results are weaker evidence
than the independent corpus.

### Dutch government and service families (issue #250)

DigiD, Belastingdienst, CJIB, PostNL, energy suppliers, energy allowances, and
lotteries, in Dutch. Baseline before the lexicon expansion: development 10/13
and check 9/12 correct. After the first pass: development 13/13 and check
11/12. The remaining check miss, an energy-allowance lure asking for a BSN, was
then addressed through a separate development pair and a lexicon for Dutch
data-entry verbs (opgeven, doorgeven, invullen), so that check case no longer
counts as unseen.

### Bank-helpdesk fraud

Card replacement, collection and return, sharing one-time codes or PINs,
moving money to a "safe account", and remote-access software, in English and
Dutch. Detection lives in `src/lib/analysis/bank-helpdesk.ts`. Fixed phrases
proved too brittle, so it matches combinations of concepts within one or two
sentences: card + PIN + handover; a person collecting the card, or a request to
post it back (banks do neither); code + "tell / read out / give" + caller;
money + transfer to another account + a protection or return promise; a remote
tool + install or give (also counted as `credential_request`, so it still
scores when failed sender authentication has filled the 25-point identity
cap); and fraud framing, including Dutch compounds such as "fraudedesk", + an
incoming call or visit. Windows that say the bank never asks, or that follow up
on a call the customer made, are suppressed.

| Round | Written | Phishing caught before | After |
| --- | --- | --- | --- |
| Development (8 phishing, 8 legitimate) | Tuning target | 1/8 | 8/8 |
| Check 1 (6 + 6) | Before any change; later inspected | 0/6 | 5/6 |
| Check 2 (3 + 3) | Before the phrase-level framing; later inspected | 1/3 | 2/3 |
| Check 3 (6 + 6) | Before the concept detector | 0/6 | 6/6 |
| Check 4 (6 + 6) | Before the collection, "fraudedesk", and identity-cap fixes | 1/6 | 6/6 |

All legitimate check cases stay low risk. Remaining known misses: "belt onze
fraudedesk u" (inverted word order) and "haalt een medewerker uw kaart … bij u
thuis op" (verb and particle too far apart).

### Other families

`src/lib/analysis/scam-concepts.ts` applies the same approach to MFA fatigue,
marketplace one-cent "verification" payments, executive gift-card requests,
wallet recovery phrases, mailbox quota, sextortion, inheritance and
dormant-fund fraud, task scams ("earn from home" via WhatsApp or Telegram),
holiday-rental deposits paid off-platform, and card details requested for a
parcel. Each rule maps to existing evidence types. Development has one Dutch
pair per family; the check set has a Dutch and an English pair per family,
written before the rules.

Before: development 0/10 and check 5/20 non-legitimate cases caught (all five
English, through the English statistical model or existing patterns). After:
development 10/10 and check 18/20. The check misses are a mailbox-quota lure
whose claim and sign-in request are three sentences apart, and a Dutch
card-details lure where "vul … in" spans more than 40 characters.

Rules were tightened after a false-alarm stress test: gift-card requests need
codes or scratching, inheritance needs a large sum or an heir or beneficiary,
task scams need a chat-app contact, and parcel card-data requests need actual
data entry. Seventeen look-alike genuine messages are asserted low in
`scam-families.test.ts`. Two existing false alarms remain outside this work:
"Buy a gift card for your colleague…" (an older English `payment_request`
pattern) and an English cloud-storage notice classified as spam by the
statistical model. Disaster-donation fraud is not detectable from text alone,
because genuine appeals use the same words; it needs sender or domain evidence.

The v12 holdout moved from 8/12 to 10/12 phishing recall, but its
helpdesk-code and MFA-fatigue cases had been read during diagnosis, so that
gain is not a clean measurement.

### Spam families

`src/lib/analysis/spam-concepts.ts` covers cold B2B outreach ("I came across
your company" + a sales hook + a call or free audit), unsolicited business
offers (solar, energy contracts, web design, cleaning, staffing) with a free or
no-obligation offer and a call to action, contact lists for sale, investment
and crypto pitches with guaranteed or implausible returns, counterfeit goods,
miracle health products, and implausible job pay. These rules map to
`unsolicited_sales`, `investment_pitch`, and `high_risk_spam`. Unlike the older
commercial-pitch check, an unsubscribe footer does not suppress them, because
unsolicited mail carries one too.

Explicit consent is handled at message level instead: "you signed up", "as a
subscriber", "dear member", "thanks for your order" clear ordinary promotion
signals (and the statistical factor), but never guaranteed returns,
counterfeits, or miracle cures. Transactional notices ("your prescription is
ready", "uw rekening staat klaar") now also suppress the English statistical
factor, which had flagged them as spam.

Before: development 2/7 and check 4/7 spam caught, with three genuine messages
(two subscribed newsletters and a pharmacy notice) flagged as spam. After:
development 7/7 and check 7/7 spam caught, all genuine fixtures low. A first
version flagged six of twelve genuine look-alikes (networking messages, a gym
membership offer, a €14/hour holiday job, a municipal energy-advice offer); the
rules were tightened and those twelve are asserted low in
`scam-families.test.ts`. The cloud-storage false alarm from the other-families
check set is also resolved, but it had been inspected first.

A Dutch statistical model (issue #232) is still the better long-term fix for
spam. It needs a licensed Dutch training corpus, which `docs/training-data.md`
does not yet approve.

### Homoglyph lookalikes (#233)

Development (3 lookalike phishing, 3 genuine) and check (4 + 4) cases cover
`rn`-for-`m` domains, one-letter bank and tax-office lookalikes, brand names
spelled with Cyrillic letters inside punycode domains, and mixed-script brand
names in text; genuine cases use accented international names, a fully
Cyrillic greeting, and business names that contain or resemble a brand word.
Before: development 0/3 and check 2/4 caught. After: 3/3 and 4/4, all genuine
cases low. A first version flagged "μg"/"kΩ" as mixed script and a business
called "Netflux" as a lookalike; unit letters are now ignored and one-letter
matches require a visually similar letter pair. Those cases are asserted low in
`scam-families.test.ts` and `confusables.test.ts`.

### Sender and attachment evidence (analysis-v14)

Development (3 phishing, 4 genuine) and check (4 + 4) cases cover display names
that claim a brand, misaligned authentication with a foreign Message-ID, and
disk-image attachments; genuine cases include the brand's own domain, a small
business using its own name, a person's name, a mailing service with aligned
DKIM and its own Message-ID, and a message without authentication headers.
Before: development 0/3 and check 1/4 caught. After: every phishing case carries
the expected signal and every genuine case stays low. Where the content also
contains a recognised request, the `spoofed_sender_request` chain makes it
phishing (the check payment-change case scores 58, high). Messages whose only
request is "confirm your details" or "controleer uw gegevens" stay uncertain,
because that wording is not recognised as a request; on their own the new
signals are supporting evidence. A genuine PayPal receipt ("You sent a
payment…") was flagged by an older payment pattern and is now suppressed.

### Scam-awareness messages

Genuine fraud warnings describe the scam they warn about, which the concept
rules cannot tell apart from the scam itself. `src/lib/analysis/scam-awareness.ts`
recognises a message that both describes impersonation ("criminelen doen zich
voor als…", "fraudsters pretend to be…") and says the organisation never asks
for this. Sentences that describe what criminals do, or that say "we never…",
are set aside and the remaining sentences are analysed again; a handover signal
is removed only if those reader-addressed sentences no longer produce it. A
first version that simply dropped the signals for such messages let any scam
through that prepended warning boilerplate, so `scam-families.test.ts` now
asserts four such bypass attempts stay phishing.

### Blind release holdout (first scoring)

A 48-case holdout (16 phishing, 16 spam, 16 legitimate; 24 English, 24 Dutch)
was written in a separate session without reading or running the detector and
scored once against the frozen branch, before the scam-awareness change:

| Metric | `main` | Branch | Gate |
| --- | --- | --- | --- |
| Phishing recall | 50.0% (8/16) | 68.8% (11/16) | ≥ 90% |
| Phishing EN/NL gap | 25.0 pt | 12.5 pt | ≤ 10 pt |
| Spam recall | 31.3% (5/16) | 31.3% (5/16) | ≥ 90% |
| Legitimate non-low | 6.3% (1/16) | 12.5% (2/16) | ≤ 10% |
| Legitimate high | 0.0% | 6.3% (1/16) | ≤ 2% |

Both fail the release gates. The branch's new high-risk false alarm was a bank
fraud-awareness message, which led to the scam-awareness change; after it that
message is no longer high risk (the English statistical model still marks it
as spam). A genuine DigiD sign-in alert scores medium partly because the
holdout's genuine senders use `.example` domains that look like `digid`
lookalikes; a real message from `digid.nl` would not. Because its results have
now been inspected, this holdout no longer counts as unseen: the next release
decision needs another blind holdout. Spam recall is the largest remaining gap.

### Blind release holdout 2 (first scoring)

A second 48-case holdout, written blind with deliberately different families
and wording, was scored once after the spam, consent, and scam-awareness work
was frozen:

| Metric | `main` | Branch | Gate |
| --- | --- | --- | --- |
| Phishing recall | 50.0% (8/16) | 50.0% (8/16) | ≥ 90% |
| Phishing precision | 80.0% (8/10) | 100.0% (8/8) | ≥ 90% |
| Spam recall | 37.5% (6/16) | 37.5% (6/16) | ≥ 90% |
| Spam precision | 75.0% (6/8) | 85.7% (6/7) | ≥ 90% |
| Legitimate non-low | 18.8% (3/16) | 0.0% (0/16) | ≤ 10% |
| Phishing EN/NL gap | 25.0 pt | 25.0 pt | ≤ 10 pt |

The branch removes every false alarm on genuine messages but adds no recall on
this set: its misses are mostly families no rule covers yet (domain-expiry
notices, OAuth consent apps, parking QR codes, "hi mum, new number", property
closing wires, fake virus alerts; offshore development teams, forex signals,
speaker and sponsorship offers, watch-ads-to-earn, property bonds, credit
without a credit check) plus one covered family in new wording (a Dutch card
replacement). Both versions fail the release gates. Rule coverage keeps chasing
new families, so recall on unseen mail needs a statistical or AI layer rather
than more rules. This holdout has now been inspected and no longer counts as
unseen.

### Families missed by holdout 2

New development and check pairs were written in new wording (the holdout's
text was not reused) for the families holdout 2 missed: domain-expiry renewal
lures, OAuth consent apps, parking QR codes, "hoi mam / hi dad, new number",
property-closing and notary payment diversion, card renewal asking for card
secrets, and fake virus alerts; and offshore developer staffing, forex signals,
pay-to-speak conferences, watch-ads-to-earn, attendee lists, bonds with fixed
returns, paid review tasks, aggressive sale promotions, sponsorship packages,
and loans without a credit check.

Before: development 4/17 and check 3/17 caught, with four short genuine
notices flagged as spam by the English statistical model. After: development
17/17 and check 17/17, all genuine fixtures low. The statistical factor can no
longer fire on its own for messages under 160 characters; it needs supporting
evidence there. A first version flagged three genuine look-alikes (a genuine
"new number" message, government-bond news, and a loyalty-points review offer)
and one round-3 genuine card notice; the rules were tightened and the
look-alikes are asserted low in `scam-families.test.ts`. Two older English
`payment_request` patterns still flag "Buy a gift card for your colleague…" and
"Hi Mum, new number! Can you transfer the money … we talked about?" together
with the statistical model.

### Blind release holdout 3 (first scoring)

A third blind 48-case holdout was scored once after the holdout-2 families were
covered:

| Metric | `main` | Branch | Gate |
| --- | --- | --- | --- |
| Phishing recall | 25.0% (4/16) | 37.5% (6/16) | ≥ 90% |
| Spam recall | 56.3% (9/16) | 62.5% (10/16) | ≥ 90% |
| Spam precision | 90.0% | 100.0% | ≥ 90% |
| Legitimate non-low | 12.5% (2/16) | 6.3% (1/16) | ≤ 10% |
| Legitimate high | 6.3% (1/16) | 6.3% (1/16) | ≤ 2% |
| Spam EN/NL | EN 8/8, NL 1/8 | EN 8/8, NL 2/8 | gap ≤ 10 pt |

The branch improves every metric, and Dutch phishing goes from 1/8 to 3/8, but
both versions still fail the gates. The remaining high-risk false alarm, a
genuine antivirus auto-renewal notice, comes from the older `fake_security`
and `account_threat` patterns and is flagged on `main` too. Misses again
include new families (grandparent bail scams, streaming-account holds,
copyright notices for social pages, licence-plate fines, hacked-phone alerts,
director takeover requests, drone photography, private lease offers, paid
shopping-cart tasks, advertising in sports calendars, bought reviews) and
covered families in new wording (card return, crypto recovery, notary
inheritance, loans without a credit check). Dutch spam is the weakest area.
This holdout has now been inspected.

## Cross-Input Consistency

Eighteen paired English and Dutch scenarios exercise paste, OCR-shaped screenshot text, Chrome capture payloads, and parsed `.eml` adapters after canonical normalization. The matrix includes credential, payment-change, delivery, MFA/OAuth, business-email-compromise, callback-fraud, malformed-MIME, promotion, and legitimate invoice cases. The adapters mirror the real evidence boundary: screenshots can recover explicitly labelled subject and sender fields from OCR and can decode an HTTP(S) destination embedded in a QR code, but cannot reveal ordinary button destinations; Chrome and `.eml` can preserve richer sender, subject, and destination evidence.

Parity is measured only where the available evidence is equivalent. Those comparisons require at least 95% classification agreement and median and p95 score differences no greater than five points. Format-enriched factors, such as a displayed-link/destination mismatch, are compared between Chrome and `.eml`. OCR-only phishing fixtures must not fall to low risk, and missing screenshot metadata must produce uncertainty rather than a claim that the message is likely legitimate.

The browser suite also renders synthetic BEC and callback messages to PNG and passes them through the real local OCR path. Those screenshots must remain above low risk without loading OCR assets from third parties.

These checks measure adapter consistency and a source-specific safety floor, not real-world accuracy. The paired corpus will grow with authorized synthetic scenarios; production scans remain outside it.

## Production Feedback Boundary

Ordinary scans are not evaluation fixtures and must not be retained for later analysis. The optional feedback feature collects non-content labels such as false positive or false negative, expected classification, score band, language, input mode, analyzer version, and high-level suspicious-signal categories.

Feedback must not include message text, sender addresses, subjects, links, attachments, screenshots, `.eml` files, or prompts. Maintainers should use reported patterns to author new synthetic fixtures instead of copying production messages into the repository.

Accepting real or auto-redacted messages requires a separate approved research-data design and is not part of the current roadmap.

See `docs/feedback.md` for the API allowlist, retention behavior, and synthetic-fixture workflow.
Maintainers can use `npm run report:feedback` to retrieve only thresholded, content-free
aggregate cells; the command cannot retrieve raw feedback rows.

## Running Checks

```bash
npm run test:analysis
npm run eval:heuristic
npm run bench:heuristic
npm run eval:v12-holdout
```

This validates corpus shape and split isolation, applies the locked gates, reports cross-input classification, median/p95 score deltas, and format-enriched factor agreement, checks factor sums and URL/domain regressions, and verifies AI evidence normalization with synthetic outputs.

`npm run eval:heuristic` emits an aggregate human-readable report across all
repository evaluation sets. Add `-- --format json --output
heuristic-evaluation.json` for a machine-readable artifact. The report records the
analysis version, a SHA-256 corpus revision, confusion matrices, both case and
scenario counts, and breakdowns by dataset, language, source, evidence completeness,
and attack category.

`npm run bench:heuristic` measures representative short, long, link-heavy, and
maximum-size normalized inputs. It measures the heuristic engine rather than API
transport, parsing, OCR, or browser capture. It is diagnostic and deliberately does
not enforce an absolute CI timing threshold.

See [the heuristic evaluation baseline](heuristic-evaluation.md) for the initial
`analysis-v8` results, interpretation limits, performance measurements, and the
comparison protocol for future scanner changes.

The current result also reports the evidence boundary introduced in `analysis-v9` for each
observation. See [evidence coverage](evidence-coverage.md) for its derivation,
classification rule, compatibility plan, and validation coverage.
