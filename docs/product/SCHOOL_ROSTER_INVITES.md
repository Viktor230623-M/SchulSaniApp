# School roster invitations

## Idea

The school supplies an approved list of school paramedics and their email addresses. An administrator imports or enters those addresses for that school. Each person receives an invitation tied to that school and can access only that school's account and data. This replaces asking the person to select a school and enter a school code during registration.

## Safe first use

1. The administrator reviews the roster and sends a single use invitation to each address. The invitation expires and can be revoked.
2. The recipient opens the invitation from their mailbox, confirming control of the listed address. They create their own sign in credential on their device. The administrator never sees or sends a password.
3. The device creates the recipient's encryption key pair and asks the recipient to set an encryption recovery secret. The private key and secret never go to the administrator or server in plaintext.
4. Access to existing encrypted school data is granted to the new public key by an authorized school administrator. The invitation alone does not decrypt existing records.

## Controls

Keep the school binding on the server, including during login and every data request. Require an approved role and allow roster removal to revoke sessions and future access. Show invitation status to administrators without displaying credentials or recovery secrets. Handle mistyped or unreachable addresses by revoking and reissuing the invitation, never by skipping address verification for a live school.

Internal test accounts with addresses that cannot receive email belong in a separate synthetic test school. Their credentials must be distributed through an authenticated channel and must not grant access to live school health data.
