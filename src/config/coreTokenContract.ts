import {
  isValidEthereumAddress,
  isValidEip55Checksum,
  toChecksumAddress,
  encodeConstructorAddressArg,
} from '../utils/ethereumAddress.ts';

export {
  isValidEthereumAddress,
  isValidEip55Checksum,
  toChecksumAddress,
  encodeConstructorAddressArg,
};
import { fetchWithRetry } from '../utils/fetchWithRetry.ts';

export interface TokenAllocationItem {
  label: string;
  percentage: number;
  amount: number;
  color: string;
  description: string;
}

export interface CoreTokenSpecChecks {
  checksumMatches: boolean;
  hasBytecode: boolean;
  nameMatches: boolean;
  symbolMatches: boolean;
  decimalsMatch: boolean;
  totalSupplyMatchesCap: boolean;
  maxSupplyConstantMatches: boolean;
  sourceVerified: boolean;
  isExactCoreTokenMatch: boolean;
}

export type SourcifyStatus = 'exact_match' | 'match' | 'not_verified' | 'unavailable';

export interface SepoliaChainTelemetry {
  online: boolean;
  chainId: number;
  networkName: string;
  blockNumber: number | null;
  gasPriceGwei: string | null;
  rpcEndpoint: string;
  contractAddress: string;
  contractDeployedOnChain: boolean;
  bytecodeBytes: number;
  onChainName: string | null;
  onChainSymbol: string | null;
  onChainDecimals: number | null;
  onChainTotalSupplyCt: string | null;
  error?: string;
}

export interface SepoliaContractVerification {
  validFormat: boolean;
  address: string;
  checksumAddress: string;
  validEip55Checksum: boolean;
  online: boolean;
  hasBytecode: boolean;
  bytecodeBytes: number;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  totalSupplyRaw: string | null;
  totalSupplyFormatted: string | null;
  maxSupplyRaw: string | null;
  maxSupplyFormatted: string | null;
  treasuryAddress: string | null;
  treasuryBalanceFormatted: string | null;
  blockNumber: number | null;
  rpcEndpoint: string;
  sourcifyStatus: SourcifyStatus;
  sourcifyMatchType: string | null;
  sourcifyVerifiedAt: string | null;
  sourcifyExplorerUrl: string;
  etherscanVerified: boolean | null;
  etherscanContractName: string | null;
  etherscanCompilerVersion: string | null;
  etherscanExplorerUrl: string;
  specChecks: CoreTokenSpecChecks;
  verificationSource: 'server' | 'client-rpc';
  verifiedAt: string;
  error?: string;
}

const SEPOLIA_CONTRACT_STORAGE_KEY = 'etherpulse_sepolia_ct_contract_v2';

export const SAMPLE_VERIFIED_SEPOLIA_ERC20 = {
  address: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
  label: 'Sepolia USDC (Live Verified ERC-20)',
} as const;

export const CORETOKEN_COMPILER_METADATA = {
  contractName: 'CoreToken',
  compilerVersion: 'v0.8.24+commit.e11b9ed9',
  solidityPragma: '^0.8.24',
  evmVersion: 'paris',
  license: 'MIT',
  openZeppelinVersion: 'v5.5.0',
  optimizerEnabled: false,
  optimizerRuns: 200,
  constructorSignature: 'constructor(address treasury)',
  expectedSpec: {
    name: 'CoreToken',
    symbol: 'CT',
    decimals: 18,
    totalSupplyUnits: '100000000',
    maxSupplyUnits: '100000000',
  },
} as const;

