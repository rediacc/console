/**
 * Local type shim for the Web Crypto ML-KEM surface. TypeScript's DOM lib does
 * not declare `encapsulateBits`, `decapsulateBits`, `encapsulateKey`,
 * `decapsulateKey`, `getPublicKey` or the static `SubtleCrypto.supports`, yet
 * Node 24.7+, workerd (with `webcrypto_modern_algorithms`) and current Chromium
 * ship them. Callers take `pqSubtle()` instead of casting `crypto.subtle`.
 */

export interface PqEncapsulatedBits {
  ciphertext: ArrayBuffer;
  sharedKey: ArrayBuffer;
}

export interface PqEncapsulatedKey {
  ciphertext: ArrayBuffer;
  sharedKey: CryptoKey;
}

type SharedKeyAlgorithm = AlgorithmIdentifier | HmacImportParams | AesKeyAlgorithm;

export interface PqSubtleCrypto extends SubtleCrypto {
  encapsulateBits(
    algorithm: AlgorithmIdentifier,
    encapsulationKey: CryptoKey
  ): Promise<PqEncapsulatedBits>;
  decapsulateBits(
    algorithm: AlgorithmIdentifier,
    decapsulationKey: CryptoKey,
    ciphertext: BufferSource
  ): Promise<ArrayBuffer>;
  encapsulateKey(
    algorithm: AlgorithmIdentifier,
    encapsulationKey: CryptoKey,
    sharedKeyAlgorithm: SharedKeyAlgorithm,
    extractable: boolean,
    keyUsages: KeyUsage[]
  ): Promise<PqEncapsulatedKey>;
  decapsulateKey(
    algorithm: AlgorithmIdentifier,
    decapsulationKey: CryptoKey,
    ciphertext: BufferSource,
    sharedKeyAlgorithm: SharedKeyAlgorithm,
    extractable: boolean,
    keyUsages: KeyUsage[]
  ): Promise<CryptoKey>;
  getPublicKey(key: CryptoKey, keyUsages: KeyUsage[]): Promise<CryptoKey>;
}

interface PqSubtleCryptoStatic {
  supports?: (operation: string, algorithm: AlgorithmIdentifier, length?: number) => boolean;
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
