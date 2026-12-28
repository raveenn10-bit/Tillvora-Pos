# Licence contract v1

Shared by the desktop (Rust) and the website (TypeScript). `test-vectors.json` is checked by both test suites. Its key is public test data and must never sign or verify a real licence.

## Envelope
```json
{ "format": "tillvora-license-v1", "key_id": "live-2027-a", "payload": "<base64url>", "signature": "<base64url>" }
```
The signature is Ed25519 over the exact payload bytes. The payload is canonical JSON: keys sorted, no spaces, integers only. A payload that is signed but not canonical is refused. base64url has no padding.

## Licence payload
`type` "license", `schema_version` 1, `product_id` "tillvora-pos", `license_id`, `activation_id`, `edition`, `features`, `max_major_version`, `updates_until` (or null), `issued_at`, `device_binding`, `environment` ("test" or "live").

`device_binding` = hex SHA-256 of `installation_id + "|" + device_public_key`. No hardware serial number, name or email is included.

## Activation
1. The desktop creates a random installation id and an Ed25519 device key. Windows DPAPI protects the private half.
2. It signs a request (`tillvora-activation-request-v1`): product, version, label, public key, installation id, nonce, time.
3. The website checks the signature, the age of the request, ownership and the number of computers, then returns a licence for that binding.

Online: `POST /api/activation/complete` with `{ token, request }`. The code from the customer's account lasts a limited time and is tied to the first computer that uses it. Offline: the same request as a file, uploaded in the account. A repeat for the same computer returns the same licence and uses no extra slot.

## Transfer
The customer asks, an administrator approves with a fresh authenticator code, the slot is released, and the new computer activates. The old computer keeps working offline: this contract cannot switch a computer off from a distance.

## Changing keys
Build the next desktop version with both public keys (`old:…,new:…`), then switch the website to the new private key. Remove the old public key only when no licence signed by it is still needed.

## Sandbox and live
Two key pairs exist: `sandbox-2026-a` and `live-2026-a`. The website picks the key from the order: paid in the sandbox, signed with the sandbox key. The program for sale contains only the live public key, so it refuses sandbox licences. The private keys were made inside Cloudflare Secrets and no copy exists elsewhere. If one is lost, make a new pair and ship a version that trusts both public keys; activated computers are not affected.

## What cannot be revoked
A licence on a computer without internet cannot be withdrawn. After a refund or misuse, the website stops new activations, downloads and computer changes for that licence. The activated computer keeps working until its program or licence file is removed by hand.