export const CORETOKEN_SPEC = {
  name: 'CoreToken',
  symbol: 'CT',
  decimals: 18,
  standard: 'ERC-20 (OpenZeppelin v5.5.0 • Fixed Supply)',
  // Fresh EIP-55 checksummed contract & treasury addresses staged for Ethereum Sepolia Testnet
  contractAddress: '0x5DFd3437D974AA6747a5E2A78836148983bE4561',
  treasuryAddress: '0x88A766A7a3Dfc1A80b4dC0Aed6986F160B3dA7cd',
  maxSupply: 100_000_000,
  circulatingDemoSupply: 18_450_000,
  chain: {
    chainId: 11155111,
    chainIdHex: '0xaa36a7',
    name: 'Ethereum Sepolia Testnet',
    nativeCurrency: {
      name: 'Sepolia Ether',
      symbol: 'SepoliaETH',
      decimals: 18,
    },
    rpcUrls: [
      'https://ethereum-sepolia-rpc.publicnode.com',
      'https://sepolia.drpc.org',
      'https://1rpc.io/sepolia',
    ],
    explorerUrl: 'https://sepolia.etherscan.io',
    sourcifyRepoUrl: 'https://repo.sourcify.dev/contracts/full_match/11155111',
    faucetUrl: 'https://cloud.google.com/application/web3/faucet/ethereum/sepolia',
  },
  logoPath: '/assets/aistudio/WorldCore_Sovereign_Relic__937021.png__1__a71ea953.jpg',
  deploymentStatus: 'Sepolia Testnet Verification Ready (Auto-Deploy Disabled)',
  allocations: [
    {
      label: 'Ecosystem & Trading Rewards',
      percentage: 35,
      amount: 35_000_000,
      color: '#D4AF37',
      description: 'Campaign quests, VIP rebate tiers, and referral emissions',
    },
    {
      label: 'Liquidity & Market Making',
      percentage: 25,
      amount: 25_000_000,
      color: '#10B981',
      description: 'CT/USDT & CT/ETH pool depth and institutional order book reserves',
    },
    {
      label: 'Protocol Treasury Reserve',
      percentage: 20,
      amount: 20_000_000,
      color: '#38BDF8',
      description: 'Multi-sig governance reserve for EtherPulse infrastructure',
    },
    {
      label: 'Staking & Sovereign Vault',
      percentage: 15,
      amount: 15_000_000,
      color: '#F59E0B',
      description: 'Yield boosts tied to WorldCore Sovereign Relic NFT multipliers',
    },
    {
      label: 'Genesis Contributors',
      percentage: 5,
      amount: 5_000_000,
      color: '#A855F7',
      description: 'Time-locked core engineering & security audit allocation',
    },
  ] as TokenAllocationItem[],
};

export const CORETOKEN_ERC20_ABI = [
  {
    inputs: [{ internalType: 'address', name: 'treasury', type: 'address' }],
    stateMutability: 'nonpayable',
    type: 'constructor',
  },
  {
    inputs: [],
    name: 'name',
    outputs: [{ internalType: 'string', name: '', type: 'string' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'symbol',
    outputs: [{ internalType: 'string', name: '', type: 'string' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'decimals',
    outputs: [{ internalType: 'uint8', name: '', type: 'uint8' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'totalSupply',
    outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'MAX_SUPPLY',
    outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'address', name: 'account', type: 'address' }],
    name: 'balanceOf',
    outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [
      { internalType: 'address', name: 'owner', type: 'address' },
      { internalType: 'address', name: 'spender', type: 'address' },
    ],
    name: 'allowance',
    outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [
      { internalType: 'address', name: 'spender', type: 'address' },
      { internalType: 'uint256', name: 'value', type: 'uint256' },
    ],
    name: 'approve',
    outputs: [{ internalType: 'bool', name: '', type: 'bool' }],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [
      { internalType: 'address', name: 'to', type: 'address' },
      { internalType: 'uint256', name: 'value', type: 'uint256' },
    ],
    name: 'transfer',
    outputs: [{ internalType: 'bool', name: '', type: 'bool' }],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [
      { internalType: 'address', name: 'from', type: 'address' },
      { internalType: 'address', name: 'to', type: 'address' },
      { internalType: 'uint256', name: 'value', type: 'uint256' },
    ],
    name: 'transferFrom',
    outputs: [{ internalType: 'bool', name: '', type: 'bool' }],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, internalType: 'address', name: 'from', type: 'address' },
      { indexed: true, internalType: 'address', name: 'to', type: 'address' },
      { indexed: false, internalType: 'uint256', name: 'value', type: 'uint256' },
    ],
    name: 'Transfer',
    type: 'event',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, internalType: 'address', name: 'owner', type: 'address' },
      { indexed: true, internalType: 'address', name: 'spender', type: 'address' },
      { indexed: false, internalType: 'uint256', name: 'value', type: 'uint256' },
    ],
    name: 'Approval',
    type: 'event',
  },
] as const;

export const CORETOKEN_SOLIDITY_SOURCE = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * CoreToken (CT)
 * EtherPulse ecosystem utility token.
 *
 * Fixed supply: 100,000,000 CT
 * Minting: Disabled
 * Burning: Disabled
 * Administrative privileges: None
 */
contract CoreToken is ERC20 {
    uint256 public constant MAX_SUPPLY = 100_000_000 * 10 ** 18;

    constructor(address treasury) ERC20("CoreToken", "CT") {
        require(treasury != address(0), "CoreToken: zero treasury address");

        // Initial supply is minted exactly once.
        // The designated multisig treasury receives all CT.
        _mint(treasury, MAX_SUPPLY);
    }
}`;

export const CORETOKEN_HARDHAT_DEPLOY_SCRIPT = `// scripts/deploy-sepolia.mjs (Run externally via Hardhat with your own Sepolia wallet)
import { ethers } from "hardhat";

