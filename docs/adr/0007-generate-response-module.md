---
status: accepted
date: 2026-12-06
---

# One module writes and reads the generate response

`lib/generate-response.ts` owns the `/api/generate` response in both directions, for the credit path and the Guest design. `responseFor(outcome)` turns what the server decided into a `Response`. `readDesignAnswer(response)` turns that `Response` back into the `DesignAnswer` the generate tool shows. The route and `designForGuest` keep only the order of steps and never build a `Response` themselves. Every body now carries a `code` that names the answer, and the browser reads that `code` instead of guessing from the status.

## Why

Before this, "your Credits came back" was written in the route as "500 with `success: false`" and read in `lib/design-request.ts` as "status 500 or more and `success === false`". The Guest design wrote the same pair by hand for "your free design was not used". Each answer was spelled twice, in two files, with nothing that checked the two spellings agreed. A new answer, or a changed field on one side, could break the other side with every test still green. The decoder also read every 400 as "photo rejected", but the server never looks at the photo: the only 400s are Zod failures on the request, such as an unknown room type from a stale tab, an empty photo or a note that is too long.

## Decisions inside this one

- **A plain pair of functions, not a Zod codec.** Both were prototyped on 14 sample outcomes that cover all 12 outcome kinds, and on 3 responses the route does not write (an HTML 502 from the gateway, an old body with no `code`, an unknown `code`). They gave the same `DesignAnswer` in every case. The codec cost more and promised something false:
  - `decode(encode(outcome))` did not give back the outcome for 2 of the 14. A failed design given back without a message comes back with the default message, and "not charged" comes back as "failed". The response leaves out on purpose what the browser does not need, so a codec's round-trip promise does not hold here.
  - The codec's output type needed a member the server never sends (`timed-out`, for a gateway 502), and `encode` had to throw for it.
  - `decode` had to invent server-only fields (`remaining`, the reason Turnstile failed) and still needed a second step to reach a `DesignAnswer`.
  - `encode` checked the server's own outcome again at runtime on every response.
  - Both versions shared the same writing switch. On top of it, the codec took about 91 lines, and the reading function about 53.
- **Keep every status and field, and only add `code`.** A tab opened before the deploy keeps running the old decoder, which reads the status and `success`. So a credit Refund still answers 500 with `success: false`, a Turnstile failure still answers 403, and so on. `tests/lib/__fixtures__/classify-before-0007.ts` is a frozen copy of that old decoder. `tests/lib/generate-response.test.ts` checks that every response from `responseFor` gives the same answer there as before.
- **The `code` is the `DesignAnswer` kind.** The browser maps it one to one. "Not charged" sends `failed`, because the browser shows it like any other failure. A failed Guest design sends `failed-refunded`, and the tool already says "your free design was not used" to a guest.
- **A 400 is read as invalid input, not as a rejected photo.** `photo-rejected` leaves the `DesignAnswer` union and `invalid-input` takes its place. The message stays the browser's own, in `components/generate/tool-messages.tsx`, and no server text is shown. Its wording is put together from lines the tool already uses: "no design was made" and "you were not charged" (or "your free design was not used" for a guest), then "Reload the page", which the Turnstile message also starts with, because a reload fetches the current room types and styles.
- **A body with no valid `code` reads as `timed-out` for 408, 502, 503 and 504, as `too-many` for 429, and as `failed` for anything else.** Those bodies come from the gateway or the platform, not from this code, such as a Cloudflare rate-limit page. A network error before any response stays `offline`, read in `requestDesign`.

## Considered options

- **Zod codec (`z.codec`) for the response:** rejected for the reasons in the first decision, all seen in the prototype.
- **Keep the decoder in `lib/design-request.ts` and only add `code` on the server:** rejected. The two directions would still live in two files with nothing tying them together.
- **New status codes, such as 200 for every answer the route writes, or 409 for a used guest design:** rejected. A tab opened before the deploy would read them wrong, for example a Refund as a plain failure.
- **Drop `success` and the `error` strings now:** rejected for the same reason. They cost a few bytes and keep old tabs right.
- **Show the server's `error` text in the tool:** rejected. The text is written for logs, and the tool's messages are written for people.
- **Keep the 400 message as "photo not accepted":** rejected. It is false: the server never rejects a photo, and the user would try another photo that fails the same way.
- **Read a body with no `code` the old way, by status:** rejected, except for the gateway statuses and 429, which a platform page can send. After the deploy, nothing the route writes lacks a `code`, so the other old rules would only keep dead branches. A 401 with no `code` now reads as `failed`. `proxy.ts` lets `/api/*` through, so no such 401 is sent.

## Reopening

- **No tab from before this deploy can still be open** (every client has loaded a build with `readDesignAnswer`): `success`, the `error` strings and the status choices can then change freely, and the frozen decoder test can go.
- **The server starts to check the photo itself** (for example a size or content check that answers 400): add a separate outcome and `code` for it, and give it its own message.
- **Another client reads `/api/generate`** (a mobile app or a public API): the `code` values become a public contract and need a version.
- **The route's catch for a body that is not JSON** still answers 500 `failed`. If that should read as `invalid-input`, change it in the route and add a case here.
