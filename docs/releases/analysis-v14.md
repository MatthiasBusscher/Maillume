# `analysis-v14`

`analysis-v14` adds sender and attachment evidence. It changes the public request contract, so the version moves from `analysis-v13`.

## Contract changes

- New optional request field `senderName` (at most 160 characters): the display name shown next to the sender address. A pasted `Name <address>` in `senderEmail` also supplies it.
- `emailAuthentication` accepts `messageIdMismatch` (boolean) and `dmarcAlignment` (`aligned` or `misaligned`). Both are computed locally from `.eml` headers; header text is still never sent.
- `attachmentRiskTypes` accepts `disk_image` (`.iso`, `.img`, `.vhd`, `.vhdx` and matching media types), and `maxItems` rises from 3 to 4.
- The supported extension analysis versions include `analysis-v14`; the current extension version is `0.5.1`.

## Evidence

| Evidence | Family | Points | When |
| --- | --- | --- | --- |
| `display_name_brand_mismatch` | identity | 25 | The display name claims a brand from the brand list (read through lookalike letters) and the sender's registrable domain is not one of that brand's domains. |
| `authentication_not_aligned` | identity | 20 | SPF or DKIM passed for a domain that does not align with the sender, and DMARC did not pass. |
| `message_id_mismatch` | identity | 4 | The Message-ID domain differs from the sender and neither alignment nor DMARC confirms the sender. Mailing services often use their own Message-ID domain, so this is only a caution. |

`disk_image` attachments add the existing `dangerous_attachment` evidence. All new evidence is derived from structured input, so an AI provider cannot author it. A new attack chain, `spoofed_sender_request`, treats a display-name mismatch or misaligned authentication combined with a request or pressure in the content as decisive (minimum score 40). On their own these signals are supporting evidence, consistent with lookalike senders and dangerous attachments.

The brand list gained common regional and mail domains (for example `amazon.nl`, `microsoftonline.com`, `facebookmail.com`), so genuine brand mail from those domains is not treated as spoofed. Remote-template detection inside Office attachments was not added: attachment contents are not parsed, only names and media types.

## Release order

Steps 1 and 2 are done: #280 and #281 are deployed on `analysis-v13`, and `0.5.1` is live.

1. Deploy an `analysis-v13` server that accepts `senderName` (#280). Without it, `analysis-v13` rejects `0.5.1` requests that carry a display name.
2. Publish extension `0.5.1` to the Chrome Web Store and let Chrome update installed copies.
3. Deploy the `analysis-v14` server.

Deploying the server first makes every installed `0.5.0` extension receive `426` until it updates. The runtime audit and public deployment verification now expect `analysis-v14`.

### Extension releases and the deploy check

The deploy workflow's "Verify compatible Chrome extension is live" step requires the version the Chrome Web Store serves to equal `integrations/browser-extension/manifest.json` on `main`. For future extension releases, merge the extension version to `main` first, then publish it and deploy. Publishing a newer version while `main` still declares the old one blocks every deploy until `main` catches up, as happened with `0.5.1` (#281).
