import QRCode from 'qrcode';
import { TronNetworkId, detectTronNetworkFromHost } from '../config/tronNetwork.ts';

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BASE58_MAP: Record<string, number> = Object.fromEntries(
  BASE58_ALPHABET.split('').map((ch, idx) => [ch, idx])
);

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256Bytes(input: Uint8Array): Uint8Array {
  const bitLen = input.length * 8;
  const paddedLen = Math.ceil((input.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(input);
  padded[input.length] = 0x80;

  const view = new DataView(padded.buffer);
  const hiBits = Math.floor(bitLen / 0x100000000);
  const loBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, hiBits, false);
  view.setUint32(paddedLen - 4, loBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

function decodeBase58(str: string): Uint8Array | null {
  if (!str) return null;
  const bytes: number[] = [0];
  for (let i = 0; i < str.length; i++) {
    const val = BASE58_MAP[str[i]];
    if (val === undefined) return null;
    let carry = val;
    for (let j = 0; j < bytes.length; j++) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (let i = 0; i < str.length && str[i] === '1'; i++) {
    bytes.push(0);
  }
  return new Uint8Array(bytes.reverse());
}

function encodeBase58(bytes: Uint8Array): string {
  const digits: number[] = [0];
  for (let i = 0; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let res = '';
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) {
    res += '1';
  }
  for (let i = digits.length - 1; i >= 0; i--) {
    res += BASE58_ALPHABET[digits[i]];
  }
  return res;
}

export function isValidTronAddress(address: string): boolean {
  const trimmed = (address || '').trim();
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(trimmed)) {
    return false;
  }
  const decoded = decodeBase58(trimmed);
  if (!decoded || decoded.length !== 25 || decoded[0] !== 0x41) {
    return false;
  }
  const payload = decoded.slice(0, 21);
  const checksum = decoded.slice(21, 25);
  const hash = sha256Bytes(sha256Bytes(payload));
  return (
    hash[0] === checksum[0] &&
    hash[1] === checksum[1] &&
    hash[2] === checksum[2] &&
    hash[3] === checksum[3]
  );
}

export function tronBase58ToHex(address: string): string | null {
  if (!isValidTronAddress(address)) return null;
  const decoded = decodeBase58(address.trim());
  if (!decoded) return null;
  return Array.from(decoded.slice(0, 21))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function tronHexToBase58(hexAddress: string): string | null {
  const clean = (hexAddress || '').trim().replace(/^0x/i, '').toLowerCase();
  const normalized = clean.length === 40 ? `41${clean}` : clean;
  if (!/^41[0-9a-f]{40}$/.test(normalized)) return null;
  const payload = new Uint8Array(21);
  for (let i = 0; i < 21; i++) {
    payload[i] = parseInt(normalized.slice(i * 2, i * 2 + 2), 16);
  }
  const hash = sha256Bytes(sha256Bytes(payload));
  const full = new Uint8Array(25);
  full.set(payload, 0);
  full.set(hash.slice(0, 4), 21);
  return encodeBase58(full);
}

export function tronAddressToAbiParam(address: string): string | null {
  const hex = tronBase58ToHex(address);
  if (!hex || hex.length !== 42) return null;
  // Strip leading 0x41 TRON prefix and left-pad 20-byte address to 32 bytes (64 hex chars)
  return hex.slice(2).padStart(64, '0');
}

/** TronWeb-compatible uppercase hex converter (mirrors tronWeb.address.toHex) */
export function tronAddressToHex(address: string): string | null {
  const hex = tronBase58ToHex(address);
  return hex ? hex.toUpperCase() : null;
}

/** TronWeb-compatible Base58Check converter (mirrors tronWeb.address.fromHex) */
export function tronAddressFromHex(hexAddress: string): string | null {
  return tronHexToBase58(hexAddress);
}

/** Accepts either Base58Check (T...) or TVM hex (41... / 0x41...) and returns both formats */
export function normalizeTronAddress(input: string): {
  base58: string;
  hexUpper: string;
  hexLower: string;
  evmHex: string;
  inputFormat: 'base58' | 'hex';
} | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;

  if (isValidTronAddress(trimmed)) {
    const hexLower = tronBase58ToHex(trimmed)!;
    return {
      base58: trimmed,
      hexUpper: hexLower.toUpperCase(),
      hexLower,
      evmHex: `0x${hexLower.slice(2)}`,
      inputFormat: 'base58',
    };
  }

  const cleanHex = trimmed.replace(/^0x/i, '').toLowerCase();
  if (/^41[0-9a-f]{40}$/.test(cleanHex)) {
    const base58 = tronHexToBase58(cleanHex);
    if (!base58) return null;
    return {
      base58,
      hexUpper: cleanHex.toUpperCase(),
      hexLower: cleanHex,
      evmHex: `0x${cleanHex.slice(2)}`,
      inputFormat: 'hex',
    };
  }

  return null;
}

export function formatShortTronAddress(address?: string | null): string {
  if (!address) return '';
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-6)}`;
}

export interface GeneratedTronAddress {
  address: string;
  hexAddress: string;
  checksum: string;
  source: 'random' | 'deterministic';
  createdAt: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function encodeTronPayload(accountBytes20: Uint8Array): {
  address: string;
  hexAddress: string;
  checksum: string;
} {
  if (accountBytes20.length !== 20) {
    throw new Error('TRON account payload must be exactly 20 bytes.');
  }
  const payload = new Uint8Array(21);
  payload[0] = 0x41;
  payload.set(accountBytes20, 1);

  const checksumBytes = sha256Bytes(sha256Bytes(payload)).slice(0, 4);
  const full = new Uint8Array(25);
  full.set(payload, 0);
  full.set(checksumBytes, 21);

  const address = encodeBase58(full);
  if (!isValidTronAddress(address)) {
    throw new Error('Generated TRON Base58Check address failed checksum validation.');
  }

  return {
    address,
    hexAddress: bytesToHex(payload),
    checksum: bytesToHex(checksumBytes),
  };
}

/**
 * Generates a cryptographically formatted 34-character TRON Base58Check address (0x41 prefix + 20 random bytes + double-SHA256 checksum).
 * Non-custodial: no private key or seed phrase is generated, exposed, or stored.
 */
export function generateTronBase58Address(): GeneratedTronAddress {
  const randomBytes = new Uint8Array(20);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(randomBytes);
  } else {
    throw new Error('Secure Web Crypto API is unavailable in this environment.');
  }
  const encoded = encodeTronPayload(randomBytes);
  return {
    ...encoded,
    source: 'random',
    createdAt: new Date().toISOString(),
  };
}

/**
 * Deterministically derives a valid TRON Base58Check watch/demo address from a stable account seed (e.g. Firebase UID).
 * Non-custodial: no private key or seed phrase is generated, exposed, or stored.
 */
export function deriveDeterministicTronAddress(seed: string): GeneratedTronAddress {
  const cleanSeed = (seed || '').trim() || 'worlcore_default_trader';
  const digest = sha256Bytes(new TextEncoder().encode(`WORLCORE_TRON_WATCH_V1:${cleanSeed}`));
  const encoded = encodeTronPayload(digest.slice(0, 20));
  return {
    ...encoded,
    source: 'deterministic',
    createdAt: new Date().toISOString(),
  };
}

export function inspectTronAddressFormat(address: string): {
  valid: boolean;
  base58: string;
  hexAddress: string | null;
  versionByte: string | null;
  checksumHex: string | null;
  abiParam: string | null;
} {
  const clean = (address || '').trim();
  if (!isValidTronAddress(clean)) {
    return {
      valid: false,
      base58: clean,
      hexAddress: null,
      versionByte: null,
      checksumHex: null,
      abiParam: null,
    };
  }
  const decoded = decodeBase58(clean)!;
  return {
    valid: true,
    base58: clean,
    hexAddress: bytesToHex(decoded.slice(0, 21)),
    versionByte: `0x${decoded[0].toString(16).padStart(2, '0')}`,
    checksumHex: bytesToHex(decoded.slice(21, 25)),
    abiParam: tronAddressToAbiParam(clean),
  };
}

export interface TronProviderStatus {
  installed: boolean;
  ready: boolean;
  hasTronLink: boolean;
  hasTronWeb: boolean;
  address: string | null;
  hexAddress: string | null;
  network: TronNetworkId;
  nodeHost: string | null;
}

export interface TronAccountSession {
  address: string;
  hexAddress: string;
  network: TronNetworkId;
  mode: 'tronlink' | 'watch';
  signature?: string;
  verifiedAt?: string;
}

export interface TronTokenBalance {
  symbol: string;
  name: string;
  contractAddress: string;
  decimals: number;
  balanceFormatted: string;
  rawBalance: string;
}

export interface TronTransactionRecord {
  txId: string;
  timestamp: number;
  type: string;
  status: 'SUCCESS' | 'FAILED' | 'CONFIRMED';
  amountTrx?: string;
  from?: string;
  to?: string;
}

export interface TronAccountTelemetry {
  address: string;
  hexAddress: string;
  network: TronNetworkId;
  activated: boolean;
  trxBalance: string;
  trxBalanceSun: string;
  stakedTrx: string;
  bandwidthUsed: number;
  bandwidthLimit: number;
  energyUsed: number;
  energyLimit: number;
  trc20Balances: TronTokenBalance[];
  recentTransactions: TronTransactionRecord[];
  blockNumber: number | null;
  online: boolean;
  fetchedAt: string;
  error?: string;
}

export function detectTronProvider(): TronProviderStatus {
  if (typeof window === 'undefined') {
    return {
      installed: false,
      ready: false,
      hasTronLink: false,
      hasTronWeb: false,
      address: null,
      hexAddress: null,
      network: 'mainnet',
      nodeHost: null,
    };
  }

  const win = window as any;
  const tronLink = win.tronLink;
  const tronWeb = win.tronWeb || tronLink?.tronWeb;
  const hasTronLink = Boolean(tronLink);
  const hasTronWeb = Boolean(tronWeb);
  const rawAddr = tronWeb?.defaultAddress?.base58;
  const address = typeof rawAddr === 'string' && isValidTronAddress(rawAddr) ? rawAddr : null;
  const hexAddress = address ? tronBase58ToHex(address) : null;
  const nodeHost = tronWeb?.fullNode?.host || null;
  const network = detectTronNetworkFromHost(nodeHost);

  return {
    installed: hasTronLink || hasTronWeb,
    ready: Boolean(address),
    hasTronLink,
    hasTronWeb,
    address,
    hexAddress,
    network,
    nodeHost,
  };
}

export async function connectTronLinkExtension(): Promise<{
  address: string;
  hexAddress: string;
  network: TronNetworkId;
}> {
  if (typeof window === 'undefined') {
    throw new Error('TronLink extension can only be connected in a browser session.');
  }

  const win = window as any;
  const tronLink = win.tronLink;
  let tronWeb = win.tronWeb || tronLink?.tronWeb;

  if (!tronLink && !tronWeb) {
    throw new Error(
      'TronLink extension was not detected. Install TronLink for Chrome/Brave or bind a watch-only T... address below.'
    );
  }

  if (tronLink && typeof tronLink.request === 'function') {
    const res = await tronLink.request({ method: 'tron_requestAccounts' });
    if (res && typeof res === 'object' && 'code' in res) {
      if (res.code === 4001) {
        throw new Error('Connection request was rejected inside TronLink.');
      }
      if (res.code === 4000) {
        throw new Error('A TronLink connection prompt is already open. Unlock TronLink and approve.');
      }
      if (res.code !== 200) {
        throw new Error(res.message || `TronLink returned status code ${res.code}.`);
      }
    }
  }

  // TronLink occasionally populates tronWeb.defaultAddress shortly after tron_requestAccounts resolves
  for (let attempt = 0; attempt < 8; attempt++) {
    tronWeb = win.tronWeb || tronLink?.tronWeb;
    const base58 = tronWeb?.defaultAddress?.base58;
    if (typeof base58 === 'string' && isValidTronAddress(base58)) {
      const hexAddress = tronBase58ToHex(base58) || tronWeb?.defaultAddress?.hex || '';
      const network = detectTronNetworkFromHost(tronWeb?.fullNode?.host);
      return { address: base58, hexAddress, network };
    }
    await new Promise((r) => setTimeout(r, 150));
  }

  throw new Error(
    'TronLink is locked or has no active TRON account. Please unlock your TronLink wallet and try again.'
  );
}

export async function signTronOwnershipChallenge(address: string): Promise<string> {
  if (typeof window === 'undefined') {
    throw new Error('TronLink signature requires a browser environment.');
  }
  const win = window as any;
  const tronWeb = win.tronWeb || win.tronLink?.tronWeb;
  if (!tronWeb?.trx) {
    throw new Error('TronLink provider is not active.');
  }

  const message = `WORLCORE TRADE TronLink Verification\nAccount: ${address}\nTimestamp: ${new Date().toISOString()}`;
  if (typeof tronWeb.trx.signMessageV2 === 'function') {
    const signature = await tronWeb.trx.signMessageV2(message);
    if (typeof signature === 'string' && signature.length > 0) {
      return signature;
    }
  }
  if (typeof tronWeb.trx.sign === 'function' && tronWeb.toHex) {
    const hexMsg = tronWeb.toHex(message);
    const signature = await tronWeb.trx.sign(hexMsg);
    if (typeof signature === 'string' && signature.length > 0) {
      return signature;
    }
  }
  throw new Error('Active TronLink version does not expose message signing.');
}

export function subscribeTronLinkEvents(callbacks: {
  onAccountChanged?: (address: string | null) => void;
  onNetworkChanged?: (network: TronNetworkId) => void;
  onDisconnect?: () => void;
}): () => void {
  if (typeof window === 'undefined') return () => {};

  const handler = (event: MessageEvent) => {
    const data = event?.data;
    if (!data || typeof data !== 'object' || !data.message) return;
    const msg = data.message;
    const action = msg.action;

    if (action === 'setAccount' || action === 'accountsChanged') {
      const nextAddr = msg.data?.address;
      if (typeof nextAddr === 'string' && isValidTronAddress(nextAddr)) {
        callbacks.onAccountChanged?.(nextAddr);
      } else if (!nextAddr) {
        callbacks.onAccountChanged?.(null);
      }
    } else if (action === 'setNode') {
      const nodeHost = msg.data?.node?.fullNode || msg.data?.node?.fullHost || '';
      callbacks.onNetworkChanged?.(detectTronNetworkFromHost(nodeHost));
    } else if (action === 'disconnect' || action === 'disconnectWeb') {
      callbacks.onDisconnect?.();
    }
  };

  window.addEventListener('message', handler);
  return () => window.removeEventListener('message', handler);
}

export async function generateTronReceiveQr(address: string): Promise<string> {
  if (!isValidTronAddress(address)) {
    throw new Error('Invalid TRON Base58 address.');
  }
  return QRCode.toDataURL(address, {
    width: 220,
    margin: 2,
    color: {
      dark: '#07090E',
      light: '#FFFFFF',
    },
  });
}
