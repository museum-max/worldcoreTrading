import { CORETOKEN_SPEC } from '../config/coreTokenContract.ts';
import { keccak256Hex, hexToBytes, toChecksumAddress } from './ethereumAddress.ts';

export { keccak256Hex, toChecksumAddress };

export function isCtTradeSymbol(symbol?: string | null): boolean {
  if (!symbol) return false;
  const parts = symbol.trim().toUpperCase().split('/');
  return parts.includes('CT');
}

/**
 * Deterministically computes an EIP-55 checksummed CREATE2-style settlement contract address
 * bound to a user's UID and the CoreToken (CT) master ERC-20 specification.
 * Note: Represents a staged Sepolia settlement vault address on the EtherPulse paper ledger.
 */
export function deriveUserCtContractAddress(
  userUid: string,
  masterContractAddress: string = CORETOKEN_SPEC.contractAddress
): string {
  const normalizedUid = userUid.trim();
  const normalizedMaster = masterContractAddress.toLowerCase().replace(/^0x/, '');
  const saltHex = keccak256Hex(`WORLCORE_CT_TRADER_VAULT_V1:${normalizedUid}`);
  const initCodeHashHex = keccak256Hex(
    `CoreTokenTraderSettlementVault(address,string):${normalizedMaster}`
  );
  const create2Input = hexToBytes(`ff${normalizedMaster}${saltHex}${initCodeHashHex}`);
  const digest = keccak256Hex(create2Input);
  return toChecksumAddress(`0x${digest.slice(24)}`);
}
