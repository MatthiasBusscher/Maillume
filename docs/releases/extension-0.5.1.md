# Chrome extension `0.5.1`

Extension `0.5.1` accepts `analysis-v14` and sends one more field.

- The panel accepts `analysis-v6` through `analysis-v14` results and advertises `analysis-v14` in the `x-maillume-analysis-versions` header.
- When Gmail or Outlook shows a sender display name next to the address, the extension sends it as `senderName`, so the server can detect a display name that claims a known brand the sender address does not belong to. The name is not shown as a separate review field; editing the sender field or clearing the message drops it. Required permissions are unchanged, so Chrome does not disable the extension on update.

## Release order

Publish this version to the Chrome Web Store and let Chrome update installed copies **before** deploying an `analysis-v14` server. The server returns `426` to any extension whose advertised analysis versions do not include its own version, so installed `0.5.0` copies cannot analyze against an `analysis-v14` server until Chrome updates them.

`0.5.1` accepts `analysis-v13` results, but it also sends the new `senderName` field. An `analysis-v13` server only works with it once it accepts that field (#280); before that fix, a v13 server rejects requests that include a display name with `400 Request contains unsupported fields`. The order is therefore: deploy the `senderName` acceptance on `analysis-v13`, publish `0.5.1`, then deploy `analysis-v14`.

The upload artifact must be built from the final source revision and must have the same `0.5.1` version in `manifest.json`, generated compatibility metadata, and release metadata.
