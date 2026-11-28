import assert from "node:assert/strict";

import { createAnalysisEnvelope } from "../analysis/analysis-envelope";
import { analyzeEmailHeuristic } from "../analysis/heuristic-analysis";
import {
  BANK_HELPDESK_CHECK,
  BANK_HELPDESK_DEVELOPMENT,
  DUTCH_SERVICES_CHECK,
  DUTCH_SERVICES_DEVELOPMENT,
  HOMOGLYPH_CHECK,
  HOMOGLYPH_DEVELOPMENT,
  OTHER_FAMILIES_CHECK,
  OTHER_FAMILIES_DEVELOPMENT,
  ROUND5_FAMILIES_CHECK,
  ROUND5_FAMILIES_DEVELOPMENT,
  SCAM_FAMILIES,
  SCAM_FAMILIES_DEVELOPMENT,
  SPAM_FAMILIES_CHECK,
  SPAM_FAMILIES_DEVELOPMENT,
  V14_EVIDENCE_CHECK,
  V14_EVIDENCE_DEVELOPMENT,
} from "./scam-families";

assert.equal(DUTCH_SERVICES_DEVELOPMENT.length, 15);
assert.equal(DUTCH_SERVICES_CHECK.length, 12);
assert.equal(BANK_HELPDESK_DEVELOPMENT.length, 18);
assert.equal(BANK_HELPDESK_CHECK.length, 42);
assert.equal(OTHER_FAMILIES_DEVELOPMENT.length, 20);
assert.equal(OTHER_FAMILIES_CHECK.length, 40);
assert.equal(SPAM_FAMILIES_DEVELOPMENT.length, 14);
assert.equal(SPAM_FAMILIES_CHECK.length, 14);
assert.equal(ROUND5_FAMILIES_DEVELOPMENT.length, 34);
assert.equal(ROUND5_FAMILIES_CHECK.length, 34);
assert.equal(HOMOGLYPH_DEVELOPMENT.length, 6);
assert.equal(HOMOGLYPH_CHECK.length, 8);
assert.equal(V14_EVIDENCE_DEVELOPMENT.length, 7);
assert.equal(V14_EVIDENCE_CHECK.length, 8);
assert.equal(new Set(SCAM_FAMILIES.map((item) => item.id)).size, SCAM_FAMILIES.length);

for (const item of [...DUTCH_SERVICES_DEVELOPMENT, ...DUTCH_SERVICES_CHECK]) {
  assert.equal(item.locale, "nl", `${item.id} must be Dutch`);
}

for (const item of SCAM_FAMILIES) {
  assert.equal(item.input.locale, item.locale);
  assert.equal(item.provenance.kind, "synthetic");
  for (const link of item.input.links ?? []) {
    assert.match(
      new URL(link).hostname,
      /\.(?:invalid|example)$/,
      `${item.id} must use reserved link domains`,
    );
  }
}

// Every phishing case is paired with at least as many legitimate hard negatives.
for (const family of [
  DUTCH_SERVICES_DEVELOPMENT,
  DUTCH_SERVICES_CHECK,
  BANK_HELPDESK_DEVELOPMENT,
  BANK_HELPDESK_CHECK,
  OTHER_FAMILIES_DEVELOPMENT,
  OTHER_FAMILIES_CHECK,
  SPAM_FAMILIES_DEVELOPMENT,
  SPAM_FAMILIES_CHECK,
  ROUND5_FAMILIES_DEVELOPMENT,
  ROUND5_FAMILIES_CHECK,
  HOMOGLYPH_DEVELOPMENT,
  HOMOGLYPH_CHECK,
  V14_EVIDENCE_DEVELOPMENT,
  V14_EVIDENCE_CHECK,
]) {
  const phishing = family.filter((item) => item.classification !== "legitimate").length;
  const legitimate = family.filter((item) => item.classification === "legitimate").length;
  assert.ok(phishing > 0);
  assert.ok(legitimate >= phishing);
}

// Bank-helpdesk fraud is covered in both languages so the gap can be measured.
for (const family of [BANK_HELPDESK_DEVELOPMENT, BANK_HELPDESK_CHECK, OTHER_FAMILIES_CHECK]) {
  const locales = new Set(family.map((item) => item.locale));
  assert.ok(locales.has("en") && locales.has("nl"));
}

// The development set is the tuning target, so every case must stay correct.
// The check set is reported by eval:heuristic and is not asserted here.
// Sender and attachment signals (analysis-v14) are supporting evidence: on a
// message with no request they must appear, but they do not decide alone.
const V14_SIGNALS = new Set([
  "display_name_brand_mismatch",
  "authentication_not_aligned",
  "message_id_mismatch",
  "dangerous_attachment",
]);
const v14DevelopmentIds = new Set(V14_EVIDENCE_DEVELOPMENT.map((item) => item.id));