async function main() {
  const treasuryAddress = process.env.CORETOKEN_TREASURY_ADDRESS;
  if (!treasuryAddress) {
    throw new Error("Set CORETOKEN_TREASURY_ADDRESS in your local Hardhat .env before deploying.");
  }

  const CoreToken = await ethers.getContractFactory("CoreToken");
  const token = await CoreToken.deploy(treasuryAddress);
  await token.waitForDeployment();

  const deployedAddress = await token.getAddress();
  console.log("CoreToken (CT) deployed on Ethereum Sepolia:", deployedAddress);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});`;

export function getActiveSepoliaContractAddress(): string {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(SEPOLIA_CONTRACT_STORAGE_KEY);
      if (saved && isValidEthereumAddress(saved)) {
        return toChecksumAddress(saved.trim());
      }
    } catch {
      // Ignore storage read error
    }
  }
  return CORETOKEN_SPEC.contractAddress;
}

export function setActiveSepoliaContractAddress(address: string): string {
  const clean = address.trim();
  if (!isValidEthereumAddress(clean)) {
    throw new Error('Invalid Ethereum contract address format.');
  }
  const checksummed = toChecksumAddress(clean);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(SEPOLIA_CONTRACT_STORAGE_KEY, checksummed);
  }
  return checksummed;
}

export function resetActiveSepoliaContractAddress(): string {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(SEPOLIA_CONTRACT_STORAGE_KEY);
  }
  return CORETOKEN_SPEC.contractAddress;
}

export function formatShortAddress(address: string, start = 6, end = 4): string {
  if (!address || address.length < start + end) return address || '';
  return `${address.slice(0, start)}...${address.slice(-end)}`;
}

export function buildSepoliaEip681Uri(
  recipientAddress: string,
  amountCt: string,
  contractAddress: string = getActiveSepoliaContractAddress()
): string {
  const cleanRecipient = isValidEthereumAddress(recipientAddress)
    ? toChecksumAddress(recipientAddress.trim())
    : CORETOKEN_SPEC.treasuryAddress;
  const numAmount = Number(amountCt);
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    return `ethereum:${cleanRecipient}@${CORETOKEN_SPEC.chain.chainId}`;
  }
  const weiUnits = BigInt(Math.round(numAmount * 1e6)) * 10n ** 12n;
  return `ethereum:${contractAddress}@${CORETOKEN_SPEC.chain.chainId}/transfer?address=${cleanRecipient}&uint256=${weiUnits.toString()}`;
}

export function decodeAbiString(hexResult: string): string | null {
  if (!hexResult || hexResult === '0x') return null;
  try {
    const clean = hexResult.replace(/^0x/, '');
    if (clean.length === 0) return null;

    // Static bytes32 return (32 bytes = 64 hex chars, e.g., legacy MKR/SAI style contracts)
    if (clean.length === 64) {
      const bytes = new Uint8Array(
        clean.match(/.{1,2}/g)?.map((b) => parseInt(b, 16)) || []
      );
      return new TextDecoder().decode(bytes).replace(/\0/g, '').trim() || null;
    }

    // Standard ABI-encoded dynamic string requires at least offset (32B) + length (32B) = 128 hex chars
    if (clean.length < 128) return null;

    const offsetRaw = BigInt(`0x${clean.slice(0, 64)}`);
    if (offsetRaw > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    const offset = Number(offsetRaw) * 2;
    if (!Number.isFinite(offset) || offset < 0 || offset + 64 > clean.length) return null;

    const lenRaw = BigInt(`0x${clean.slice(offset, offset + 64)}`);
    if (lenRaw > 256n) return null;
    const len = Number(lenRaw);
    if (!Number.isFinite(len) || len <= 0 || offset + 64 + len * 2 > clean.length) return null;

    const strHex = clean.slice(offset + 64, offset + 64 + len * 2);
    const bytes = new Uint8Array(
      strHex.match(/.{1,2}/g)?.map((b) => parseInt(b, 16)) || []
    );
    return new TextDecoder().decode(bytes).replace(/\0/g, '').trim() || null;
  } catch {
    return null;
  }
}

export function formatTokenUnits(
  rawBigInt: bigint,
  decimals: number,
  fractionalDigits = 0
): string {
  const safeDecimals =
    Number.isFinite(decimals) && decimals >= 0 && decimals <= 36 ? Math.floor(decimals) : 18;
  const factor = 10n ** BigInt(safeDecimals);
  const whole = rawBigInt / factor;
  const wholeFormatted = whole.toLocaleString('en-US');

  if (fractionalDigits <= 0 || safeDecimals === 0) {
    return wholeFormatted;
  }

  const remainder = rawBigInt % factor;
  const remPadded = remainder.toString().padStart(safeDecimals, '0');
  const frac = remPadded.slice(0, fractionalDigits).padEnd(fractionalDigits, '0');
  return `${wholeFormatted}.${frac}`;
}

export function evaluateCoreTokenSpecChecks(params: {
  validEip55Checksum: boolean;
  hasBytecode: boolean;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  totalSupplyRaw: string | null;
  maxSupplyRaw: string | null;
  sourcifyStatus: SourcifyStatus;
  etherscanVerified: boolean | null;
}): CoreTokenSpecChecks {
  const expectedSupplyWei = (BigInt(CORETOKEN_SPEC.maxSupply) * 10n ** 18n).toString();
  const nameMatches = params.name === CORETOKEN_SPEC.name;
  const symbolMatches = params.symbol === CORETOKEN_SPEC.symbol;
  const decimalsMatch = params.decimals === CORETOKEN_SPEC.decimals;
  const totalSupplyMatchesCap = params.totalSupplyRaw === expectedSupplyWei;
  const maxSupplyConstantMatches = params.maxSupplyRaw === expectedSupplyWei;
  const sourceVerified =
    params.sourcifyStatus === 'exact_match' ||
    params.sourcifyStatus === 'match' ||
    params.etherscanVerified === true;

  const isExactCoreTokenMatch =
    params.hasBytecode &&
    nameMatches &&
    symbolMatches &&
    decimalsMatch &&
    totalSupplyMatchesCap &&
    maxSupplyConstantMatches;

  return {
    checksumMatches: params.validEip55Checksum,
    hasBytecode: params.hasBytecode,
    nameMatches,
    symbolMatches,
    decimalsMatch,
    totalSupplyMatchesCap,
    maxSupplyConstantMatches,
    sourceVerified,
    isExactCoreTokenMatch,
  };
}

export async function sepoliaRpcCall(
  rpcUrl: string,
  method: string,
  params: unknown[] = []
): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.error) throw new Error(json.error.message || 'RPC error');
    return json.result;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSourcifyStatus(checksumAddress: string): Promise<{
  status: SourcifyStatus;
  matchType: string | null;
  verifiedAt: string | null;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://sourcify.dev/server/v2/contract/${CORETOKEN_SPEC.chain.chainId}/${checksumAddress}`;
    const res = await fetch(url, { signal: controller.signal });
    if (res.status === 404) {
      return { status: 'not_verified', matchType: null, verifiedAt: null };
    }
    if (!res.ok) {
      return { status: 'unavailable', matchType: null, verifiedAt: null };
    }
    const json = await res.json().catch(() => ({}));
    const rawMatch = String(json?.match || json?.runtimeMatch || json?.creationMatch || '').toLowerCase();
    const status: SourcifyStatus =
      rawMatch === 'exact_match' || rawMatch === 'perfect'
        ? 'exact_match'
        : rawMatch === 'match' || rawMatch === 'partial'
        ? 'match'
        : 'not_verified';
    return {
      status,
      matchType: json?.match || json?.runtimeMatch || null,
      verifiedAt: json?.verifiedAt || null,
    };
  } catch {
    return { status: 'unavailable', matchType: null, verifiedAt: null };
  } finally {
    clearTimeout(timer);
  }
}

