/**
 * The fixed turn-token vector the Go twin (PLAN-machine-access-approvals MA2) checks against: seed
 * bytes 0x01..0x20, org `org-1`, generation 3, fingerprint `SHA256:A...A`, argv
 * `renet repo up --name mail`, holder = signer, issuedAt 1800000000, nonce 0xab x16. Cross-checked
 * on 2026-12-10 with an independent Python decoder and the `cryptography` Ed25519 signer.
 */
export const PUBLIC_KEY_FOR_VECTOR = 'ebVWLo/mVPlAeLES6KmLp5AfhTrmlb7X4OORC60ElmQ=';
export const TURN_TOKEN_VECTOR =
  '{"v":1,"body":"AAAAD3JlZGlhY2MtdHVybi12MQAAAAVvcmctMQAAAAAAAAADAAAAIHm1Vi6P5lT5QHixEuipi6eQH4U65pW+1+DjkQutBJZkAAAAMlNIQTI1NjpBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBAAAAIJBq5h5Daxp/7+pk3XKxeKMuIVs4quDHbt/IPLoqLMu/AAAAIHm1Vi6P5lT5QHixEuipi6eQH4U65pW+1+DjkQutBJZkAAAAAGtJ0gAAAAAAa0nSeAAAABCrq6urq6urq6urq6urq6ur","signature":"GKtf8Yr/Ep8yO0cptwR8dV65/WaW6DtCf+uy+K8GOQ9poiOpySwns2EQ8D3gCOa/K5Sv7a8U0WLu4jMlnufsDQ=="}';
