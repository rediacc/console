// The current TOTP code of the seeded user, from the account server's TEST_MODE seam (GET /test/totp-code).
// Maestro runs this on the host, so API is the server's loopback address, not the emulator's view of it.
const res = http.get(API + '/account/api/v1/test/totp-code?email=' + encodeURIComponent(EMAIL));
if (!res.ok) throw new Error('totp-code answered ' + res.status + ': ' + res.body);
output.totp = json(res.body).code;