export async function verifySepoliaContractDirectRpc(
  targetAddress: string,
  treasuryAddress?: string | null,
  verificationSource: 'server' | 'client-rpc' = 'client-rpc'
): Promise<SepoliaContractVerification> {
  const clean = (targetAddress || '').trim();
  const nowIso = new Date().toISOString();

  if (!isValidEthereumAddress(clean)) {
    return {
      validFormat: false,
      address: clean,
      checksumAddress: clean,
      validEip55Checksum: false,
      online: false,
      hasBytecode: false,
      bytecodeBytes: 0,
      name: null,
      symbol: null,
      decimals: null,
      totalSupplyRaw: null,
      totalSupplyFormatted: null,
      maxSupplyRaw: null,
      maxSupplyFormatted: null,
      treasuryAddress: null,
      treasuryBalanceFormatted: null,
      blockNumber: null,
      rpcEndpoint: CORETOKEN_SPEC.chain.rpcUrls[0],
      sourcifyStatus: 'not_verified',
      sourcifyMatchType: null,
      sourcifyVerifiedAt: null,
      sourcifyExplorerUrl: CORETOKEN_SPEC.chain.sourcifyRepoUrl,
      etherscanVerified: null,
      etherscanContractName: null,
      etherscanCompilerVersion: null,
      etherscanExplorerUrl: `${CORETOKEN_SPEC.chain.explorerUrl}/verifyContract`,
      specChecks: evaluateCoreTokenSpecChecks({
        validEip55Checksum: false,
        hasBytecode: false,
        name: null,
        symbol: null,
        decimals: null,
        totalSupplyRaw: null,
        maxSupplyRaw: null,
        sourcifyStatus: 'not_verified',
        etherscanVerified: null,
      }),
      verificationSource,
      verifiedAt: nowIso,
      error: 'Enter a valid 0x Ethereum address (42 hex characters).',
    };
  }

  const checksumAddress = toChecksumAddress(clean);
  const validEip55Checksum = isValidEip55Checksum(clean);
  const cleanTreasury =
    treasuryAddress && isValidEthereumAddress(treasuryAddress)
      ? toChecksumAddress(treasuryAddress.trim())
      : null;
  const sourcifyExplorerUrl = `${CORETOKEN_SPEC.chain.sourcifyRepoUrl}/${checksumAddress}`;
  const etherscanExplorerUrl = `${CORETOKEN_SPEC.chain.explorerUrl}/address/${checksumAddress}#code`;

  const sourcifyPromise = fetchSourcifyStatus(checksumAddress);

  for (const rpcUrl of CORETOKEN_SPEC.chain.rpcUrls) {
    try {
      const [blockHex, codeHex] = await Promise.all([
        sepoliaRpcCall(rpcUrl, 'eth_blockNumber'),
        sepoliaRpcCall(rpcUrl, 'eth_getCode', [checksumAddress, 'latest']),
      ]);

      const blockNumber = blockHex ? parseInt(blockHex, 16) : null;
      const cleanCode = typeof codeHex === 'string' ? codeHex.replace(/^0x/, '') : '';
      const hasBytecode = cleanCode.length > 0;
      const bytecodeBytes = cleanCode.length / 2;

      if (!hasBytecode) {
        const sourcify = await sourcifyPromise;
        return {
          validFormat: true,
          address: clean,
          checksumAddress,
          validEip55Checksum,
          online: true,
          hasBytecode: false,
          bytecodeBytes: 0,
          name: null,
          symbol: null,
          decimals: null,
          totalSupplyRaw: null,
          totalSupplyFormatted: null,
          maxSupplyRaw: null,
          maxSupplyFormatted: null,
          treasuryAddress: cleanTreasury,
          treasuryBalanceFormatted: null,
          blockNumber,
          rpcEndpoint: rpcUrl,
          sourcifyStatus: sourcify.status,
          sourcifyMatchType: sourcify.matchType,
          sourcifyVerifiedAt: sourcify.verifiedAt,
          sourcifyExplorerUrl,
          etherscanVerified: null,
          etherscanContractName: null,
          etherscanCompilerVersion: null,
          etherscanExplorerUrl,
          specChecks: evaluateCoreTokenSpecChecks({
            validEip55Checksum,
            hasBytecode: false,
            name: null,
            symbol: null,
            decimals: null,
            totalSupplyRaw: null,
            maxSupplyRaw: null,
            sourcifyStatus: sourcify.status,
            etherscanVerified: null,
          }),
          verificationSource,
          verifiedAt: nowIso,
          error: 'No smart contract bytecode exists at this address on Ethereum Sepolia.',
        };
      }

      const paddedTreasury = cleanTreasury
        ? `0x70a08231${cleanTreasury.toLowerCase().replace(/^0x/, '').padStart(64, '0')}`
        : null;

      const [nameHex, symbolHex, decimalsHex, supplyHex, maxSupplyHex, treasuryBalHex, sourcify] =
        await Promise.all([
          sepoliaRpcCall(rpcUrl, 'eth_call', [{ to: checksumAddress, data: '0x06fdde03' }, 'latest']).catch(() => '0x'),
          sepoliaRpcCall(rpcUrl, 'eth_call', [{ to: checksumAddress, data: '0x95d89b41' }, 'latest']).catch(() => '0x'),
          sepoliaRpcCall(rpcUrl, 'eth_call', [{ to: checksumAddress, data: '0x313ce567' }, 'latest']).catch(() => '0x'),
          sepoliaRpcCall(rpcUrl, 'eth_call', [{ to: checksumAddress, data: '0x18160ddd' }, 'latest']).catch(() => '0x'),
          sepoliaRpcCall(rpcUrl, 'eth_call', [{ to: checksumAddress, data: '0x32cb6b0c' }, 'latest']).catch(() => '0x'),
          paddedTreasury
            ? sepoliaRpcCall(rpcUrl, 'eth_call', [{ to: checksumAddress, data: paddedTreasury }, 'latest']).catch(() => '0x')
            : Promise.resolve('0x'),
          sourcifyPromise,
        ]);

      const name = decodeAbiString(nameHex);
      const symbol = decodeAbiString(symbolHex);
      const parsedDecimals = decimalsHex && decimalsHex !== '0x' ? parseInt(decimalsHex, 16) : 18;
      const decimals =
        Number.isFinite(parsedDecimals) && parsedDecimals >= 0 && parsedDecimals <= 36
          ? parsedDecimals
          : 18;

      let totalSupplyRaw: string | null = null;
      let totalSupplyFormatted: string | null = null;
      if (supplyHex && supplyHex !== '0x') {
        const rawSupply = BigInt(supplyHex);
        totalSupplyRaw = rawSupply.toString();
        totalSupplyFormatted = formatTokenUnits(rawSupply, decimals, 0);
      }

      let maxSupplyRaw: string | null = null;
      let maxSupplyFormatted: string | null = null;
      if (maxSupplyHex && maxSupplyHex !== '0x' && maxSupplyHex.length >= 66) {
        const rawMax = BigInt(maxSupplyHex);
        maxSupplyRaw = rawMax.toString();
        maxSupplyFormatted = formatTokenUnits(rawMax, decimals, 0);
      }

      let treasuryBalanceFormatted: string | null = null;
      if (cleanTreasury && treasuryBalHex && treasuryBalHex !== '0x' && treasuryBalHex.length >= 66) {
        const rawBal = BigInt(treasuryBalHex);
        treasuryBalanceFormatted = formatTokenUnits(rawBal, decimals, 2);
      }

      return {
        validFormat: true,
        address: clean,
        checksumAddress,
        validEip55Checksum,
        online: true,
        hasBytecode: true,
        bytecodeBytes,
        name,
        symbol,
        decimals,
        totalSupplyRaw,
        totalSupplyFormatted,
        maxSupplyRaw,
        maxSupplyFormatted,
        treasuryAddress: cleanTreasury,
        treasuryBalanceFormatted,
        blockNumber,
        rpcEndpoint: rpcUrl,
        sourcifyStatus: sourcify.status,
        sourcifyMatchType: sourcify.matchType,
        sourcifyVerifiedAt: sourcify.verifiedAt,
        sourcifyExplorerUrl,
        etherscanVerified: null,
        etherscanContractName: null,
        etherscanCompilerVersion: null,
        etherscanExplorerUrl,
        specChecks: evaluateCoreTokenSpecChecks({
          validEip55Checksum,
          hasBytecode: true,
          name,
          symbol,
          decimals,
          totalSupplyRaw,
          maxSupplyRaw,
          sourcifyStatus: sourcify.status,
          etherscanVerified: null,
        }),
        verificationSource,
        verifiedAt: nowIso,
      };
    } catch {
      continue;
    }
  }

  const sourcify = await sourcifyPromise;
  return {
    validFormat: true,
    address: clean,
    checksumAddress,
    validEip55Checksum,
    online: false,
    hasBytecode: false,
    bytecodeBytes: 0,
    name: null,
    symbol: null,
    decimals: null,
    totalSupplyRaw: null,
    totalSupplyFormatted: null,
    maxSupplyRaw: null,
    maxSupplyFormatted: null,
    treasuryAddress: cleanTreasury,
    treasuryBalanceFormatted: null,
    blockNumber: null,
    rpcEndpoint: CORETOKEN_SPEC.chain.rpcUrls[0],
    sourcifyStatus: sourcify.status,
    sourcifyMatchType: sourcify.matchType,
    sourcifyVerifiedAt: sourcify.verifiedAt,
    sourcifyExplorerUrl,
    etherscanVerified: null,
    etherscanContractName: null,
    etherscanCompilerVersion: null,
    etherscanExplorerUrl,
    specChecks: evaluateCoreTokenSpecChecks({
      validEip55Checksum,
      hasBytecode: false,
      name: null,
      symbol: null,
      decimals: null,
      totalSupplyRaw: null,
      maxSupplyRaw: null,
      sourcifyStatus: sourcify.status,
      etherscanVerified: null,
    }),
    verificationSource,
    verifiedAt: nowIso,
    error: 'Ethereum Sepolia RPC endpoints are temporarily unreachable.',
  };
}

