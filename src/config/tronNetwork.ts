export type TronNetworkId = 'mainnet' | 'shasta' | 'nile';

export interface TronTokenPreset {
  symbol: string;
  name: string;
  contractAddress: string;
  decimals: number;
}

export interface TronNetworkConfig {
  id: TronNetworkId;
  name: string;
  shortName: string;
  chainLabel: string;
  rpcUrl: string;
  fallbackRpcUrls?: string[];
  explorerUrl: string;
  faucetUrl?: string;
  isTestnet: boolean;
  defaultTrc20Tokens: TronTokenPreset[];
}

export const TRON_NETWORKS: Record<TronNetworkId, TronNetworkConfig> = {
  mainnet: {
    id: 'mainnet',
    name: 'TRON Mainnet',
    shortName: 'Mainnet',
    chainLabel: 'TRON Mainnet (Trongrid)',
    rpcUrl: 'https://api.trongrid.io',
    fallbackRpcUrls: ['https://tron-rpc.publicnode.com'],
    explorerUrl: 'https://tronscan.org/#',
    isTestnet: false,
    defaultTrc20Tokens: [
      {
        symbol: 'USDT',
        name: 'Tether USD (TRC-20)',
        contractAddress: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
        decimals: 6,
      },
      {
        symbol: 'USDD',
        name: 'Decentralized USD (TRC-20)',
        contractAddress: 'TPYmHEhy5n8TCEfYGqW2rPxsghSfzghPDn',
        decimals: 18,
      },
      {
        symbol: 'JST',
        name: 'JUST (TRC-20)',
        contractAddress: 'TCFLL5dx5ZJdKnWuesXxi1VPwjLVmWZZy9',
        decimals: 18,
      },
    ],
  },
  shasta: {
    id: 'shasta',
    name: 'TRON Shasta Testnet',
    shortName: 'Shasta',
    chainLabel: 'Shasta Testnet',
    rpcUrl: 'https://api.shasta.trongrid.io',
    explorerUrl: 'https://shasta.tronscan.org/#',
    faucetUrl: 'https://shasta.tronex.io/',
    isTestnet: true,
    defaultTrc20Tokens: [
      {
        symbol: 'USDT',
        name: 'Shasta Test USDT (TRC-20)',
        contractAddress: 'TG3XXyExBkPp9nzdajDZsozEu4BkaSJozs',
        decimals: 6,
      },
    ],
  },
  nile: {
    id: 'nile',
    name: 'TRON Nile Testnet',
    shortName: 'Nile',
    chainLabel: 'Nile Testnet',
    rpcUrl: 'https://nile.trongrid.io',
    explorerUrl: 'https://nile.tronscan.org/#',
    faucetUrl: 'https://nileex.io/join/getJoinPage',
    isTestnet: true,
    defaultTrc20Tokens: [
      {
        symbol: 'USDT',
        name: 'Nile Test USDT (TRC-20)',
        contractAddress: 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf',
        decimals: 6,
      },
    ],
  },
};

export const TRONLINK_INSTALL_URL = 'https://www.tronlink.org/';

export const SAMPLE_TRON_WATCH_ADDRESSES: Record<TronNetworkId, { label: string; address: string }> = {
  mainnet: {
    label: 'TRON USDT Treasury (Read-Only Demo)',
    address: 'TKHuVq1oKVruCGLvqVexFs6dawKv6fQgFs',
  },
  shasta: {
    label: 'Shasta Testnet Faucet Reserve',
    address: 'TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeL',
  },
  nile: {
    label: 'Nile Testnet Validator Watch',
    address: 'TJRabPrwbZy45sbavfcjinPJC18kjpRTv8',
  },
};

export function detectTronNetworkFromHost(host?: string | null): TronNetworkId {
  const lower = (host || '').toLowerCase();
  if (lower.includes('shasta')) return 'shasta';
  if (lower.includes('nile')) return 'nile';
  return 'mainnet';
}

export function getTronExplorerAddressUrl(address: string, network: TronNetworkId): string {
  const base = TRON_NETWORKS[network]?.explorerUrl || TRON_NETWORKS.mainnet.explorerUrl;
  return `${base}/address/${address}`;
}

export function getTronExplorerTxUrl(txId: string, network: TronNetworkId): string {
  const base = TRON_NETWORKS[network]?.explorerUrl || TRON_NETWORKS.mainnet.explorerUrl;
  return `${base}/transaction/${txId}`;
}

export function getTronExplorerContractUrl(contractAddress: string, network: TronNetworkId): string {
  const base = TRON_NETWORKS[network]?.explorerUrl || TRON_NETWORKS.mainnet.explorerUrl;
  return `${base}/contract/${contractAddress}`;
}