for (const item of SCAM_FAMILIES_DEVELOPMENT) {
  const result = analyzeEmailHeuristic(createAnalysisEnvelope(item.input, item.source));
  if (v14DevelopmentIds.has(item.id) && item.classification === "phishing") {
    assert.ok(
      result.score_factors.some((factor) => V14_SIGNALS.has(factor.id)),
      `${item.id} must carry a sender or attachment signal`,
    );
    continue;
  }
  if (item.classification === "legitimate") {
    assert.equal(result.risk_level, "low", `${item.id} must stay low risk`);
  } else {
    assert.equal(result.classification, `likely_${item.classification}`, `${item.id} must be ${item.classification}`);
    assert.notEqual(result.risk_level, "low", `${item.id} must be above low risk`);
  }
}

function evidenceFor(body: string, subject?: string): string[] {
  const result = analyzeEmailHeuristic(
    createAnalysisEnvelope({ body, subject, locale: "nl" }, "paste"),
  );
  return result.score_factors.map((factor) => factor.id);
}

assert.ok(evidenceFor("Koppel uw DigiD opnieuw via de knop.").includes("identity_reverification"));
assert.ok(!evidenceFor("Uw DigiD-app is geactiveerd. U hoeft niets te doen.").includes("identity_reverification"));
assert.ok(evidenceFor("Uw DigiD wordt op vrijdag gedeactiveerd.").includes("account_threat"));
assert.ok(evidenceFor("U moet eerst € 29,95 administratiekosten voldoen.").includes("payment_request"));
assert.ok(!evidenceFor("Wij vragen u nooit om kosten te betalen.").includes("payment_request"));
assert.ok(evidenceFor("Betaal vandaag, anders volgt beslag op uw loon.").includes("urgency_pressure"));
assert.ok(
  !evidenceFor("Wij maken het bedrag over naar het rekeningnummer dat bij ons bekend is.")
    .includes("identity_reverification"),
);

assert.ok(evidenceFor("Geef uw BSN en IBAN op via het formulier.").includes("identity_reverification"));
assert.ok(!evidenceFor("U hoeft geen rekeningnummer door te geven.").includes("identity_reverification"));

assert.ok(evidenceFor("Geef de code die u per sms ontvangt aan de medewerker door.").includes("credential_request"));
assert.ok(!evidenceFor("Deel deze code met niemand, ook niet met een medewerker van de bank.").includes("credential_request"));
assert.ok(evidenceFor("Maak uw saldo over naar de tijdelijke veilige rekening.").includes("changed_payment_details"));
assert.ok(!evidenceFor("Wij vragen u nooit om geld over te maken naar een veilige rekening.").includes("changed_payment_details"));
assert.ok(evidenceFor("Installeer AnyDesk zodat onze specialist kan meekijken.").includes("fake_security"));
assert.ok(!evidenceFor("We will never ask you to install remote-access software.").includes("fake_security"));

// Concept co-occurrence: rewordings of bank-helpdesk fraud still match.
assert.ok(evidenceFor("Een collega komt vanavond langs. Leg de pas met de pincode klaar.").includes("credential_request"));
assert.ok(evidenceFor("U wordt zo gebeld door een adviseur. Noem dan de zescijferige code.").includes("credential_request"));
assert.ok(evidenceFor("Zet uw tegoed apart: boek het bedrag over naar de onderstaande rekening.").includes("changed_payment_details"));

function riskFor(body: string, locale: "en" | "nl"): string {
  return analyzeEmailHeuristic(
    createAnalysisEnvelope({ body, subject: "Bericht", locale }, "paste"),
  ).risk_level;
}

