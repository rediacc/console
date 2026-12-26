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
| **Recovery code** | `RC1-` code from the recovery kit | Opens the config when no unlock key is at hand |

An organization can turn on **Require passkeys** on the Vault page. Members then unlock with a passkey, and the recovery code is the only other way. Unlock keys are added and removed on the Vault page without re-encrypting anything.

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

Manage members on the **Vault members** page of the portal.

1. **Add.** The new member creates a key pair in the browser, and an admin's unlocked browser seals the organization key to it.
2. **Verify.** Before the key is shared, the member reads the code from their own screen, over a call or in person, and the admin types it. The admin then reads out the vault code, and the member types it before opening the key. The portal shows both codes on the page of the unlock methods.
3. **Remove.** The member's keys and tokens are deleted at once. Two-factor authentication and re-authentication are required.

## Change the organization key

Use the Vault page or run:

```bash
rdc vault rotate-key
```

- The new key goes to every member whose code the admin typed. Each of them types the vault code, read out by the admin, at the next unlock. Everyone else is invited again.
- An admin who unlocks with a passkey saves a new recovery kit first. The old one works until the change is done.
- Every config, its history and its policy are re-encrypted.
- Removed members receive nothing.
- Machine secrets and agent grants end and must be issued again.

An organization can choose **Re-invite after key change** instead: the new key goes to the admin only, and every other member joins again through an invitation.

## Related

- [Config Storage](/en/docs/config-storage)
- [Security](/en/docs/config-storage-security)
- [Security Model](/en/docs/security-model)