export async function verifySepoliaErc20Contract(
  targetAddress: string,
  treasuryAddress?: string | null
): Promise<SepoliaContractVerification> {
  const clean = (targetAddress || '').trim();
  if (!isValidEthereumAddress(clean)) {
    return verifySepoliaContractDirectRpc(clean, treasuryAddress, 'client-rpc');
  }

  if (typeof window !== 'undefined') {
    try {
      const qs = new URLSearchParams({ address: clean });
      if (treasuryAddress && isValidEthereumAddress(treasuryAddress)) {
        qs.set('treasury', treasuryAddress.trim());
      }
      const res = await fetchWithRetry(`/api/token/sepolia/verify?${qs.toString()}`, { timeoutMs: 7000 }, 1);
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data.checksumAddress === 'string') {
          return data as SepoliaContractVerification;
        }
      }
    } catch {
      // Fall back to direct browser RPC inspection
    }
  }

  return verifySepoliaContractDirectRpc(clean, treasuryAddress, 'client-rpc');
}

export async function fetchSepoliaChainTelemetryDirectRpc(
  contractAddress: string = CORETOKEN_SPEC.contractAddress
): Promise<SepoliaChainTelemetry> {
  for (const rpcUrl of CORETOKEN_SPEC.chain.rpcUrls) {
    try {
      const [blockHex, gasHex, codeHex] = await Promise.all([
        sepoliaRpcCall(rpcUrl, 'eth_blockNumber'),
        sepoliaRpcCall(rpcUrl, 'eth_gasPrice'),
        sepoliaRpcCall(rpcUrl, 'eth_getCode', [contractAddress, 'latest']),
      ]);

      const blockNumber = blockHex ? parseInt(blockHex, 16) : null;
      const gasWei = gasHex ? BigInt(gasHex) : 0n;
      const gasPriceGwei = (Number(gasWei) / 1e9).toFixed(2);
      const cleanCode = typeof codeHex === 'string' ? codeHex.replace(/^0x/, '') : '';
      const contractDeployedOnChain = cleanCode.length > 0;
      const bytecodeBytes = cleanCode.length / 2;

      let onChainName: string | null = null;
      let onChainSymbol: string | null = null;
      let onChainDecimals: number | null = null;
      let onChainTotalSupplyCt: string | null = null;

      if (contractDeployedOnChain) {
        const [nameHex, symbolHex, decimalsHex, supplyHex] = await Promise.all([
          sepoliaRpcCall(rpcUrl, 'eth_call', [{ to: contractAddress, data: '0x06fdde03' }, 'latest']).catch(() => '0x'),
          sepoliaRpcCall(rpcUrl, 'eth_call', [{ to: contractAddress, data: '0x95d89b41' }, 'latest']).catch(() => '0x'),
          sepoliaRpcCall(rpcUrl, 'eth_call', [{ to: contractAddress, data: '0x313ce567' }, 'latest']).catch(() => '0x'),
          sepoliaRpcCall(rpcUrl, 'eth_call', [{ to: contractAddress, data: '0x18160ddd' }, 'latest']).catch(() => '0x'),
        ]);

        onChainName = decodeAbiString(nameHex);
        onChainSymbol = decodeAbiString(symbolHex);
        const parsedDec = decimalsHex && decimalsHex !== '0x' ? parseInt(decimalsHex, 16) : 18;
        onChainDecimals = Number.isFinite(parsedDec) && parsedDec >= 0 && parsedDec <= 36 ? parsedDec : 18;
        if (supplyHex && supplyHex !== '0x') {
          const rawSupply = BigInt(supplyHex);
          onChainTotalSupplyCt = (rawSupply / 10n ** BigInt(onChainDecimals)).toString();
        }
      }

      return {
        online: true,
        chainId: CORETOKEN_SPEC.chain.chainId,
        networkName: CORETOKEN_SPEC.chain.name,
        blockNumber,
        gasPriceGwei,
        rpcEndpoint: rpcUrl,
        contractAddress,
        contractDeployedOnChain,
        bytecodeBytes,
        onChainName,
        onChainSymbol,
        onChainDecimals,
        onChainTotalSupplyCt,
      };
    } catch {
      continue;
    }
  }

  return {
    online: false,
    chainId: CORETOKEN_SPEC.chain.chainId,
    networkName: CORETOKEN_SPEC.chain.name,
    blockNumber: null,
    gasPriceGwei: null,
    rpcEndpoint: CORETOKEN_SPEC.chain.rpcUrls[0],
    contractAddress,
    contractDeployedOnChain: false,
    bytecodeBytes: 0,
    onChainName: null,
    onChainSymbol: null,
    onChainDecimals: null,
    onChainTotalSupplyCt: null,
    error: 'Sepolia public RPC temporarily unreachable',
  };
}

