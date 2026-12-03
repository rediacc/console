---
title: Config Storage Keys and Recovery
description: Unlock keys, approval keys, the recovery kit, members and changing the organization key
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: en
---

# Keys and recovery

Each member opens the config with their own unlock keys and approves dangerous commands with an approval key. This page covers the key types, the recovery kit, member management and the organization key change. For setup, see [Config Storage](/en/docs/config-storage).

## Key types

| Role | Which passkeys | What it does |
|---|---|---|
| **Unlock key** | A passkey that produces a PRF secret | Opens the config |
| **Approval key** | Any passkey | Signs approvals for dangerous commands |
| **Recovery code** | `RC1-` code from the recovery kit | Opens the config when no passkey is at hand |

An organization that wants hardware-only unlock enables the **require passkey** policy, which allows only passkeys and recovery codes. Unlock keys are added and removed on the Config Storage page without re-encrypting anything.

## Passkey compatibility

| Provider | Unlock key | Approval key |
|---|:---:|:---:|
| YubiKey and other FIDO2 security keys | Yes | Yes |
| iCloud Keychain (macOS 15+, iOS 18+) | Yes | Yes |
| Google Password Manager | Yes | Yes |
| 1Password, Dashlane | Yes | Yes |
| Bitwarden extension | No | Yes |
| Windows Hello | No | Yes |

A desktop without a local PRF authenticator can use a phone: the browser shows a QR code and the phone approves the request. Hybrid PRF needs iOS 18.4+ or a current Android.

## Recovery kit

Every member receives a kit at enrollment with the store name, account email, the code, a QR of the code and recovery steps. A save check asks for the last 4 characters of the code or a scan of its QR before enrollment continues. Using the recovery code notifies every member of the store, and the member then keeps the code or replaces it.

## Safeguard against lockout

The server refuses to delete an unlock key, remove a member or accept a member leaving when that would leave fewer than two key holders and no recovery code. Machine secrets and agent grants do not count as key holders. If the last key holder loses every unlock key and the kit, the store cannot be recovered.

## Members

Manage members on **Config Storage → Members**.

1. **Add.** The new member creates a key pair in the browser, and an admin's unlocked browser seals the organization key to it.
2. **Verify.** The members page shows a short verification code per member, and the member sees the same code on their own key page. A match confirms the key is the member's own.
3. **Remove.** The member's keys and tokens are deleted at once. Two-factor authentication and re-authentication are required.

## Change the organization key

Use the Config Storage page or run:

```bash
rdc vault rotate-key
```

- The new key is sealed to every current member, who keep their unlock keys and recovery code.
- Every config, its history and its policy are re-encrypted.
- Removed members receive nothing.
- Machine secrets and agent grants end and must be issued again.

An organization can choose **re-invite after a key change** instead: the new key goes to the admin only, and every other member joins again through an invitation.

## Related

- [Config Storage](/en/docs/config-storage)
- [Security](/en/docs/config-storage-security)
- [Security Model](/en/docs/security-model)