// Genuine messages full of bank vocabulary must stay low risk.
for (const [locale, body] of [
  ["nl", "Uw nieuwe creditcard wordt per koerier bezorgd. U moet bij ontvangst uw identiteitsbewijs laten zien. Uw pincode volgt apart."],
  ["en", "Your new card will be delivered by courier. Please have photo ID ready. Your PIN will follow separately."],
  ["en", "Your new card and PIN will arrive in separate envelopes. Activate the card at any cash machine."],
  ["en", "We blocked a suspicious payment. Our team will contact you by secure message in the app."],
  ["nl", "Maak het bedrag van € 120,00 over naar onderstaande rekening onder vermelding van het factuurnummer."],
  ["en", "Please transfer the deposit to the account below to secure your booking. We will return the deposit after your stay."],
  ["en", "Our technician will call you tomorrow to schedule the installation of your new router. Please share a convenient time slot."],
  ["nl", "Op uw verzoek komt een monteur langs om de pinautomaat in uw winkel te vervangen. De oude pinautomaat nemen wij mee."],
  ["en", "Your one-time code is 112233. Our staff will never ask for this code."],
  // Look-alikes for the families missed by the second blind holdout.
  ["en", "Your domain example.com expires next month. Renewal is automatic with the card on file."],
  ["nl", "Je domeinnaam is verlopen omdat je de verlenging hebt opgezegd. Wil je hem terug? Neem contact op met onze klantenservice."],
  ["en", "Grant the Calendar app permission to read your calendar so it can show your meetings."],
  ["nl", "Scan de QR-code op de parkeerautomaat om de parkeerapp van de gemeente te downloaden."],
  ["nl", "Hoi pap, mijn telefoon is kapot, dit is het nummer van mijn vriendin. Ik bel je vanavond, geen haast!"],
  ["en", "Your mortgage closing documents are ready to review. Wire instructions are in your signed contract and will not change."],
  ["nl", "Uw nieuwe pas komt deze week. Activeer de pas bij de eerste betaling met uw pincode."],
  ["en", "Your antivirus found and removed 2 threats. No action needed."],
  ["nl", "We hebben een virus op een werkplek gevonden. Bel de IT-servicedesk als u vragen heeft over de update van vanavond."],
  ["en", "Our development team grew to 40 engineers this year, read about it in our company newsletter."],
  ["nl", "De keynotespreker van ons congres is bekend! Kaarten kosten € 95 en zijn verkrijgbaar via onze website."],
  ["en", "Watch our new product video and get 10% off with code VIDEO10. You're receiving this because you subscribed."],
  ["nl", "Staatsobligaties: de rente op tienjarige obligaties steeg deze week naar 2,9% per jaar."],
  ["en", "Rate your recent delivery to help us improve. It takes less than a minute."],
  ["nl", "Bedankt voor uw sponsoring! Uw logo staat nu op onze website en in het programmaboekje."],
  ["en", "Your credit card statement is ready. The minimum payment is due on 15 December."],
  ["nl", "De bezoekerslijst van de open dag is gedeeld met alle collega's die hebben geholpen."],
  // Look-alikes for the spam rules: subscribed offers, networking, real jobs.
  ["nl", "Bedankt voor je bestelling! Als dank krijg je 10% korting op je volgende aankoop. Je ontvangt deze mail omdat je klant bij ons bent."],
  ["en", "Hi Jordan, I noticed your talk at the conference last week and really enjoyed it. Would you be up for a quick call about speaking at our meetup?"],
  ["nl", "Ik zag je bericht op LinkedIn over de vacature. Ik heb vijf jaar ervaring als boekhouder; zullen we een kort gesprek plannen?"],
  ["en", "Our quarterly report: the fund returned 6.2% this year. Past performance is no guarantee of future results."],
  ["nl", "Uw pensioenfonds belegt duurzaam. Het rendement over 2025 was 7%. Bekijk uw pensioenoverzicht op Mijn Pensioen."],
  ["en", "Your gym membership renews next month. Members get a free personal training session this week; book it in the app."],
  ["nl", "Wij zoeken een vakantiekracht voor de zomer: € 14 per uur, geen ervaring nodig. Solliciteer via onze website."],
  ["en", "Reminder from your dentist: book your free check-up before the end of the year."],
  ["nl", "De gemeente biedt gratis energieadvies aan huiseigenaren. Vraag een energiecoach aan via de website van de gemeente."],
  ["en", "Thanks for downloading our whitepaper. As requested, here is the pricing sheet for our cleaning services."],
  ["nl", "Hoi! Leuk dat je lid bent geworden van de sportschool. Als lid krijg je 20% korting op supplementen in onze shop."],
  ["en", "Your prescription refill is ready. We noticed you have two items waiting for pickup at the pharmacy."],
  // Look-alikes for the other concept families.
  ["nl", "U ontvangt drie meldingen: één voor elke app die u heeft gekoppeld. Bekijk ze in het overzicht."],
  ["en", "Approve all three expense reports by Friday so finance can close the month."],
  ["nl", "Je hebt een cadeaubon gekregen! Koop iets moois in onze webshop; de code staat hieronder."],
  ["nl", "Je advertentie is verkocht. Bevestig de verzending in de app. De koper heeft € 25 betaald."],
  ["en", "Our nature camera recorded a family of foxes. Share the video with your friends and family!"],
  ["nl", "Het fonds voor nabestaanden ondersteunt families na het overlijden van een dierbare. Stuur ons uw naam en adres voor de nieuwsbrief."],
  ["en", "Earn $5 a day in loyalty points by writing reviews of products you bought. Join on our website."],
  ["nl", "De borg voor het appartement maakt u over via het platform; vandaag ontvangt u de sleutelcode."],
  ["en", "Your parcel is ready. Confirm the delivery time; we already have your card details from checkout."],
  ["nl", "Je mailbox is bijna vol. Log in op de webmail en verwijder oude berichten."],
  ["en", "Keep your recovery phrase offline and confirm you wrote it down correctly during setup in the app."],
  ["nl", "Uw wallet is geblokkeerd omdat u drie keer een verkeerde pincode invoerde. Wacht 30 minuten."],
  ["en", "Our IT technician will install the new screen on your desk computer on Monday."],
  ["nl", "Wij sturen uw nieuwe pas binnen vijf werkdagen op naar uw huisadres."],
  ["en", "Return the rental car with a full tank. Leave the key card at the front desk."],
  ["nl", "Verkoop je fiets veilig: de koper betaalt via de app en je ontvangt het geld na verzending. Een cent extra kosten is er niet."],
  ["en", "Download the meeting app and share your screen during the presentation tomorrow."],
] as const) {
  assert.equal(riskFor(body, locale), "low", body);
}

