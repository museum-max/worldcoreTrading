import { TRON_NETWORKS, TronNetworkConfig, TronNetworkId, TronTokenPreset } from '../config/tronNetwork.ts';
import {
  isValidTronAddress,
  tronBase58ToHex,
  tronHexToBase58,
  tronAddressToAbiParam,
  TronAccountTelemetry,
  TronTokenBalance,
  TronTransactionRecord,
} from '../utils/tronWallet.ts';

function getTronHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const apiKey = process.env.TRONGRID_API_KEY;
  if (apiKey) {
    headers['TRON-PRO-API-KEY'] = apiKey;
  }
  return headers;
}

async function fetchTronJson(
  url: string,
  options: { method?: 'GET' | 'POST'; body?: any; timeoutMs?: number } = {}
): Promise<any> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 5500);
  try {
    const res = await fetch(url, {
      method: options.method || 'GET',
      headers: getTronHeaders(),
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`TRON RPC HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchTronRpcWithFallback(
  network: TronNetworkConfig,
  apiPath: string,
  options: { method?: 'GET' | 'POST'; body?: any; timeoutMs?: number } = {}
): Promise<any> {
  const endpoints = [network.rpcUrl, ...(network.fallbackRpcUrls || [])];
  let lastErr: Error | null = null;
  for (const base of endpoints) {
    try {
      return await fetchTronJson(`${base}${apiPath}`, options);
    } catch (err: any) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastErr || new Error('All TRON RPC endpoints failed');
}

const telemetryCache = new Map<TronNetworkId, { expiresAt: number; data: any }>();

function formatUnits(rawBigInt: bigint, decimals: number, maxFraction = 6): string {
  const safeDec = Math.max(0, Math.min(18, decimals));
  if (safeDec === 0) return rawBigInt.toString();
  const divisor = 10n ** BigInt(safeDec);
  const whole = rawBigInt / divisor;
  const rem = rawBigInt % divisor;
  if (rem === 0n) return `${whole.toString()}.00`;
  const fracFull = rem.toString().padStart(safeDec, '0');
  const trimmed = fracFull.slice(0, Math.min(safeDec, maxFraction)).replace(/0+$/, '');
  const finalFrac = trimmed.length >= 2 ? trimmed : fracFull.slice(0, 2);
  return `${whole.toString()}.${finalFrac}`;
}

function decodeAbiString(hexStr?: string): string | null {
  if (!hexStr) return null;
  const clean = hexStr.replace(/^0x/i, '');
  if (clean.length < 64) return null;
  try {
    // Dynamic ABI string: offset (32B) + length (32B) + utf8 bytes
    if (clean.length >= 128) {
      const len = parseInt(clean.slice(64, 128), 16);
      if (Number.isFinite(len) && len > 0 && len <= 64 && clean.length >= 128 + len * 2) {
        const bytesHex = clean.slice(128, 128 + len * 2);
        return Buffer.from(bytesHex, 'hex').toString('utf8').replace(/\0/g, '').trim() || null;
      }
    }
    // Fixed bytes32 fallback
    return Buffer.from(clean.slice(0, 64), 'hex').toString('utf8').replace(/\0/g, '').trim() || null;
  } catch {
    return null;
  }
}

async function queryTrc20Balance(
  network: TronNetworkConfig,
  walletAddress: string,
  token: TronTokenPreset
): Promise<TronTokenBalance> {
  const abiParam = tronAddressToAbiParam(walletAddress);
  if (!abiParam) {
    return {
      symbol: token.symbol,
      name: token.name,
      contractAddress: token.contractAddress,
      decimals: token.decimals,
      balanceFormatted: '0.00',
      rawBalance: '0',
    };
  }

  try {
    const res = await fetchTronRpcWithFallback(network, '/wallet/triggerconstantcontract', {
      method: 'POST',
      body: {
        owner_address: walletAddress,
        contract_address: token.contractAddress,
        function_selector: 'balanceOf(address)',
        parameter: abiParam,
        visible: true,
      },
      timeoutMs: 4500,
    });
    const hexResult = res?.constant_result?.[0];
    if (typeof hexResult === 'string' && hexResult.length > 0) {
      const raw = BigInt('0x' + hexResult);
      return {
        symbol: token.symbol,
        name: token.name,
        contractAddress: token.contractAddress,
        decimals: token.decimals,
        balanceFormatted: formatUnits(raw, token.decimals, 4),
        rawBalance: raw.toString(),
      };
    }
  } catch {
    // Non-blocking fallback for unavailable TRC-20 contract
  }

  return {
    symbol: token.symbol,
    name: token.name,
    contractAddress: token.contractAddress,
    decimals: token.decimals,
    balanceFormatted: '0.00',
    rawBalance: '0',
  };
}

async function resolveCustomTrc20Preset(
  network: TronNetworkConfig,
  walletAddress: string,
  contractAddress: string
): Promise<TronTokenPreset> {
  let symbol = 'TRC20';
  let decimals = 6;
  try {
    const [symRes, decRes] = await Promise.allSettled([
      fetchTronRpcWithFallback(network, '/wallet/triggerconstantcontract', {
        method: 'POST',
        body: {
          owner_address: walletAddress,
          contract_address: contractAddress,
          function_selector: 'symbol()',
          parameter: '',
          visible: true,
        },
        timeoutMs: 3500,
      }),
      fetchTronRpcWithFallback(network, '/wallet/triggerconstantcontract', {
        method: 'POST',
        body: {
          owner_address: walletAddress,
          contract_address: contractAddress,
          function_selector: 'decimals()',
          parameter: '',
          visible: true,
        },
        timeoutMs: 3500,
      }),
    ]);

    if (symRes.status === 'fulfilled') {
      const decodedSym = decodeAbiString(symRes.value?.constant_result?.[0]);
      if (decodedSym) symbol = decodedSym;
    }
    if (decRes.status === 'fulfilled' && decRes.value?.constant_result?.[0]) {
      const parsedDec = Number(BigInt('0x' + decRes.value.constant_result[0]));
      if (Number.isFinite(parsedDec) && parsedDec >= 0 && parsedDec <= 18) {
        decimals = parsedDec;
      }
    }
  } catch {
    // Keep sensible defaults
  }

  return {
    symbol,
    name: `${symbol} (Custom TRC-20)`,
    contractAddress,
    decimals,
  };
}

export async function fetchTronNetworkTelemetry(networkId: TronNetworkId = 'mainnet') {
  const network = TRON_NETWORKS[networkId] || TRON_NETWORKS.mainnet;
  const cached = telemetryCache.get(network.id);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const block = await fetchTronRpcWithFallback(network, '/wallet/getnowblock', {
      method: 'POST',
      body: {},
      timeoutMs: 4500,
    });
    const rawHeader = block?.block_header?.raw_data;
    const blockNumber = typeof rawHeader?.number === 'number' ? rawHeader.number : null;
    const timestamp = typeof rawHeader?.timestamp === 'number' ? rawHeader.timestamp : null;
    const witnessHex = rawHeader?.witness_address;
    const witnessAddress = typeof witnessHex === 'string' ? tronHexToBase58(witnessHex) : null;

    const payload = {
      online: Boolean(blockNumber),
      network: network.id,
      networkName: network.name,
      rpcUrl: network.rpcUrl,
      explorerUrl: network.explorerUrl,
      blockNumber,
      blockId: block?.blockID || null,
      timestamp,
      witnessAddress,
      checkedAt: new Date().toISOString(),
    };
    if (payload.online) {
      telemetryCache.set(network.id, { expiresAt: Date.now() + 8000, data: payload });
    }
    return payload;
  } catch (err: any) {
    return {
      online: false,
      network: network.id,
      networkName: network.name,
      rpcUrl: network.rpcUrl,
      explorerUrl: network.explorerUrl,
      blockNumber: null,
      blockId: null,
      timestamp: null,
      witnessAddress: null,
      checkedAt: new Date().toISOString(),
      error: err?.message || 'TRON FullNode telemetry temporarily unreachable',
    };
  }
}

export async function fetchTronAccountTelemetry(
  address: string,
  networkId: TronNetworkId = 'mainnet',
  customTrc20Contract?: string
): Promise<TronAccountTelemetry> {
  const cleanAddress = address.trim();
  if (!isValidTronAddress(cleanAddress)) {
    throw new Error('Invalid TRON Base58Check address (expected 34-character T... address).');
  }

  const network = TRON_NETWORKS[networkId] || TRON_NETWORKS.mainnet;
  const hexAddress = tronBase58ToHex(cleanAddress) || '';

  const [accountRes, resourceRes, netTelemetryRes, txRes] = await Promise.allSettled([
    fetchTronRpcWithFallback(network, '/wallet/getaccount', {
      method: 'POST',
      body: { address: cleanAddress, visible: true },
      timeoutMs: 5000,
    }),
    fetchTronRpcWithFallback(network, '/wallet/getaccountresource', {
      method: 'POST',
      body: { address: cleanAddress, visible: true },
      timeoutMs: 5000,
    }),
    fetchTronNetworkTelemetry(network.id),
    fetchTronJson(`${network.rpcUrl}/v1/accounts/${encodeURIComponent(cleanAddress)}/transactions?limit=8`, {
      method: 'GET',
      timeoutMs: 5000,
    }),
  ]);

  const accountData = accountRes.status === 'fulfilled' ? accountRes.value || {} : {};
  const resourceData = resourceRes.status === 'fulfilled' ? resourceRes.value || {} : {};
  const netTelemetry = netTelemetryRes.status === 'fulfilled' ? netTelemetryRes.value : null;
  const txData = txRes.status === 'fulfilled' ? txRes.value || {} : {};

  const activated = Boolean(
    accountData.address || accountData.create_time || typeof accountData.balance === 'number'
  );
  const balanceSun = BigInt(Math.max(0, Math.floor(Number(accountData.balance || 0))));
  const trxBalance = formatUnits(balanceSun, 6, 6);

  let stakedSun = 0n;
  if (Array.isArray(accountData.frozenV2)) {
    for (const entry of accountData.frozenV2) {
      if (entry?.amount) {
        stakedSun += BigInt(Math.max(0, Math.floor(Number(entry.amount))));
      }
    }
  }
  if (Array.isArray(accountData.frozen)) {
    for (const entry of accountData.frozen) {
      if (entry?.frozen_balance) {
        stakedSun += BigInt(Math.max(0, Math.floor(Number(entry.frozen_balance))));
      }
    }
  }
  if (accountData.account_resource?.frozen_balance_for_energy?.frozen_balance) {
    stakedSun += BigInt(
      Math.max(0, Math.floor(Number(accountData.account_resource.frozen_balance_for_energy.frozen_balance)))
    );
  }
  const stakedTrx = formatUnits(stakedSun, 6, 4);

  const freeNetLimit = Number(resourceData.freeNetLimit || 600);
  const freeNetUsed = Number(resourceData.freeNetUsed || 0);
  const netLimit = Number(resourceData.NetLimit || 0);
  const netUsed = Number(resourceData.NetUsed || 0);
  const bandwidthLimit = freeNetLimit + netLimit;
  const bandwidthUsed = freeNetUsed + netUsed;
  const energyLimit = Number(resourceData.EnergyLimit || 0);
  const energyUsed = Number(resourceData.EnergyUsed || 0);

  const tokenPresets = [...network.defaultTrc20Tokens];
  if (
    customTrc20Contract &&
    isValidTronAddress(customTrc20Contract) &&
    !tokenPresets.some((t) => t.contractAddress === customTrc20Contract)
  ) {
    const customPreset = await resolveCustomTrc20Preset(network, cleanAddress, customTrc20Contract);
    tokenPresets.unshift(customPreset);
  }

  const trc20Balances: TronTokenBalance[] = [];
  if (process.env.TRONGRID_API_KEY) {
    trc20Balances.push(
      ...(await Promise.all(tokenPresets.map((token) => queryTrc20Balance(network, cleanAddress, token))))
    );
  } else {
    for (const token of tokenPresets) {
      trc20Balances.push(await queryTrc20Balance(network, cleanAddress, token));
    }
  }

  const recentTransactions: TronTransactionRecord[] = [];
  if (Array.isArray(txData?.data)) {
    for (const item of txData.data.slice(0, 8)) {
      const contract = item?.raw_data?.contract?.[0];
      const val = contract?.parameter?.value || {};
      const retStatus = item?.ret?.[0]?.contractRet || 'CONFIRMED';
      const rawAmount = typeof val.amount === 'number' ? formatUnits(BigInt(val.amount), 6, 4) : undefined;
      recentTransactions.push({
        txId: String(item.txID || ''),
        timestamp: Number(item.block_timestamp || item?.raw_data?.timestamp || Date.now()),
        type: String(contract?.type || 'Transaction'),
        status: retStatus === 'SUCCESS' ? 'SUCCESS' : retStatus === 'CONFIRMED' ? 'CONFIRMED' : 'FAILED',
        amountTrx: rawAmount,
        from: typeof val.owner_address === 'string' ? tronHexToBase58(val.owner_address) || val.owner_address : undefined,
        to: typeof val.to_address === 'string' ? tronHexToBase58(val.to_address) || val.to_address : undefined,
      });
    }
  }

  const blockNumber = typeof netTelemetry?.blockNumber === 'number' ? netTelemetry.blockNumber : null;
  const online = accountRes.status === 'fulfilled' || Boolean(netTelemetry?.online);

  return {
    address: cleanAddress,
    hexAddress,
    network: network.id,
    activated,
    trxBalance,
    trxBalanceSun: balanceSun.toString(),
    stakedTrx,
    bandwidthUsed,
    bandwidthLimit,
    energyUsed,
    energyLimit,
    trc20Balances,
    recentTransactions,
    blockNumber,
    online,
    fetchedAt: new Date().toISOString(),
    ...(!online ? { error: 'TRON RPC node is temporarily unreachable. Showing standby telemetry.' } : {}),
  };
}