export async function fetchSepoliaChainTelemetry(
  contractAddress: string = getActiveSepoliaContractAddress()
): Promise<SepoliaChainTelemetry> {
  if (typeof window !== 'undefined' && isValidEthereumAddress(contractAddress)) {
    try {
      const qs = new URLSearchParams({ address: contractAddress });
      const res = await fetchWithRetry(`/api/token/sepolia/telemetry?${qs.toString()}`, { timeoutMs: 7000 }, 1);
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data.chainId === 'number') {
          return data as SepoliaChainTelemetry;
        }
      }
    } catch {
      // Fallback to browser RPC
    }
  }
  return fetchSepoliaChainTelemetryDirectRpc(contractAddress);
}

export async function fetchWalletOnChainBalances(
  walletAddress: string,
  contractAddress: string = getActiveSepoliaContractAddress()
): Promise<{
  ethBalance: string;
  ctOnChainBalance: string;
}> {
  if (!isValidEthereumAddress(walletAddress)) {
    return { ethBalance: '0.0000', ctOnChainBalance: '0.00' };
  }

  for (const rpcUrl of CORETOKEN_SPEC.chain.rpcUrls) {
    try {
      const paddedAddr = walletAddress.toLowerCase().replace(/^0x/, '').padStart(64, '0');
      const [ethHex, decimalsHex, ctHex] = await Promise.all([
        sepoliaRpcCall(rpcUrl, 'eth_getBalance', [walletAddress, 'latest']),
        sepoliaRpcCall(rpcUrl, 'eth_call', [{ to: contractAddress, data: '0x313ce567' }, 'latest']).catch(() => '0x'),
        sepoliaRpcCall(rpcUrl, 'eth_call', [{ to: contractAddress, data: `0x70a08231${paddedAddr}` }, 'latest']).catch(() => '0x'),
      ]);

      const ethWei = ethHex ? BigInt(ethHex) : 0n;
      const ethFormatted = formatTokenUnits(ethWei, 18, 4).replace(/,/g, '');

      const parsedDecimals = decimalsHex && decimalsHex !== '0x' ? parseInt(decimalsHex, 16) : 18;
      const tokenDecimals =
        Number.isFinite(parsedDecimals) && parsedDecimals >= 0 && parsedDecimals <= 36
          ? parsedDecimals
          : 18;

      let ctFormatted = '0.00';
      if (ctHex && ctHex !== '0x' && ctHex.length >= 66) {
        const ctWei = BigInt(ctHex);
        ctFormatted = formatTokenUnits(ctWei, tokenDecimals, 2);
      }

      return { ethBalance: ethFormatted, ctOnChainBalance: ctFormatted };
    } catch {
      continue;
    }
  }

  return { ethBalance: '0.0000', ctOnChainBalance: '0.00' };
}