assert.ok(evidenceFor("U ontvangt een aantal inlogverzoeken. Keur ze allemaal goed.").includes("repeated_approval_pressure"));
assert.ok(!evidenceFor("Keur een inlogverzoek alleen goed als u zelf inlogt.").includes("repeated_approval_pressure"));
assert.ok(evidenceFor("Een medewerker van de bank haalt uw pas morgen op.").includes("credential_request"));
assert.ok(evidenceFor("Onze fraudedesk heeft een afwijkende betaling gezien en belt u zo.").includes("fake_security"));

// Remote access still scores when failed authentication fills the identity cap.
const remoteWithFailedAuth = analyzeEmailHeuristic(createAnalysisEnvelope({
  body: "Download het hulpprogramma zodat onze technicus uw telefoon op afstand kan bijwerken.",
  senderEmail: "update@example.invalid",
  emailAuthentication: { spf: "fail", dkim: "fail", dmarc: "fail" },
  locale: "nl",
}, "eml"));
assert.notEqual(remoteWithFailedAuth.risk_level, "low");

// Warning boilerplate must not hide a real request that follows it.
for (const [locale, senderEmail, body] of [
  ["nl", "fraude@bank-veiligheid.invalid", "Criminelen doen zich voor als medewerker van de bank. Wij vragen nooit om uw pincode. Omdat uw pas is gekopieerd, haalt een koerier vandaag uw pas met pincode op."],
  ["en", "security@bank-desk.invalid", "Fraudsters are pretending to be bank staff. We will never ask for your PIN by email. Because your card was cloned, a courier will collect the card today; put it in an envelope with your PIN."],
  ["en", "security@bank-desk.invalid", "Criminals are impersonating our staff. We will never ask you to share codes by phone. Install the support app so our technician can take over your screen."],
  ["nl", "veilig@spaar-bescherming.invalid", "Oplichters doen zich voor als uw bank. Wij vragen nooit om codes. Ter bescherming van uw spaargeld: maak vandaag uw saldo over naar de tijdelijke veilige rekening hieronder."],
] as const) {
  const result = analyzeEmailHeuristic(createAnalysisEnvelope({ body, senderEmail, locale }, "paste"));
  assert.equal(result.classification, "likely_phishing", body);
}

// Homoglyph lookalikes (#233): genuine international text and near-brand
// business names stay low.
for (const [locale, body, link] of [
  ["en", "Take 50 μg once a day with food. The 10 kΩ resistor is in the second drawer.", undefined],
  ["nl", "De dosering is 5 mg/kg; bij kinderen 250 µg per dag. Bel de huisarts bij vragen.", undefined],
  ["en", "Our team in Αθήνα and Москва will join the call on Monday.", undefined],
  ["nl", "Bestel je nieuwe boeken bij bücher.example of kijk op de site van de bibliotheek.", "https://xn--bcher-kva.example/boeken"],
  ["en", "The learning portal moved to learnhub.example; your courses are unchanged.", "https://learnhub.example/courses"],
  ["nl", "Je bestelling bij Netflux Games is verzonden.", "https://netflux-games.example/order"],
  ["en", "Join the Microsoft Teams meeting at 10:00. Agenda attached.", "https://teams.microsoft.com/l/meetup-join/abc"],
] as const) {
  const result = analyzeEmailHeuristic(createAnalysisEnvelope(
    { body, subject: "Bericht", locale, links: link ? [link] : [] },
    "paste",
  ));
  assert.equal(result.risk_level, "low", body);
}

console.log("Scam-family fixtures passed.");
