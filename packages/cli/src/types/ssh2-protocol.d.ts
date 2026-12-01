/**
 * The two ssh2 internals remote/ssh/certAuth.ts reaches: the Protocol class whose `authPK` it wraps, and the
 * `sendPacket` helper the wrapper sends the signed request through. ssh2 ships no exports map, so
 * these deep paths resolve, and the CLI bundle (bundle.mjs) inlines them like the rest of ssh2.
 */
declare module 'ssh2/lib/protocol/Protocol.js' {
  const Protocol: {
    prototype: {
      authPK(username: string, pubKey: unknown, keyAlgo?: unknown, cbSign?: unknown): void;
    };
  };
  export default Protocol;
}

declare module 'ssh2/lib/protocol/utils.js' {
  const utils: {
    sendPacket(proto: unknown, packet: Buffer, bypass?: boolean): boolean;
  };
  export default utils;
}
