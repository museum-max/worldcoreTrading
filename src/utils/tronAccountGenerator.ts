import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { isValidTronAddress, tronHexToBase58 } from './tronWallet.ts';

export interface GeneratedTronKeypairAccount {
  address: {
    base58: string;
    hex: string;
  };
  publicKey: string;
  privateKey: string;
  createdAt: string;
}

function bytesToHex(bytes: Uint8Array, uppercase = false): string {
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return uppercase ? hex.toUpperCase() : hex;
}

export function maskTronHexSecret(hex: string): string {
  if (!hex || hex.length <= 16) return hex || '';
  return `${hex.slice(0, 8)}...${hex.slice(-8)}`;
}

/**
 * Generates a TRON account keypair locally in-memory using secp256k1 + Keccak-256 + Base58Check,
 * matching `tronWeb.createAccount()` output format (`address.base58`, `address.hex`, `privateKey`, `publicKey`).
 *
 * Security: Runs strictly in ephemeral client memory. Private keys are NEVER saved to Firestore,
 * localStorage, or transmitted to any backend server.
 */
export function createTronAccountFromPrivateKeyBytes(
  privateKeyBytes: Uint8Array
): GeneratedTronKeypairAccount {
  if (privateKeyBytes.length !== 32) {
    throw new Error('TRON private key must be 32 bytes (64 hex chars).');
  }

  // Uncompressed 65-byte secp256k1 public key (0x04 || X || Y -> 130 hex chars)
  const uncompressedPub = secp256k1.getPublicKey(privateKeyBytes, false);
  // Keccak-256 over the 64-byte X||Y coordinates, taking the trailing 20 bytes
  const digest = keccak_256(uncompressedPub.slice(1));
  const address20 = digest.slice(-20);
  const hexUpper = `41${bytesToHex(address20, true)}`;
  const base58 = tronHexToBase58(hexUpper);

  if (!base58 || !isValidTronAddress(base58)) {
    throw new Error('Failed to encode generated TRON Base58Check address.');
  }

  return {
    address: {
      base58,
      hex: hexUpper,
    },
    publicKey: bytesToHex(uncompressedPub, true),
    privateKey: bytesToHex(privateKeyBytes, false),
    createdAt: new Date().toISOString(),
  };
}

export function createTronAccount(): GeneratedTronKeypairAccount {
  const privBytes = secp256k1.utils.randomSecretKey();
  return createTronAccountFromPrivateKeyBytes(privBytes);
}
