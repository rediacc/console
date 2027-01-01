/**
 * Local type shim for the Web Crypto ML-KEM surface. TypeScript's DOM lib does
 * not declare `encapsulateBits`, `decapsulateBits`, `encapsulateKey`,
 * `decapsulateKey`, `getPublicKey` or the static `SubtleCrypto.supports`, yet
 * Node 24.7+, workerd (with `webcrypto_modern_algorithms`) and current Chromium
 * ship them. Callers take `pqSubtle()` instead of casting `crypto.subtle`.
 *
 * The argument types are declared here, not taken from the DOM lib: this file is
 * compiled under projects that load the DOM lib and under the Workers project
 * (ES2022 plus @cloudflare/workers-types, which declares none of
 * `AlgorithmIdentifier`, `HmacImportParams`, `AesKeyAlgorithm` or `KeyUsage`).
 */

export interface PqEncapsulatedBits {
  ciphertext: ArrayBuffer;
  sharedKey: ArrayBuffer;
}

export interface PqEncapsulatedKey {
  ciphertext: ArrayBuffer;
  sharedKey: CryptoKey;
}

/** An algorithm argument: its name, or an object carrying one. */
type PqAlgorithm = string | { name: string };

/** A key usage name: the standard WebCrypto usages plus the four ML-KEM ones the DOM `KeyUsage` union lacks. Declared here so a misspelling fails to compile without the DOM lib. */
export type PqKeyUsage =
  | 'encrypt'
  | 'decrypt'
  | 'sign'
  | 'verify'
  | 'deriveKey'
  | 'deriveBits'
  | 'wrapKey'
  | 'unwrapKey'
  | 'encapsulateKey'
  | 'decapsulateKey'
  | 'encapsulateBits'
  | 'decapsulateBits';

/** The algorithm of the key an encapsulation yields: a name, or an HMAC or AES parameter object. */
type SharedKeyAlgorithm = PqAlgorithm | { name: string; hash?: PqAlgorithm; length?: number };

export interface PqSubtleCrypto extends SubtleCrypto {
  encapsulateBits(algorithm: PqAlgorithm, encapsulationKey: CryptoKey): Promise<PqEncapsulatedBits>;
  decapsulateBits(
    algorithm: PqAlgorithm,
    decapsulationKey: CryptoKey,
    ciphertext: BufferSource
  ): Promise<ArrayBuffer>;
  encapsulateKey(
    algorithm: PqAlgorithm,
    encapsulationKey: CryptoKey,
    sharedKeyAlgorithm: SharedKeyAlgorithm,
    extractable: boolean,
    keyUsages: PqKeyUsage[]
  ): Promise<PqEncapsulatedKey>;
  decapsulateKey(
    algorithm: PqAlgorithm,
    decapsulationKey: CryptoKey,
    ciphertext: BufferSource,
    sharedKeyAlgorithm: SharedKeyAlgorithm,
    extractable: boolean,
    keyUsages: PqKeyUsage[]
  ): Promise<CryptoKey>;
  getPublicKey(key: CryptoKey, keyUsages: PqKeyUsage[]): Promise<CryptoKey>;
}

interface PqSubtleCryptoStatic {
  supports?: (operation: string, algorithm: PqAlgorithm, length?: number) => boolean;
}

/** The runtime `crypto.subtle`, typed with the ML-KEM methods. */
export function pqSubtle(): PqSubtleCrypto {
  return crypto.subtle as PqSubtleCrypto;
}

/** True when the runtime reports `SubtleCrypto.supports` for the algorithm's key generation. */
export function supportsPq(algorithm: string): boolean {
  const supports = (SubtleCrypto as unknown as PqSubtleCryptoStatic).supports;
  if (typeof supports !== 'function') return false;
  try {
    return supports.call(SubtleCrypto, 'generateKey', algorithm) === true;
  } catch {
    return false;
  }
}