export async function getBrowserWalletChainId(): Promise<number | null> {
  if (typeof window === 'undefined' || !(window as any).ethereum) {
    return null;
  }
  try {
    const hexChainId = await (window as any).ethereum.request({ method: 'eth_chainId' });
    return typeof hexChainId === 'string' ? parseInt(hexChainId, 16) : null;
  } catch {
    return null;
  }
}

export async function switchToSepoliaNetwork(): Promise<{ switched: boolean; message: string }> {
  if (typeof window === 'undefined' || !(window as any).ethereum) {
    return { switched: false, message: 'MetaMask or an injected Web3 wallet was not detected in this browser.' };
  }

  const ethereum = (window as any).ethereum;
  try {
    await ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: CORETOKEN_SPEC.chain.chainIdHex }],
    });
    return { switched: true, message: 'Wallet switched to Ethereum Sepolia Testnet (11155111).' };
  } catch (switchErr: any) {
    if (switchErr?.code === 4902) {
      await ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: CORETOKEN_SPEC.chain.chainIdHex,
            chainName: CORETOKEN_SPEC.chain.name,
            nativeCurrency: CORETOKEN_SPEC.chain.nativeCurrency,
            rpcUrls: CORETOKEN_SPEC.chain.rpcUrls,
            blockExplorerUrls: [CORETOKEN_SPEC.chain.explorerUrl],
          },
        ],
      });
      return { switched: true, message: 'Ethereum Sepolia Testnet added and activated in wallet.' };
    }
    throw switchErr;
  }
}

export async function addCoreTokenToMetaMask(
  contractAddress: string = getActiveSepoliaContractAddress(),
  symbol: string = CORETOKEN_SPEC.symbol,
  decimals: number = CORETOKEN_SPEC.decimals
): Promise<{ added: boolean; message: string }> {
  if (typeof window === 'undefined' || !(window as any).ethereum) {
    return {
      added: false,
      message: 'MetaMask extension not detected. Copy the contract address below to import manually.',
    };
  }

  const ethereum = (window as any).ethereum;
  const origin = window.location.origin;
  const tokenImage = `${origin}${CORETOKEN_SPEC.logoPath}`;

  const wasAdded = await ethereum.request({
    method: 'wallet_watchAsset',
    params: {
      type: 'ERC20',
      options: {
        address: contractAddress,
        symbol: symbol.slice(0, 11),
        decimals,
        image: tokenImage,
      },
    },
  });

  if (wasAdded) {
    return {
      added: true,
      message: `${symbol} (${formatShortAddress(contractAddress)}) has been imported into your MetaMask watchlist.`,
    };
  }
  return {
    added: false,
    message: 'Token import was cancelled in MetaMask.',
  };
}
