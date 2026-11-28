# Maillume Roadmap

This is the living roadmap. GitHub [issues](https://github.com/MatthiasBusscher/Maillume/issues) and pull requests hold the details and status; this page explains the order and the reasoning. The launch-era roadmap is kept as history in [releases/roadmap-launch-history.md](releases/roadmap-launch-history.md).

## Product boundary

Maillume is a free hobby and portfolio project ([#148](https://github.com/MatthiasBusscher/Maillume/issues/148)):

- The web scanner, the Chrome extension, and `/api/v1/analyze` are free and anonymous. There are no accounts, API keys, paid plans, or team features.
- Scanning is heuristic-only. No message content is sent to an AI provider by default, and scan content is not retained.
- Self-hosters can still enable their own AI provider (`ANALYSIS_MODE=ai`); see [cost-controls.md](cost-controls.md).

Any change to this boundary needs its own decision record.

## Now: detection quality

Detection quality is the main priority. Every detection change is measured against synthetic fixtures with paired legitimate hard negatives, and a release decision needs a fresh holdout written without reading the detector (see [evaluation.md](evaluation.md)).

| Work | Issue | Status |
| --- | --- | --- |
| Dutch government and service scam lexicons | [#250](https://github.com/MatthiasBusscher/Maillume/issues/250) | In review together with broader concept-based scam and spam rules ([#276](https://github.com/MatthiasBusscher/Maillume/pull/276)) |
| Homoglyph and Unicode-confusable lookalikes | [#233](https://github.com/MatthiasBusscher/Maillume/issues/233) | Implemented on a follow-up branch |
| Dutch statistical model | [#232](https://github.com/MatthiasBusscher/Maillume/issues/232) | Blocked on a licensed Dutch training corpus; [training-data.md](training-data.md) approves only the English MeAJOR v2 deposit |

Rules raise coverage of known scam families, but blind holdouts keep finding new families, and Dutch spam is the weakest area. Reaching the release gates on unseen mail needs a layer that generalises, such as the Dutch statistical model or the on-device AI factor below.

## Next: sender and attachment evidence

These need new input fields or evidence types, so they change the public contract and the analysis version, and the extension and OpenAPI artifacts move with them. They are best shipped together as one version:

- Display-name spoofing evidence ([#235](https://github.com/MatthiasBusscher/Maillume/issues/235)).
- `.eml` Message-ID domain and computed DMARC alignment ([#231](https://github.com/MatthiasBusscher/Maillume/issues/231)).
- Disk-image containers and remote-template attachments ([#234](https://github.com/MatthiasBusscher/Maillume/issues/234)).

## Releases and project hygiene

- Regular tagged releases with changelogs ([#255](https://github.com/MatthiasBusscher/Maillume/issues/255)). Production images are already built per commit; tags and release notes would add readable milestones, including detection before/after numbers.
- Contributor onboarding: apply the existing `good first issue` and `help wanted` labels ([#256](https://github.com/MatthiasBusscher/Maillume/issues/256)).
- GitHub Discussions categories and a pinned welcome post ([#257](https://github.com/MatthiasBusscher/Maillume/issues/257)).

## Growth

- Chrome Web Store listing: clearer value proposition and screenshots of the real result view with synthetic data ([#264](https://github.com/MatthiasBusscher/Maillume/issues/264)).
- A FAQ and a short demo GIF on synthetic data in the README ([#260](https://github.com/MatthiasBusscher/Maillume/issues/260)). The same screenshots and GIF serve both.

## Evaluations

Each of these starts with a written evaluation or decision record before any code:

- Optional on-device AI factor in the Chrome extension via the built-in Prompt API ([#251](https://github.com/MatthiasBusscher/Maillume/issues/251)). No server cost and no content leaves the device, but it only works in Chrome on supported hardware.
- Opt-in DNS-over-HTTPS and RDAP domain signals such as domain age ([#252](https://github.com/MatthiasBusscher/Maillume/issues/252)). Opt-in because it sends domain names to a third party.
- Safe Browsing's update-based hash-prefix protocol ([#230](https://github.com/MatthiasBusscher/Maillume/issues/230)). To be weighed against the local OpenPhish and URLhaus blocklist feeds already in use ([blocklist-feeds.md](blocklist-feeds.md)).
- A self-hosted CPU inference mode with a small quantized model ([#253](https://github.com/MatthiasBusscher/Maillume/issues/253)). More realistic as a self-hoster option than for the official deployment.

## Deliberately not now

- French, German, and Spanish ([#266](https://github.com/MatthiasBusscher/Maillume/issues/266)): Dutch detection should reach parity with English first.
- Turnstile on public forms ([#262](https://github.com/MatthiasBusscher/Maillume/issues/262)): deferred until measured abuse shows rate limits are not enough ([deployment.md](deployment.md)).
