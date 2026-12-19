import express from 'express';
import fs from 'fs';
import path from 'path';
import { Type, ThinkingLevel } from '@google/genai';
import { requireAuth, requireAdmin, optionalAuth, AuthRequest } from '../middleware/auth.ts';
import {
  getOrCreateUser,
  getUser,
  updateUserBalances,
  updateUserWallet,
  updateUserRole,
  createRewardCampaignAdmin,
  updateRewardCampaignAdmin,
  deleteRewardCampaignAdmin,
  getAllUsers,
  getUserTrades,
  getAllTrades,
  recordTrade,
  getUserWatchlist,
  toggleWatchlist,
  getCampaigns,
  getUserClaimedRewards,
  claimUserReward,
  addAdminLog,
  getAdminLogsList,
  getUserAlerts,
  createPriceAlert,
  deletePriceAlert,
  markAlertTriggered,
  resetPriceAlert,
  getLeaderboardEntries,
  getPlatformMaintenanceState,
  setPlatformMaintenanceState,
  ensureUserCtContractAddress,
  backfillAllCtTraders,
  getCtTradersRegistry,
} from '../db/users.ts';
import { getGeminiClient } from './gemini.ts';
import { getFallbackNews } from './newsFallback.ts';
import { getFallbackSentiment } from '../data/fallbackSentiment.ts';
import { NFT_CATALOG } from '../data/nftCatalog.ts';
import {
  CORETOKEN_SPEC,
  CORETOKEN_ERC20_ABI,
  CORETOKEN_SOLIDITY_SOURCE,
  CORETOKEN_COMPILER_METADATA,
  isValidEthereumAddress,
  toChecksumAddress,
  encodeConstructorAddressArg,
  evaluateCoreTokenSpecChecks,
  verifySepoliaContractDirectRpc,
  fetchSepoliaChainTelemetryDirectRpc,
} from '../config/coreTokenContract.ts';
import { isCtTradeSymbol } from '../utils/ctContractAddress.ts';
import {
  INITIAL_MARKETS,
  getLiveMarketsSnapshot,
  getCachedMarketAsset,
  getLiveOrderBook,
  getLiveRecentTrades,
  getLiveCandles,
} from './marketFeed.ts';
import { TronNetworkId } from '../config/tronNetwork.ts';
import { isValidTronAddress } from '../utils/tronWallet.ts';
import { fetchTronNetworkTelemetry, fetchTronAccountTelemetry } from './tronRpc.ts';

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export const apiRouter = express.Router();
apiRouter.use(express.json());

// Ensure all historical CT traders in Cloud SQL are assigned a deterministic EIP-55 CT contract address
setTimeout(() => {
  backfillAllCtTraders().catch((err) => {
    console.warn('Initial CT trader backfill notice:', err instanceof Error ? err.message : err);
  });
}, 1500).unref();

// Health Check
apiRouter.get('/health', async (_req, res) => {
  try {
    res.json({
      status: 'operational',
      database: 'Cloud SQL PostgreSQL (Developer Edition)',
      engine: 'Drizzle ORM',
      time: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ status: 'degraded', error: err.message });
  }
});

// Markets list (live multi-provider crypto + equity feeds with deterministic fallback)
apiRouter.get('/markets', async (_req, res) => {
  try {
    const markets = await getLiveMarketsSnapshot();
    res.json({ markets, updatedAt: new Date().toISOString() });
  } catch (err: any) {
    console.warn('Markets snapshot fallback:', err?.message || err);
    res.json({ markets: Object.values(INITIAL_MARKETS), isFallback: true });
  }
});

// Order book snapshot
apiRouter.get('/orderbook/:symbol', async (req, res) => {
  try {
    const symbol = decodeURIComponent(req.params.symbol || 'BTC/USDT');
    const book = await getLiveOrderBook(symbol);
    res.json(book);
  } catch (err: any) {
    console.warn('Orderbook fallback:', err?.message || err);
    const symbol = decodeURIComponent(req.params.symbol || 'BTC/USDT');
    const market = getCachedMarketAsset(symbol);
    res.json({
      symbol,
      lastPrice: market.price,
      spread: +(market.price * 0.0004).toFixed(market.price < 10 ? 4 : 2),
      bids: [],
      asks: [],
      timestamp: Date.now(),
      source: 'fallback',
    });
  }
});

// Recent trades
apiRouter.get('/trades/recent/:symbol', async (req, res) => {
  try {
    const symbol = decodeURIComponent(req.params.symbol || 'BTC/USDT');
    const data = await getLiveRecentTrades(symbol);
    res.json(data);
  } catch (err: any) {
    console.warn('Recent trades fallback:', err?.message || err);
    res.json({ trades: [], source: 'fallback' });
  }
});

// Historical OHLCV candles for live TradingView chart
apiRouter.get('/candles/:symbol', async (req, res) => {
  try {
    const symbol = decodeURIComponent(req.params.symbol || 'BTC/USDT');
    const timeframe = typeof req.query.timeframe === 'string' ? req.query.timeframe : '15m';
    const limit = parseInt(String(req.query.limit || '360'), 10);
    const data = await getLiveCandles(symbol, timeframe, Number.isFinite(limit) ? limit : 360);
    res.json(data);
  } catch (err: any) {
    console.warn('Candles endpoint fallback:', err?.message || err);
    res.json({ candles: [], volumes: [], source: 'simulated' });
  }
});

// Auth Sync / Upsert user profile in Cloud SQL
apiRouter.post('/auth/sync', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid || req.body?.uid;
    if (!uid) {
      return res.status(400).json({ error: 'UID is required for synchronization' });
    }

    const { displayName, photoURL, walletAddress } = req.body || {};
    const verifiedEmail = req.user?.email;
    const rawBodyEmail = typeof req.body?.email === 'string' ? req.body.email : undefined;
    // Never accept unverified admin email claims from raw request body
    const safeEmail = verifiedEmail || (rawBodyEmail?.trim().toLowerCase() === 'joaquineleonardo@gmail.com' ? undefined : rawBodyEmail);
    const allowAdminBootstrap = Boolean(
      req.user?.firebaseVerified &&
      req.user?.emailVerified &&
      verifiedEmail?.trim().toLowerCase() === 'joaquineleonardo@gmail.com'
    );

    let user = await getOrCreateUser(
      uid,
      safeEmail,
      req.user?.name || displayName,
      req.user?.picture || photoURL,
      req.user?.walletAddress || walletAddress,
      allowAdminBootstrap
    );
    if (!user.ctContractAddress) {
      const ctRes = await ensureUserCtContractAddress(uid, { forceIfNoTrades: false });
      if (ctRes.ctContractAddress) {
        user = { ...user, ctContractAddress: ctRes.ctContractAddress };
      }
    }
    res.json({ success: true, user });
  } catch (error: any) {
    console.error('Error syncing user:', error);
    res.status(500).json({ error: error.message || 'Failed to sync user' });
  }
});

// Get user profile & balances
apiRouter.get('/user/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const allowAdminBootstrap = Boolean(
      req.user?.firebaseVerified &&
      req.user?.emailVerified &&
      req.user?.email?.trim().toLowerCase() === 'joaquineleonardo@gmail.com'
    );

    let user = await getUser(uid);
    if (!user || (allowAdminBootstrap && user.role !== 'admin')) {
      user = await getOrCreateUser(
        uid,
        req.user?.email,
        req.user?.name,
        req.user?.picture,
        req.user?.walletAddress,
        allowAdminBootstrap
      );
    }

    if (user && !user.ctContractAddress) {
      const ctRes = await ensureUserCtContractAddress(uid, { forceIfNoTrades: false });
      if (ctRes.ctContractAddress) {
        user = { ...user, ctContractAddress: ctRes.ctContractAddress };
      }
    }

    res.json({ user });
  } catch (error: any) {
    console.error('Error fetching profile:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch user profile' });
  }
});

// Reset demo balance
apiRouter.post('/user/reset-balance', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const updated = await updateUserBalances(uid, {
      demoUsdBalance: '100000.00',
      demoEthBalance: '10.00',
      demoCtBalance: '25000.00',
    });
    res.json({ success: true, user: updated });
  } catch (error: any) {
    console.error('Error resetting balance:', error);
    res.status(500).json({ error: error.message || 'Failed to reset balance' });
  }
});

// CoreToken (CT) ERC-20 Smart Contract & Market Spec
apiRouter.get('/token/coretoken', (_req, res) => {
  const ctMarket = getCachedMarketAsset('CT/USDT');
  res.json({
    ...CORETOKEN_SPEC,
    compilerMetadata: CORETOKEN_COMPILER_METADATA,
    abiSummary: CORETOKEN_ERC20_ABI.map((item) => ({
      name: 'name' in item ? item.name : 'constructor',
      type: item.type,
      stateMutability: 'stateMutability' in item ? item.stateMutability : undefined,
    })),
    market: ctMarket,
  });
});

function readFlattenedCoreTokenSource(): string {
  const flattenedPath = path.resolve(process.cwd(), 'CoreToken_flattened.sol');
  if (fs.existsSync(flattenedPath)) {
    return fs.readFileSync(flattenedPath, 'utf-8');
  }
  return CORETOKEN_SOLIDITY_SOURCE;
}

// Serve flattened Solidity source for Etherscan / Sourcify contract verification
apiRouter.get('/token/coretoken/flattened', (req, res) => {
  try {
    const source = readFlattenedCoreTokenSource();
    const isDownload = req.query.download === '1' || req.query.download === 'true';
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    if (isDownload) {
      res.setHeader('Content-Disposition', 'attachment; filename="CoreToken_flattened.sol"');
    }
    res.send(source);
  } catch (error: any) {
    console.error('Error reading flattened CoreToken source:', error);
    res.status(500).json({ error: error.message || 'Failed to read CoreToken_flattened.sol' });
  }
});

// Return complete compiler settings, flattened Solidity, ABI, and ABI-encoded constructor args
apiRouter.get('/token/coretoken/verification-bundle', (req, res) => {
  try {
    const rawTreasury =
      typeof req.query.treasury === 'string' ? req.query.treasury.trim() : '';
    if (rawTreasury && !isValidEthereumAddress(rawTreasury)) {
      return res.status(400).json({ error: 'Invalid Ethereum treasury address format.' });
    }

    const treasuryAddress = rawTreasury
      ? toChecksumAddress(rawTreasury)
      : CORETOKEN_SPEC.treasuryAddress;
    const constructorArgumentsAbiEncoded = encodeConstructorAddressArg(treasuryAddress);
    const flattenedSourceCode = readFlattenedCoreTokenSource();

    res.json({
      success: true,
      contractName: CORETOKEN_COMPILER_METADATA.contractName,
      compiler: CORETOKEN_COMPILER_METADATA,
      chain: {
        chainId: CORETOKEN_SPEC.chain.chainId,
        name: CORETOKEN_SPEC.chain.name,
        explorerUrl: CORETOKEN_SPEC.chain.explorerUrl,
      },
      defaultContractAddress: CORETOKEN_SPEC.contractAddress,
      treasuryAddress,
      constructorArgumentsAbiEncoded,
      abi: CORETOKEN_ERC20_ABI,
      sourceCode: CORETOKEN_SOLIDITY_SOURCE,
      flattenedSourceCode,
      verificationLinks: {
        etherscanVerify: `${CORETOKEN_SPEC.chain.explorerUrl}/verifyContract`,
        sourcifyLookup: 'https://sourcify.dev/#/lookup',
      },
    });
  } catch (error: any) {
    console.error('Error building CoreToken verification bundle:', error);
    res.status(500).json({ error: error.message || 'Failed to build verification bundle' });
  }
});

async function lookupEtherscanSepoliaSource(checksumAddress: string): Promise<{
  verified: boolean | null;
  contractName: string | null;
  compilerVersion: string | null;
}> {
  const apiKey = process.env.ETHERSCAN_API_KEY?.trim();
  if (!apiKey) {
    return { verified: null, contractName: null, compilerVersion: null };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://api.etherscan.io/v2/api?chainid=11155111&module=contract&action=getsourcecode&address=${checksumAddress}&apikey=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      return { verified: null, contractName: null, compilerVersion: null };
    }
    const json = await response.json().catch(() => null);
    const entry = Array.isArray(json?.result) ? json.result[0] : null;
    if (!entry) {
      return { verified: null, contractName: null, compilerVersion: null };
    }
    const hasSource =
      typeof entry.SourceCode === 'string' && entry.SourceCode.trim().length > 0;
    return {
      verified: hasSource,
      contractName: entry.ContractName ? String(entry.ContractName) : null,
      compilerVersion: entry.CompilerVersion ? String(entry.CompilerVersion) : null,
    };
  } catch {
    return { verified: null, contractName: null, compilerVersion: null };
  } finally {
    clearTimeout(timer);
  }
}

// Server-side Ethereum Sepolia contract verification (JSON-RPC + Sourcify v2 + optional Etherscan + Spec Parity)
apiRouter.get('/token/sepolia/verify', async (req, res) => {
  try {
    const rawAddress =
      typeof req.query.address === 'string' ? req.query.address.trim() : '';
    const rawTreasury =
      typeof req.query.treasury === 'string' ? req.query.treasury.trim() : '';

    if (!isValidEthereumAddress(rawAddress)) {
      return res.status(400).json({
        error: 'Valid 0x Ethereum contract address (42 hex characters) is required.',
      });
    }
    if (rawTreasury && !isValidEthereumAddress(rawTreasury)) {
      return res.status(400).json({
        error: 'Invalid Ethereum treasury address format.',
      });
    }

    const checksumAddress = toChecksumAddress(rawAddress);
    const [verification, etherscan] = await Promise.all([
      verifySepoliaContractDirectRpc(rawAddress, rawTreasury || null, 'server'),
      lookupEtherscanSepoliaSource(checksumAddress),
    ]);

    const enriched = {
      ...verification,
      etherscanVerified: etherscan.verified,
      etherscanContractName: etherscan.contractName,
      etherscanCompilerVersion: etherscan.compilerVersion,
      specChecks: evaluateCoreTokenSpecChecks({
        validEip55Checksum: verification.validEip55Checksum,
        hasBytecode: verification.hasBytecode,
        name: verification.name,
        symbol: verification.symbol,
        decimals: verification.decimals,
        totalSupplyRaw: verification.totalSupplyRaw,
        maxSupplyRaw: verification.maxSupplyRaw,
        sourcifyStatus: verification.sourcifyStatus,
        etherscanVerified: etherscan.verified,
      }),
    };

    res.json(enriched);
  } catch (error: any) {
    console.error('Error verifying Sepolia contract:', error);
    res.status(500).json({ error: error.message || 'Failed to verify Sepolia contract' });
  }
});

// Server-side Ethereum Sepolia telemetry proxy
apiRouter.get('/token/sepolia/telemetry', async (req, res) => {
  try {
    const rawAddress =
      typeof req.query.address === 'string' ? req.query.address.trim() : '';
    if (rawAddress && !isValidEthereumAddress(rawAddress)) {
      return res.status(400).json({ error: 'Invalid Ethereum contract address format.' });
    }
    const target = rawAddress
      ? toChecksumAddress(rawAddress)
      : CORETOKEN_SPEC.contractAddress;
    const telemetry = await fetchSepoliaChainTelemetryDirectRpc(target);
    res.json(telemetry);
  } catch (error: any) {
    console.error('Error fetching Sepolia telemetry:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch Sepolia telemetry' });
  }
});

// Get the authenticated user's deterministic CT trading contract address (if assigned or backfilled)
apiRouter.get('/token/ct-contract/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const result = await ensureUserCtContractAddress(uid, { forceIfNoTrades: false });
    res.json({
      ctContractAddress: result.ctContractAddress,
      newlyAssigned: result.newlyAssigned,
      hasCtTrades: result.hasCtTrades,
      masterContractAddress: CORETOKEN_SPEC.contractAddress,
      chainId: CORETOKEN_SPEC.chain.chainId,
      network: CORETOKEN_SPEC.chain.name,
      standard: CORETOKEN_SPEC.standard,
    });
  } catch (error: any) {
    console.error('Error fetching user CT contract address:', error);
    res.status(500).json({ error: error.message || 'Failed to inspect CT trading contract' });
  }
});

// Provision a deterministic CT trading contract address for the authenticated user
apiRouter.post('/token/ct-contract/provision', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const result = await ensureUserCtContractAddress(uid, { forceIfNoTrades: true });
    const updatedUser = await getUser(uid);
    res.json({
      success: true,
      ctContractAddress: result.ctContractAddress,
      newlyAssigned: result.newlyAssigned,
      hasCtTrades: result.hasCtTrades,
      masterContractAddress: CORETOKEN_SPEC.contractAddress,
      chainId: CORETOKEN_SPEC.chain.chainId,
      network: CORETOKEN_SPEC.chain.name,
      user: updatedUser,
    });
  } catch (error: any) {
    console.error('Error provisioning user CT contract address:', error);
    res.status(500).json({ error: error.message || 'Failed to provision CT trading contract' });
  }
});

// Synchronize simulated demo CoreToken (CT) balance when locking, claiming yield, or unstaking in Firestore
apiRouter.post('/staking/sync-balance', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { action, amountCt, yieldCt = 0, tierLabel, lockDays } = req.body || {};

    if (!['lock', 'claim', 'unstake', 'rollback'].includes(action)) {
      return res.status(400).json({ error: 'Invalid staking action. Expected lock, claim, unstake, or rollback.' });
    }

    const parsedAmount = Number(amountCt);
    const parsedYield = Number(yieldCt || 0);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 10000000) {
      return res.status(400).json({ error: 'Invalid CT token amount.' });
    }
    if (!Number.isFinite(parsedYield) || parsedYield < 0 || parsedYield > 1000000) {
      return res.status(400).json({ error: 'Invalid yield CT amount.' });
    }

    let user = await getUser(uid);
    if (!user) {
      user = await getOrCreateUser(
        uid,
        req.user?.email,
        req.user?.name,
        req.user?.picture,
        req.user?.walletAddress
      );
    }

    const currentCt = parseFloat(user.demoCtBalance || '0');
    let nextCt = currentCt;

    if (action === 'lock') {
      if (currentCt + 1e-6 < parsedAmount) {
        return res.status(400).json({
          error: `Insufficient simulated CoreToken (CT) balance. Available: ${currentCt.toLocaleString()} CT.`,
        });
      }
      nextCt = Math.max(0, currentCt - parsedAmount);
      await addAdminLog(
        uid,
        'CT_STAKE_LOCKED',
        `User ${uid} locked ${parsedAmount.toFixed(4)} demo CT in ${tierLabel || 'CT Vault'} (${lockDays || 30}d).`
      );
    } else if (action === 'claim') {
      if (parsedAmount > 1000000) {
        return res.status(400).json({ error: 'Claimable simulated yield exceeds single-claim limit.' });
      }
      nextCt = currentCt + parsedAmount;
      await addAdminLog(
        uid,
        'CT_STAKE_YIELD_CLAIMED',
        `User ${uid} claimed +${parsedAmount.toFixed(4)} demo CT staking yield.`
      );
    } else if (action === 'unstake') {
      nextCt = currentCt + parsedAmount + parsedYield;
      await addAdminLog(
        uid,
        'CT_STAKE_UNSTAKED',
        `User ${uid} unstaked ${parsedAmount.toFixed(4)} demo CT (+${parsedYield.toFixed(4)} yield).`
      );
    } else if (action === 'rollback') {
      nextCt = currentCt + parsedAmount;
    }

    const updatedUser = await updateUserBalances(uid, {
      demoCtBalance: nextCt.toFixed(4),
    });

    res.json({
      success: true,
      user: updatedUser,
      demoCtBalance: updatedUser?.demoCtBalance || nextCt.toFixed(4),
    });
  } catch (error: any) {
    console.error('Error syncing CT staking balance:', error);
    res.status(500).json({ error: error.message || 'Failed to synchronize CT staking balance' });
  }
});

// Deposit Simulated Paper USD
apiRouter.post('/user/deposit-demo', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const rawAmount = parseFloat(req.body?.amount);
    if (isNaN(rawAmount) || rawAmount < 100 || rawAmount > 1000000) {
      return res.status(400).json({ error: 'Deposit amount must be between $100 and $1,000,000 simulated USD.' });
    }

    let user = await getUser(uid);
    if (!user) {
      user = await getOrCreateUser(
        uid,
        req.user?.email,
        req.user?.name,
        req.user?.picture,
        req.user?.walletAddress
      );
    }

    const currentUsd = parseFloat(user.demoUsdBalance || '0');
    const newUsd = (currentUsd + rawAmount).toFixed(2);
    const updated = await updateUserBalances(uid, { demoUsdBalance: newUsd });

    await addAdminLog(
      uid,
      'DEMO_DEPOSIT',
      `User ${uid} credited +$${rawAmount.toLocaleString()} simulated USD (New balance: $${parseFloat(newUsd).toLocaleString()}).`
    );

    res.json({ success: true, user: updated });
  } catch (error: any) {
    console.error('Error crediting demo funds:', error);
    res.status(500).json({ error: error.message || 'Failed to credit simulated USD funds' });
  }
});

// Link Web3 Wallet Address in Realtime
apiRouter.post('/user/link-wallet', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { walletAddress } = req.body;
    if (!walletAddress || !walletAddress.startsWith('0x')) {
      return res.status(400).json({ error: 'Valid 0x Ethereum wallet address required' });
    }

    const updated = await updateUserWallet(uid, walletAddress);
    await addAdminLog(
      uid,
      'WALLET_LINKED',
      `User ${uid} bound Web3 wallet address ${walletAddress} in realtime (IP: ${req.ip || '127.0.0.1'}).`
    );
    res.json({ success: true, user: updated });
  } catch (error: any) {
    console.error('Error linking wallet:', error);
    res.status(500).json({ error: error.message || 'Failed to link wallet' });
  }
});

// NFT Catalog endpoint
apiRouter.get('/nft/catalog', (req, res) => {
  res.json({ catalog: NFT_CATALOG });
});

// Buy / Mint Sovereign NFT Relic
apiRouter.post('/nft/buy', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { nftId, currency } = req.body; // currency: 'CT' | 'ETH'

    const nft = NFT_CATALOG.find((n) => n.id === nftId);
    if (!nft) {
      return res.status(404).json({ error: 'NFT item not found in catalog' });
    }

    const user = await getUser(uid);
    if (!user) {
      return res.status(404).json({ error: 'User profile not found' });
    }

    let currentCt = parseFloat(user.demoCtBalance || '0');
    let currentEth = parseFloat(user.demoEthBalance || '0');

    let pricePaid = '';
    const selectedCurrency = currency === 'ETH' ? 'ETH' : 'CT';

    if (selectedCurrency === 'ETH') {
      if (currentEth < nft.priceEth) {
        return res.status(400).json({
          error: `Insufficient simulated ETH balance. You need ${nft.priceEth} ETH, but have ${currentEth.toFixed(4)} ETH.`,
        });
      }
      currentEth -= nft.priceEth;
      pricePaid = `${nft.priceEth} ETH`;
    } else {
      if (currentCt < nft.priceCt) {
        return res.status(400).json({
          error: `Insufficient simulated CT balance. You need ${nft.priceCt} CT, but have ${currentCt.toFixed(2)} CT.`,
        });
      }
      currentCt -= nft.priceCt;
      pricePaid = `${nft.priceCt} CT`;
    }

    // Update balances in Cloud SQL
    const updatedUser = await updateUserBalances(uid, {
      demoEthBalance: currentEth.toFixed(4),
      demoCtBalance: currentCt.toFixed(2),
    });

    const txHash =
      '0x' +
      Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('');

    const userNft = {
      id: `nft_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      userUid: uid,
      tokenId: nft.tokenId,
      name: nft.name,
      edition: nft.edition,
      collection: nft.collection,
      image: nft.image,
      rarity: nft.rarity,
      pricePaid,
      currency: selectedCurrency,
      txHash,
      ownerAddress:
        user.walletAddress || `0x${uid.substring(0, 10)}...${uid.substring(Math.max(0, uid.length - 4))}`,
      acquiredAt: new Date().toISOString(),
    };

    await addAdminLog(
      uid,
      'NFT_ACQUIRED',
      `User ${uid} acquired ${nft.name} (#${nft.tokenId}) for ${pricePaid} (Tx: ${txHash.slice(0, 10)}...).`
    );

    res.json({
      success: true,
      user: updatedUser,
      userNft,
      txHash,
    });
  } catch (error: any) {
    console.error('Error buying NFT:', error);
    res.status(500).json({ error: error.message || 'Failed to process NFT purchase' });
  }
});

// Execute paper trade
apiRouter.post('/orders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { symbol, type, side, price, amount } = req.body;

    if (!symbol || !type || !side || !price || !amount) {
      return res.status(400).json({ error: 'Missing required order fields' });
    }

    const numPrice = parseFloat(price);
    const numAmount = parseFloat(amount);
    if (isNaN(numPrice) || isNaN(numAmount) || numPrice <= 0 || numAmount <= 0) {
      return res.status(400).json({ error: 'Invalid price or amount' });
    }

    const total = (numPrice * numAmount).toFixed(2);
    const user = await getUser(uid);
    if (!user) {
      return res.status(404).json({ error: 'User profile not found' });
    }

    // Enforce Global Maintenance Mode: block non-admin order placement
    const platformStatus = await getPlatformMaintenanceState();
    if (platformStatus.maintenanceMode) {
      const normalizedEmail = req.user!.email?.trim().toLowerCase();
      const isVerifiedRootAdmin =
        Boolean(req.user!.firebaseVerified) &&
        !req.user!.isWeb3 &&
        normalizedEmail === 'joaquineleonardo@gmail.com' &&
        req.user!.emailVerified === true;
      const isVerifiedAdmin =
        Boolean(req.user!.firebaseVerified) &&
        !req.user!.isWeb3 &&
        (user.role === 'admin' || isVerifiedRootAdmin);

      if (!isVerifiedAdmin) {
        return res.status(503).json({
          error: 'Trading temporarily suspended: Platform Maintenance Mode is active.',
          maintenanceMode: true,
          maintenanceMessage: platformStatus.maintenanceMessage,
        });
      }
    }

    let currentUsd = parseFloat(user.demoUsdBalance || '0');
    let currentCt = parseFloat(user.demoCtBalance || '0');
    let currentEth = parseFloat(user.demoEthBalance || '0');

    // Handle demo balance updates
    if (side === 'buy') {
      if (currentUsd < parseFloat(total)) {
        return res.status(400).json({ error: 'Insufficient simulated USD demo balance' });
      }
      currentUsd -= parseFloat(total);

      if (symbol.startsWith('CT/')) {
        currentCt += numAmount;
      } else if (symbol.startsWith('ETH/')) {
        currentEth += numAmount;
      }
    } else {
      // Selling
      if (symbol.startsWith('CT/')) {
        if (currentCt < numAmount) {
          return res.status(400).json({ error: 'Insufficient simulated CoreToken (CT) balance' });
        }
        currentCt -= numAmount;
        currentUsd += parseFloat(total);
      } else if (symbol.startsWith('ETH/')) {
        if (currentEth < numAmount) {
          return res.status(400).json({ error: 'Insufficient simulated ETH balance' });
        }
        currentEth -= numAmount;
        currentUsd += parseFloat(total);
      } else {
        // generic selling demo gain
        currentUsd += parseFloat(total);
      }
    }

    // Update balances in Cloud SQL
    await updateUserBalances(uid, {
      demoUsdBalance: currentUsd.toFixed(2),
      demoCtBalance: currentCt.toFixed(2),
      demoEthBalance: currentEth.toFixed(2),
    });

    // Provision deterministic CT trading contract address whenever a user trades CoreToken (CT)
    const ctTrade = isCtTradeSymbol(symbol);
    let ctProvision: { ctContractAddress: string | null; newlyAssigned: boolean } = {
      ctContractAddress: user.ctContractAddress || null,
      newlyAssigned: false,
    };
    if (ctTrade) {
      const assigned = await ensureUserCtContractAddress(uid, { forceIfNoTrades: true });
      ctProvision = {
        ctContractAddress: assigned.ctContractAddress,
        newlyAssigned: assigned.newlyAssigned,
      };
    }

    // Record trade in Cloud SQL
    const trade = await recordTrade({
      userUid: uid,
      symbol,
      type,
      side,
      price: numPrice.toString(),
      amount: numAmount.toString(),
      total,
      status: type === 'limit' ? 'open' : 'filled',
      pnl: '0.00',
      ctContractAddress: ctTrade ? (ctProvision.ctContractAddress || undefined) : undefined,
    });

    res.json({
      success: true,
      trade,
      ctContractAddress: ctProvision.ctContractAddress,
      ctContractNewlyAssigned: ctProvision.newlyAssigned,
      updatedBalances: {
        demoUsdBalance: currentUsd.toFixed(2),
        demoCtBalance: currentCt.toFixed(2),
        demoEthBalance: currentEth.toFixed(2),
      },
    });
  } catch (error: any) {
    console.error('Error executing paper order:', error);
    res.status(500).json({ error: error.message || 'Failed to execute simulated order' });
  }
});

// Get user trade history
apiRouter.get('/orders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const trades = await getUserTrades(uid);
    res.json({ trades });
  } catch (error: any) {
    console.error('Error fetching orders:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch orders' });
  }
});

// Watchlist
apiRouter.get('/watchlist', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const list = await getUserWatchlist(uid);
    res.json({ watchlist: list.map((w) => w.symbol) });
  } catch (error: any) {
    console.error('Error getting watchlist:', error);
    res.status(500).json({ error: error.message || 'Failed to get watchlist' });
  }
});

apiRouter.post('/watchlist/toggle', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { symbol } = req.body;
    if (!symbol) {
      return res.status(400).json({ error: 'Symbol required' });
    }
    const result = await toggleWatchlist(uid, symbol);
    res.json(result);
  } catch (error: any) {
    console.error('Error toggling watchlist:', error);
    res.status(500).json({ error: error.message || 'Failed to toggle watchlist' });
  }
});

// Rewards
apiRouter.get('/rewards', async (_req, res) => {
  try {
    const campaigns = await getCampaigns();
    res.json({ campaigns });
  } catch (error: any) {
    console.error('Error fetching campaigns:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch campaigns' });
  }
});

apiRouter.get('/rewards/user', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const claimed = await getUserClaimedRewards(uid);
    res.json({ claimed });
  } catch (error: any) {
    console.error('Error fetching claimed rewards:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch claimed rewards' });
  }
});

apiRouter.post('/rewards/claim', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { campaignKey } = req.body;
    if (!campaignKey) {
      return res.status(400).json({ error: 'Campaign key required' });
    }

    const claimed = await claimUserReward(uid, campaignKey);
    const updatedUser = await getUser(uid);

    res.json({
      success: true,
      claimed,
      user: updatedUser,
    });
  } catch (error: any) {
    console.error('Error claiming reward:', error);
    res.status(400).json({ error: error.message || 'Failed to claim reward' });
  }
});

// Safe admin privilege status probe (returns 200 { isAdmin: boolean } without throwing 403 console errors on normal logins)
apiRouter.get('/auth/admin-status', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.user?.firebaseVerified || req.user.isWeb3) {
      return res.json({ isAdmin: false });
    }
    const normalizedEmail = req.user.email?.trim().toLowerCase();
    const isRootAdmin =
      normalizedEmail === 'joaquineleonardo@gmail.com' && req.user.emailVerified === true;

    let dbUser = await getUser(req.user.uid);
    if (!dbUser && isRootAdmin) {
      dbUser = await getOrCreateUser(
        req.user.uid,
        req.user.email,
        req.user.name,
        req.user.picture,
        undefined,
        true
      );
    }

    return res.json({
      isAdmin: Boolean(dbUser?.role === 'admin' || isRootAdmin),
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to check administrator status' });
  }
});

// Admin endpoints (Strictly protected by verified Firebase ID token + Admin RBAC)
apiRouter.get('/admin/session', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const dbUser = await getUser(req.user!.uid);
    res.json({
      isAdmin: true,
      admin: {
        uid: req.user!.uid,
        email: req.user?.email || dbUser?.email || '',
        displayName: dbUser?.displayName || req.user?.name || 'Administrator',
        role: 'admin',
      },
      verifiedAt: new Date().toISOString(),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to verify admin session' });
  }
});

apiRouter.get('/admin/stats', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const [allUsers, allTrades, campaigns] = await Promise.all([
      getAllUsers(),
      getAllTrades(500),
      getCampaigns(),
    ]);

    const totalSimulatedVolume = allTrades.reduce((acc, t) => acc + (parseFloat(t.total) || 0), 0);

    res.json({
      totalUsers: allUsers.length,
      activeUsers: allUsers.filter((u) => u.demoUsdBalance !== '100000.00' || u.role === 'admin').length,
      adminCount: allUsers.filter((u) => u.role === 'admin').length,
      totalTrades: allTrades.length,
      totalCampaigns: campaigns.length,
      totalVolumeUsd: totalSimulatedVolume,
      database: 'Cloud SQL for PostgreSQL (Live)',
      serverTime: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('Error fetching admin stats:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch admin stats' });
  }
});

apiRouter.get('/admin/users', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const list = await getAllUsers();
    res.json({ users: list });
  } catch (error: any) {
    console.error('Error listing users:', error);
    res.status(500).json({ error: error.message || 'Failed to list users' });
  }
});

apiRouter.patch('/admin/users/:uid/role', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetUid = String(req.params.uid || '').trim();
    const nextRole = req.body?.role;
    if (!targetUid || (nextRole !== 'user' && nextRole !== 'admin')) {
      return res.status(400).json({ error: 'Valid target UID and role ("user" | "admin") are required.' });
    }
    if (targetUid === req.user!.uid && nextRole !== 'admin') {
      return res.status(400).json({ error: 'You cannot revoke your own active administrator role.' });
    }

    const updated = await updateUserRole(targetUid, nextRole);
    await addAdminLog(
      req.user!.uid,
      'ROLE_UPDATED',
      `Admin ${req.user?.email || req.user!.uid} set role="${nextRole}" for user ${updated.email || targetUid} (${targetUid}).`
    );
    res.json({ success: true, user: updated });
  } catch (error: any) {
    console.error('Error updating user role:', error);
    res.status(400).json({ error: error.message || 'Failed to update user role' });
  }
});

apiRouter.patch('/admin/users/:uid/balances', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetUid = String(req.params.uid || '').trim();
    if (!targetUid) {
      return res.status(400).json({ error: 'Target user UID is required.' });
    }

    const existing = await getUser(targetUid);
    if (!existing) {
      return res.status(404).json({ error: 'Target user not found.' });
    }

    const payload: { demoUsdBalance?: string; demoEthBalance?: string; demoCtBalance?: string } = {};
    if (req.body?.demoUsdBalance !== undefined) {
      const val = parseFloat(req.body.demoUsdBalance);
      if (!Number.isFinite(val) || val < 0 || val > 100000000) {
        return res.status(400).json({ error: 'Demo USD balance must be between 0 and 100,000,000.' });
      }
      payload.demoUsdBalance = val.toFixed(2);
    }
    if (req.body?.demoEthBalance !== undefined) {
      const val = parseFloat(req.body.demoEthBalance);
      if (!Number.isFinite(val) || val < 0 || val > 1000000) {
        return res.status(400).json({ error: 'Demo ETH balance must be between 0 and 1,000,000.' });
      }
      payload.demoEthBalance = val.toFixed(4);
    }
    if (req.body?.demoCtBalance !== undefined) {
      const val = parseFloat(req.body.demoCtBalance);
      if (!Number.isFinite(val) || val < 0 || val > 100000000) {
        return res.status(400).json({ error: 'Demo CT balance must be between 0 and 100,000,000.' });
      }
      payload.demoCtBalance = val.toFixed(2);
    }

    if (Object.keys(payload).length === 0) {
      return res.status(400).json({ error: 'At least one balance field must be provided.' });
    }

    const updated = await updateUserBalances(targetUid, payload);
    await addAdminLog(
      req.user!.uid,
      'ADMIN_BALANCE_ADJUSTMENT',
      `Admin ${req.user?.email || req.user!.uid} updated demo balances for ${existing.email || targetUid}: ${JSON.stringify(payload)}`
    );
    res.json({ success: true, user: updated });
  } catch (error: any) {
    console.error('Error adjusting user balances:', error);
    res.status(400).json({ error: error.message || 'Failed to adjust user balances' });
  }
});

apiRouter.get('/admin/trades', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const tradesList = await getAllTrades(150);
    res.json({ trades: tradesList });
  } catch (error: any) {
    console.error('Error listing all trades:', error);
    res.status(500).json({ error: error.message || 'Failed to list platform trades' });
  }
});

// Admin-only CT Trader Contract Registry (ensures all existing CT traders have a contract address assigned)
apiRouter.get('/admin/ct-contracts', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    await backfillAllCtTraders();
    const traders = await getCtTradersRegistry();
    res.json({
      traders,
      total: traders.length,
      masterContractAddress: CORETOKEN_SPEC.contractAddress,
      chainId: CORETOKEN_SPEC.chain.chainId,
      network: CORETOKEN_SPEC.chain.name,
    });
  } catch (error: any) {
    console.error('Error loading CT trader contracts registry:', error);
    res.status(500).json({ error: error.message || 'Failed to load CT trader contracts registry' });
  }
});

apiRouter.post('/admin/campaigns', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const campaignKey = String(req.body?.campaignKey || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const title = String(req.body?.title || '').trim();
    const description = String(req.body?.description || '').trim();
    const points = parseInt(String(req.body?.points || '0'), 10);
    const ctReward = String(req.body?.ctReward || '').trim();
    const category = String(req.body?.category || 'Trading').trim();
    const badge = String(req.body?.badge || 'ADMIN').trim();

    if (!campaignKey || !title || !description || !ctReward || !Number.isFinite(points) || points <= 0) {
      return res.status(400).json({ error: 'Valid campaignKey, title, description, positive points, and ctReward are required.' });
    }

    const campaign = await createRewardCampaignAdmin({
      campaignKey,
      title,
      description,
      points,
      ctReward,
      category,
      badge,
    });

    await addAdminLog(
      req.user!.uid,
      'CAMPAIGN_CREATED',
      `Admin ${req.user?.email || req.user!.uid} created reward campaign "${title}" (${campaignKey}, +${ctReward}, +${points} PTS).`
    );

    res.json({ success: true, campaign });
  } catch (error: any) {
    console.error('Error creating campaign:', error);
    res.status(400).json({ error: error.message || 'Failed to create campaign' });
  }
});

apiRouter.patch('/admin/campaigns/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      return res.status(400).json({ error: 'Invalid campaign ID.' });
    }

    const updates: any = {};
    if (typeof req.body?.title === 'string' && req.body.title.trim()) updates.title = req.body.title.trim();
    if (typeof req.body?.description === 'string' && req.body.description.trim()) updates.description = req.body.description.trim();
    if (typeof req.body?.ctReward === 'string' && req.body.ctReward.trim()) updates.ctReward = req.body.ctReward.trim();
    if (typeof req.body?.category === 'string' && req.body.category.trim()) updates.category = req.body.category.trim();
    if (typeof req.body?.badge === 'string' && req.body.badge.trim()) updates.badge = req.body.badge.trim();
    if (req.body?.points !== undefined) {
      const pts = parseInt(String(req.body.points), 10);
      if (!Number.isFinite(pts) || pts <= 0) {
        return res.status(400).json({ error: 'Points must be a positive integer.' });
      }
      updates.points = pts;
    }

    const campaign = await updateRewardCampaignAdmin(id, updates);
    await addAdminLog(
      req.user!.uid,
      'CAMPAIGN_UPDATED',
      `Admin ${req.user?.email || req.user!.uid} updated campaign #${id} (${campaign.title}).`
    );
    res.json({ success: true, campaign });
  } catch (error: any) {
    console.error('Error updating campaign:', error);
    res.status(400).json({ error: error.message || 'Failed to update campaign' });
  }
});

apiRouter.delete('/admin/campaigns/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      return res.status(400).json({ error: 'Invalid campaign ID.' });
    }

    const deleted = await deleteRewardCampaignAdmin(id);
    await addAdminLog(
      req.user!.uid,
      'CAMPAIGN_DELETED',
      `Admin ${req.user?.email || req.user!.uid} deleted campaign "${deleted.title}" (#${id}).`
    );
    res.json({ success: true, campaign: deleted });
  } catch (error: any) {
    console.error('Error deleting campaign:', error);
    res.status(400).json({ error: error.message || 'Failed to delete campaign' });
  }
});

apiRouter.get('/admin/logs', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const logs = await getAdminLogsList(100);
    res.json({ logs });
  } catch (error: any) {
    console.error('Error listing admin logs:', error);
    res.status(500).json({ error: error.message || 'Failed to list admin logs' });
  }
});

// Public platform operational status (used to synchronize Maintenance Mode across clients)
apiRouter.get('/platform/status', async (_req, res) => {
  try {
    const status = await getPlatformMaintenanceState();
    res.json(status);
  } catch (error: any) {
    console.warn('Platform status fallback:', error?.message || error);
    res.json({
      maintenanceMode: false,
      maintenanceMessage:
        'Scheduled institutional liquidity & protocol maintenance is in progress. Trading terminal access and new order execution are temporarily paused for non-admin accounts.',
      updatedBy: 'system',
      updatedAt: new Date().toISOString(),
    });
  }
});

// Admin-only Global Maintenance Mode toggle
apiRouter.patch('/admin/maintenance', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { enabled, message } = req.body || {};
    if (typeof enabled !== 'boolean') {
      return res.status(400).json({ error: 'Boolean "enabled" flag is required.' });
    }

    const actor = req.user?.email || req.user!.uid;
    const updated = await setPlatformMaintenanceState({
      enabled,
      message: typeof message === 'string' ? message : undefined,
      updatedBy: actor,
    });

    await addAdminLog(
      req.user!.uid,
      enabled ? 'MAINTENANCE_MODE_ENABLED' : 'MAINTENANCE_MODE_DISABLED',
      `Admin ${actor} ${enabled ? 'ENABLED' : 'DISABLED'} global Maintenance Mode. Notice: "${updated.maintenanceMessage}"`
    );

    res.json({ success: true, ...updated });
  } catch (error: any) {
    console.error('Error updating maintenance mode:', error);
    res.status(500).json({ error: error.message || 'Failed to update maintenance mode' });
  }
});

// Price Alerts API routes
apiRouter.get('/alerts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const alerts = await getUserAlerts(uid);
    res.json({ alerts });
  } catch (error: any) {
    console.error('Error fetching price alerts:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch price alerts' });
  }
});

apiRouter.post('/alerts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const { symbol, targetPrice, condition, note } = req.body;

    if (!symbol || !targetPrice || !condition) {
      return res.status(400).json({ error: 'Missing required alert fields (symbol, targetPrice, condition)' });
    }

    const numPrice = parseFloat(targetPrice);
    if (isNaN(numPrice) || numPrice <= 0) {
      return res.status(400).json({ error: 'Invalid target price threshold' });
    }

    if (condition !== 'ABOVE' && condition !== 'BELOW') {
      return res.status(400).json({ error: 'Condition must be ABOVE or BELOW' });
    }

    const alert = await createPriceAlert({
      userUid: uid,
      symbol,
      targetPrice: numPrice.toString(),
      condition,
      note,
    });

    res.json({ success: true, alert });
  } catch (error: any) {
    console.error('Error creating price alert:', error);
    res.status(500).json({ error: error.message || 'Failed to create price alert' });
  }
});

apiRouter.delete('/alerts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const alertId = parseInt(req.params.id, 10);
    if (isNaN(alertId)) {
      return res.status(400).json({ error: 'Invalid alert ID' });
    }

    const deleted = await deletePriceAlert(alertId, uid);
    res.json({ success: true, deleted });
  } catch (error: any) {
    console.error('Error deleting price alert:', error);
    res.status(500).json({ error: error.message || 'Failed to delete price alert' });
  }
});

apiRouter.post('/alerts/:id/trigger', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const alertId = parseInt(req.params.id, 10);
    if (isNaN(alertId)) {
      return res.status(400).json({ error: 'Invalid alert ID' });
    }

    const triggered = await markAlertTriggered(alertId, uid);
    res.json({ success: true, alert: triggered });
  } catch (error: any) {
    console.error('Error triggering price alert:', error);
    res.status(500).json({ error: error.message || 'Failed to update alert' });
  }
});

apiRouter.post('/alerts/:id/reset', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const alertId = parseInt(req.params.id, 10);
    if (isNaN(alertId)) {
      return res.status(400).json({ error: 'Invalid alert ID' });
    }

    const reset = await resetPriceAlert(alertId, uid);
    res.json({ success: true, alert: reset });
  } catch (error: any) {
    console.error('Error resetting price alert:', error);
    res.status(500).json({ error: error.message || 'Failed to reset alert' });
  }
});

// In-memory cache for news items (5 minute TTL)
interface CachedNews {
  timestamp: number;
  data: any;
}
const newsCache: Record<string, CachedNews> = {};
const NEWS_CACHE_TTL_MS = 5 * 60 * 1000;

// Market News Feed with Google Search Grounding
apiRouter.get('/news', async (req, res) => {
  const category = (req.query.category as string) || 'all';
  const forceRefresh = req.query.refresh === 'true';

  if (!forceRefresh && newsCache[category] && Date.now() - newsCache[category].timestamp < NEWS_CACHE_TTL_MS) {
    return res.json({ ...newsCache[category].data, cached: true });
  }

  try {
    let focusTopic = 'cryptocurrency markets (Bitcoin, Ethereum, Solana, Layer 2s, DeFi, CoreToken) and US equities (Tech stocks, Nvidia, S&P 500, Nasdaq, Federal Reserve interest rates)';
    if (category === 'crypto') {
      focusTopic = 'cryptocurrency markets, Bitcoin price movements, Ethereum spot ETF inflows, Layer 1/2 developments, CoreToken ecosystem, and regulatory decisions';
    } else if (category === 'stock') {
      focusTopic = 'US stock market, semiconductor rally, Nvidia, Apple, Microsoft, corporate earnings, and Wall Street equity indices';
    } else if (category === 'macro') {
      focusTopic = 'macroeconomics, Federal Reserve policy, inflation reports, bond yield dynamics, and global central bank rate decisions';
    }

    const prompt = `You are a financial news intelligence analyst for institutional trading terminal WORLCORE TRADE.
Using real-time Google Search grounding, retrieve and summarize the latest, breaking market developments from the last 24 to 48 hours regarding ${focusTopic}.

Provide 6 to 8 concise, high-impact stories.
Return strictly a valid JSON array of objects without Markdown formatting or code fences:
[
  {
    "id": "news_1",
    "title": "Institutional Headline Here",
    "summary": "2-3 concise sentences detailing market impact, key figures, and trader sentiment.",
    "category": "crypto",
    "sentiment": "bullish",
    "source": "Bloomberg",
    "timestamp": "25m ago",
    "relatedSymbols": ["BTC", "ETH"]
  }
]`;

    const ai = getGeminiClient();
    if (!ai) {
      throw new Error('Gemini API key not configured');
    }

    const response = await withTimeout(
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      }),
      9000,
      'Gemini News Search'
    );

    const rawText = response.text || '';
    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const webSearchQueries = response.candidates?.[0]?.groundingMetadata?.webSearchQueries || [];

    const extractedSources = groundingChunks
      .map((c: any) => c.web)
      .filter((w: any) => Boolean(w && w.uri))
      .map((w: any) => ({
        title: w.title || 'Market Source',
        uri: w.uri,
      }));

    let articles: any[] = [];
    const cleanJson = rawText
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();
    const firstBracket = cleanJson.indexOf('[');
    const lastBracket = cleanJson.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
      try {
        articles = JSON.parse(cleanJson.substring(firstBracket, lastBracket + 1));
      } catch {
        articles = [];
      }
    }

    if (!Array.isArray(articles) || articles.length === 0) {
      throw new Error('Structured news stream unavailable from grounding output; using fallback');
    }

    // Attach URLs from grounding sources to articles if available
    articles = articles.map((art, idx) => ({
      id: art.id || `news_${Date.now()}_${idx}`,
      title: art.title || 'Market Intelligence Update',
      summary: art.summary || 'Real-time financial asset market action update.',
      category: art.category || (category === 'all' ? (idx % 2 === 0 ? 'crypto' : 'stock') : category),
      sentiment: art.sentiment || 'neutral',
      source: art.source || (extractedSources[idx % (extractedSources.length || 1)]?.title || 'Financial Press'),
      timestamp: art.timestamp || 'Recent',
      url: art.url || (extractedSources[idx % (extractedSources.length || 1)]?.uri || 'https://news.google.com'),
      relatedSymbols: Array.isArray(art.relatedSymbols) ? art.relatedSymbols : ['BTC'],
    }));

    const payload = {
      success: true,
      articles,
      groundingSources: extractedSources.slice(0, 8),
      searchQueries: webSearchQueries,
      lastUpdated: new Date().toISOString(),
      isGrounded: true,
    };

    newsCache[category] = {
      timestamp: Date.now(),
      data: payload,
    };

    res.json({ ...payload, cached: false });
  } catch (error: any) {
    const isQuotaError =
      error?.status === 'RESOURCE_EXHAUSTED' ||
      error?.message?.includes('429') ||
      error?.message?.includes('quota') ||
      error?.message?.includes('RESOURCE_EXHAUSTED');

    if (isQuotaError) {
      console.warn('Gemini Search Grounding rate limit reached (429/quota). Serving cached institutional news stream.');
    } else {
      console.warn('Gemini Search Grounding note:', error.message || error);
    }

    const fallbackArticles = getFallbackNews(category);
    const fallbackPayload = {
      success: true,
      articles: fallbackArticles,
      groundingSources: [
        { title: 'Bloomberg Crypto', uri: 'https://www.bloomberg.com/crypto' },
        { title: 'Reuters Technology', uri: 'https://www.reuters.com/technology' },
        { title: 'CoinDesk Intelligence', uri: 'https://www.coindesk.com' },
        { title: 'Financial Times Markets', uri: 'https://www.ft.com' },
      ],
      searchQueries: ['cryptocurrency institutional market trends', 'stock market earnings news today'],
      lastUpdated: new Date().toISOString(),
      isFallback: true,
      isGrounded: false,
    };

    // Cache fallback for 10 minutes to prevent repeated API rate-limit hammering
    newsCache[category] = {
      timestamp: Date.now() + (isQuotaError ? 10 * 60 * 1000 : 2 * 60 * 1000),
      data: fallbackPayload,
    };

    res.json(fallbackPayload);
  }
});

// In-memory cache for market sentiment (4 minute TTL)
let sentimentCache: { timestamp: number; data: any } | null = null;
const SENTIMENT_CACHE_TTL_MS = 4 * 60 * 1000;

apiRouter.get('/market-sentiment', async (req, res) => {
  const forceRefresh = req.query.refresh === 'true';

  if (!forceRefresh && sentimentCache && Date.now() - sentimentCache.timestamp < SENTIMENT_CACHE_TTL_MS) {
    return res.json({ ...sentimentCache.data, cached: true });
  }

  try {
    const marketSnapshot = ['BTC/USDT', 'ETH/USDT', 'CT/USDT', 'SOL/USDT', 'NVDA/USD']
      .map((sym) => {
        const m = getCachedMarketAsset(sym);
        return `${m.symbol} (${m.name}): price=$${m.price}, change24h=${m.change24h >= 0 ? '+' : ''}${m.change24h}%, high24h=$${m.high24h}, low24h=$${m.low24h}, volume24h=$${m.volume24h.toLocaleString()}`;
      })
      .join('\n');

    const recentHeadlines = (newsCache['all']?.data?.articles || getFallbackNews('all'))
      .slice(0, 5)
      .map((a: any) => `- [${a.sentiment?.toUpperCase() || 'NEUTRAL'}] ${a.title}`)
      .join('\n');

    const prompt = `Analyze the following platform market snapshot and recent institutional news headlines for WORLCORE TRADE & EtherPulse and compute a quantitative Fear & Greed sentiment breakdown.

MARKET SNAPSHOT:
${marketSnapshot}

RECENT HEADLINES:
${recentHeadlines}

Generate scores (0-100) and concise catalysts for BTC/USDT, ETH/USDT, CT/USDT (CoreToken), SOL/USDT, and NVDA/USD.`;

    const ai = getGeminiClient();
    if (!ai) {
      throw new Error('Gemini API key not configured');
    }

    const response = await withTimeout(
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are the Chief Quantitative Strategist for WORLCORE TRADE. Always score and analyze the market snapshot provided in the prompt and output strictly JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallScore: { type: Type.NUMBER },
              classification: { type: Type.STRING },
              previousScore: { type: Type.NUMBER },
              lastWeekScore: { type: Type.NUMBER },
              lastMonthScore: { type: Type.NUMBER },
              marketPhase: { type: Type.STRING },
              summary: { type: Type.STRING },
              dominantDriver: { type: Type.STRING },
              factors: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    score: { type: Type.NUMBER },
                    weight: { type: Type.STRING },
                    trend: { type: Type.STRING },
                    description: { type: Type.STRING },
                  },
                  required: ['name', 'score', 'weight', 'trend', 'description'],
                },
              },
              assetSentiments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    symbol: { type: Type.STRING },
                    name: { type: Type.STRING },
                    score: { type: Type.NUMBER },
                    sentiment: { type: Type.STRING },
                    signal: { type: Type.STRING },
                    catalyst: { type: Type.STRING },
                    supportLevel: { type: Type.STRING },
                    resistanceLevel: { type: Type.STRING },
                    momentum: { type: Type.STRING },
                  },
                  required: ['symbol', 'name', 'score', 'sentiment', 'signal', 'catalyst', 'supportLevel', 'resistanceLevel', 'momentum'],
                },
              },
              keyInsights: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              'overallScore',
              'classification',
              'previousScore',
              'lastWeekScore',
              'lastMonthScore',
              'marketPhase',
              'summary',
              'dominantDriver',
              'factors',
              'assetSentiments',
              'keyInsights',
            ],
          },
        },
      }),
      9000,
      'Gemini Market Sentiment'
    );

    const rawText = (response.text || '').trim();
    let parsedData: any = null;

    const cleanJson = rawText
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();
    const firstBrace = cleanJson.indexOf('{');
    const lastBrace = cleanJson.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      try {
        parsedData = JSON.parse(cleanJson.substring(firstBrace, lastBrace + 1));
      } catch {
        parsedData = null;
      }
    }

    if (!parsedData || typeof parsedData.overallScore !== 'number') {
      throw new Error('Sentiment response did not match numeric score structure; using quantitative model fallback');
    }

    const payload = {
      success: true,
      sentiment: {
        ...parsedData,
        updatedAt: new Date().toISOString(),
        source: 'gemini-live',
      },
    };

    sentimentCache = {
      timestamp: Date.now(),
      data: payload,
    };

    res.json(payload);
  } catch (error: any) {
    const isQuotaError =
      error?.status === 429 ||
      error?.message?.includes('429') ||
      error?.message?.includes('RESOURCE_EXHAUSTED') ||
      error?.message?.includes('quota');

    if (isQuotaError) {
      console.warn('Gemini sentiment analysis rate limit reached (429/quota). Serving cached institutional model.');
    } else {
      console.warn('Gemini sentiment note:', error.message || error);
    }

    const fallback = getFallbackSentiment();
    const fallbackPayload = {
      success: true,
      sentiment: fallback,
      isFallback: true,
    };

    sentimentCache = {
      timestamp: Date.now() + (isQuotaError ? 10 * 60 * 1000 : 2 * 60 * 1000),
      data: fallbackPayload,
    };

    res.json(fallbackPayload);
  }
});

// Per-asset Trading Terminal Sentiment Analysis cache (3-minute TTL)
const assetSentimentCache: Record<string, { timestamp: number; data: any }> = {};
const ASSET_SENTIMENT_TTL_MS = 3 * 60 * 1000;

function clampScore(value: unknown, fallback = 50): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function classifyScore(score: number): string {
  if (score < 25) return 'Extreme Fear';
  if (score < 45) return 'Bearish';
  if (score < 56) return 'Neutral';
  if (score < 76) return 'Bullish';
  return 'Extreme Greed';
}

function buildFallbackAssetSentiment(params: {
  symbol: string;
  assetName: string;
  category: string;
  livePrice: number;
  change24h: number;
  rangePositionPct: number;
  volume24h: number;
}) {
  const { symbol, assetName, category, livePrice, change24h, rangePositionPct, volume24h } = params;
  const baseTicker = symbol.split('/')[0].toUpperCase();
  const momentumBoost = Math.max(-28, Math.min(28, change24h * 3.4));
  const rangeBoost = (rangePositionPct - 50) * 0.35;
  const overallScore = clampScore(52 + momentumBoost + rangeBoost, 55);
  const socialScore = clampScore(overallScore + (change24h >= 0 ? 4 : -4), overallScore);
  const marketTrendScore = clampScore(50 + momentumBoost * 1.15, overallScore);
  const technicalScore = clampScore(45 + rangePositionPct * 0.45, overallScore);
  const sentimentLabel = classifyScore(overallScore);

  const tradingBias =
    overallScore >= 75
      ? 'Strong Buy'
      : overallScore >= 58
      ? 'Accumulate'
      : overallScore >= 45
      ? 'Neutral'
      : overallScore >= 28
      ? 'Cautious'
      : 'Strong Sell';

  const priceDisplay = `$${livePrice.toLocaleString(undefined, {
    minimumFractionDigits: livePrice < 10 ? 4 : 2,
    maximumFractionDigits: livePrice < 10 ? 4 : 2,
  })}`;

  return {
    symbol,
    assetName,
    category,
    overallScore,
    sentimentLabel,
    tradingBias,
    confidence: 78,
    socialScore,
    marketTrendScore,
    technicalScore,
    socialVelocity:
      Math.abs(change24h) >= 4
        ? 'Surging Mention Volume'
        : change24h >= 1
        ? 'Constructive Social Momentum'
        : 'Steady Community Flow',
    retailVsInstitutional:
      volume24h > 10_000_000_000
        ? 'Institutional Spot Flow Dominant'
        : 'Balanced Spot & Retail Flow',
    summary: `${assetName} (${symbol}) is trading at ${priceDisplay} (${
      change24h >= 0 ? '+' : ''
    }${change24h.toFixed(2)}% over 24h), sitting near ${rangePositionPct.toFixed(
      0
    )}% of its intraday range. Quantitative order-flow and momentum telemetry indicate a ${sentimentLabel.toLowerCase()} bias.`,
    bullishDrivers: [
      `${baseTicker} trading ${change24h >= 0 ? 'above' : 'near'} intraday equilibrium at ${priceDisplay}`,
      `24h turnover holding steady at $${(volume24h / 1e6).toFixed(1)}M across connected venues`,
      `Range strength at ${rangePositionPct.toFixed(0)}% supports dip-accumulation liquidity`,
    ],
    bearishRisks: [
      `Short-term profit-taking risk near 24h range highs`,
      `Cross-market volatility spillover around macro liquidity windows`,
    ],
    trendingTopics: [`#${baseTicker}`, '#OrderFlow', '#SpotLiquidity', '#TechnicalStructure'],
    analyzedPrice: livePrice,
    analyzedChange24h: change24h,
    updatedAt: new Date().toISOString(),
    model: 'quantitative-baseline',
    isFallback: true,
  };
}

apiRouter.get('/asset-sentiment', async (req, res) => {
  const rawSymbol = typeof req.query.symbol === 'string' ? req.query.symbol.trim() : '';
  const symbol = rawSymbol || 'BTC/USDT';
  const forceRefresh = req.query.refresh === 'true';
  const cacheKey = symbol.toUpperCase();

  if (
    !forceRefresh &&
    assetSentimentCache[cacheKey] &&
    Date.now() - assetSentimentCache[cacheKey].timestamp < ASSET_SENTIMENT_TTL_MS
  ) {
    return res.json({ ...assetSentimentCache[cacheKey].data, cached: true });
  }

  const knownMarket = INITIAL_MARKETS[symbol]
    ? getCachedMarketAsset(symbol)
    : INITIAL_MARKETS[cacheKey]
    ? getCachedMarketAsset(cacheKey)
    : undefined;
  const queryPrice = Number(req.query.price);
  const queryChange = Number(req.query.change24h);
  const assetName = knownMarket?.name || (typeof req.query.name === 'string' && req.query.name.trim()) || symbol.split('/')[0];
  const category = knownMarket?.category || 'crypto';
  const livePrice = Number.isFinite(queryPrice) && queryPrice > 0 ? queryPrice : knownMarket?.price ?? 100;
  const change24h = Number.isFinite(queryChange) ? queryChange : knownMarket?.change24h ?? 0;
  const high24h = knownMarket?.high24h ?? livePrice * 1.03;
  const low24h = knownMarket?.low24h ?? livePrice * 0.97;
  const volume24h = knownMarket?.volume24h ?? 50000000;
  const marketCap = knownMarket?.marketCap ?? 1000000000;
  const rangeSpan = Math.max(high24h - low24h, 1e-9);
  const rangePositionPct = Math.max(0, Math.min(100, ((livePrice - low24h) / rangeSpan) * 100));
  const sparkline = knownMarket?.sparkline || [low24h, livePrice];

  const ai = getGeminiClient();
  if (!ai) {
    const analysis = buildFallbackAssetSentiment({
      symbol,
      assetName,
      category,
      livePrice,
      change24h,
      rangePositionPct,
      volume24h,
    });
    const payload = { success: true, analysis, isFallback: true };
    assetSentimentCache[cacheKey] = { timestamp: Date.now(), data: payload };
    return res.json({ ...payload, cached: false });
  }

  const baseTicker = symbol.split('/')[0].toUpperCase();
  const cachedNewsPool = [
    ...(newsCache['all']?.data?.articles || []),
    ...(newsCache[category === 'stock' ? 'stock' : 'crypto']?.data?.articles || []),
  ];
  const matchingHeadlines = cachedNewsPool
    .filter((art: any) => {
      const syms = Array.isArray(art.relatedSymbols) ? art.relatedSymbols.map((s: string) => s.toUpperCase()) : [];
      const text = `${art.title || ''} ${art.summary || ''}`.toUpperCase();
      return syms.includes(baseTicker) || text.includes(baseTicker) || text.includes(assetName.toUpperCase());
    })
    .slice(0, 4);
  const generalHeadlines = (cachedNewsPool.length > 0 ? cachedNewsPool : getFallbackNews(category === 'stock' ? 'stock' : 'all')).slice(0, 4);
  const relevantHeadlines = (matchingHeadlines.length > 0 ? matchingHeadlines : generalHeadlines)
    .map((a: any) => `- [${String(a.sentiment || 'neutral').toUpperCase()}] ${a.title}`)
    .join('\n');

  const prompt = `Analyze current social media chatter, community momentum, and institutional market trends for the selected Trading Terminal asset.

SELECTED ASSET TELEMETRY:
- Symbol: ${symbol} (${assetName})
- Asset Class: ${category}
- Live Mark Price: $${livePrice}
- 24h Change: ${change24h >= 0 ? '+' : ''}${change24h.toFixed(2)}%
- 24h High / Low: $${high24h} / $${low24h} (Price at ${rangePositionPct.toFixed(1)}% of 24h range)
- 24h Volume: $${volume24h.toLocaleString()}
- Market Cap: $${marketCap.toLocaleString()}
- Intraday Trajectory Samples: ${sparkline.join(' -> ')}

RECENT MARKET & NEWS CONTEXT:
${relevantHeadlines || '- Active cross-market institutional liquidity rotation.'}

Evaluate:
1. overallScore (0-100): Composite sentiment gauge (0 = Extreme Fear, 50 = Neutral, 100 = Extreme Greed).
2. sentimentLabel: Short classification ("Extreme Fear", "Bearish", "Neutral", "Bullish", or "Extreme Greed").
3. tradingBias: Short tactical stance ("Strong Sell", "Cautious", "Neutral", "Accumulate", or "Strong Buy").
4. confidence (0-100): Signal confidence percentage.
5. socialScore (0-100): Social media sentiment across X/Twitter, Reddit, Telegram/Discord, or StockTwits for ${baseTicker}.
6. marketTrendScore (0-100): Market trend, order flow, volume velocity, and institutional positioning strength.
7. technicalScore (0-100): Price structure, range positioning, and short-term momentum.
8. socialVelocity: Concise 2-5 word descriptor (e.g., "Surging Mention Volume", "Elevated Retail Chatter", "Steady Institutional Flow").
9. retailVsInstitutional: Concise 3-6 word descriptor of flow dominance.
10. summary: 2 sharp sentences synthesizing social media narratives and market trend dynamics for ${symbol}.
11. bullishDrivers: 2 to 3 concise bullish catalysts or social themes.
12. bearishRisks: 2 to 3 concise downside risks or caution signals.
13. trendingTopics: 3 to 4 short hashtag/topic strings (e.g., "#${baseTicker}", "SpotLiquidity", "BreakoutWatch").`;

  const modelName = 'gemini-4-hydrogen';

  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are the Quantitative Sentiment & Social Intelligence Engine for WORLCORE TRADE. Analyze the provided asset telemetry and news context and return strictly valid JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallScore: { type: Type.NUMBER },
              sentimentLabel: { type: Type.STRING },
              tradingBias: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
              socialScore: { type: Type.NUMBER },
              marketTrendScore: { type: Type.NUMBER },
              technicalScore: { type: Type.NUMBER },
              socialVelocity: { type: Type.STRING },
              retailVsInstitutional: { type: Type.STRING },
              summary: { type: Type.STRING },
              bullishDrivers: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              bearishRisks: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              trendingTopics: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              'overallScore',
              'sentimentLabel',
              'tradingBias',
              'confidence',
              'socialScore',
              'marketTrendScore',
              'technicalScore',
              'socialVelocity',
              'retailVsInstitutional',
              'summary',
              'bullishDrivers',
              'bearishRisks',
              'trendingTopics',
            ],
          },
        },
      }),
      8500,
      'Gemini Asset Sentiment'
    );

    const rawText = (response.text || '').trim();
    const cleanJson = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
    const firstBrace = cleanJson.indexOf('{');
    const lastBrace = cleanJson.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
      throw new Error('Gemini returned a non-JSON sentiment response.');
    }

    const parsed = JSON.parse(cleanJson.substring(firstBrace, lastBrace + 1));
    const overallScore = clampScore(parsed.overallScore, 50);

    const analysis = {
      symbol,
      assetName,
      category,
      overallScore,
      sentimentLabel: parsed.sentimentLabel || classifyScore(overallScore),
      tradingBias: parsed.tradingBias || 'Neutral',
      confidence: clampScore(parsed.confidence, 75),
      socialScore: clampScore(parsed.socialScore, overallScore),
      marketTrendScore: clampScore(parsed.marketTrendScore, overallScore),
      technicalScore: clampScore(parsed.technicalScore, overallScore),
      socialVelocity: parsed.socialVelocity || 'Steady Social Activity',
      retailVsInstitutional: parsed.retailVsInstitutional || 'Balanced Order Flow',
      summary: parsed.summary || `Sentiment analysis completed for ${symbol}.`,
      bullishDrivers: Array.isArray(parsed.bullishDrivers) ? parsed.bullishDrivers.slice(0, 3) : [],
      bearishRisks: Array.isArray(parsed.bearishRisks) ? parsed.bearishRisks.slice(0, 3) : [],
      trendingTopics: Array.isArray(parsed.trendingTopics) ? parsed.trendingTopics.slice(0, 4) : [`#${baseTicker}`],
      analyzedPrice: livePrice,
      analyzedChange24h: change24h,
      updatedAt: new Date().toISOString(),
      model: modelName,
    };

    const payload = { success: true, analysis };
    assetSentimentCache[cacheKey] = {
      timestamp: Date.now(),
      data: payload,
    };

    return res.json({ ...payload, cached: false });
  } catch (err: any) {
    console.warn(`Asset sentiment fallback (${symbol}):`, err?.message || err);
    const analysis = buildFallbackAssetSentiment({
      symbol,
      assetName,
      category,
      livePrice,
      change24h,
      rangePositionPct,
      volume24h,
    });
    const fallbackPayload = { success: true, analysis, isFallback: true };
    assetSentimentCache[cacheKey] = {
      timestamp: Date.now(),
      data: fallbackPayload,
    };
    return res.json({ ...fallbackPayload, cached: false });
  }
});

// Paper Trading Performance Leaderboard (privacy-safe public rankings + optional current user highlight)
apiRouter.get('/leaderboard', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const rawSort = typeof req.query.sort === 'string' ? req.query.sort.toLowerCase() : 'return';
    const sortBy: 'return' | 'equity' | 'volume' =
      rawSort === 'equity' || rawSort === 'volume' ? rawSort : 'return';
    const rawLimit = parseInt(String(req.query.limit || '25'), 10);
    const limit = Number.isFinite(rawLimit) ? Math.max(5, Math.min(100, rawLimit)) : 25;

    const ctPrice = getCachedMarketAsset('CT/USDT').price || 1.84;
    const ethPrice = getCachedMarketAsset('ETH/USDT').price || 1456.0;

    const result = await getLeaderboardEntries({
      ctPrice,
      ethPrice,
      currentUid: req.user?.uid,
      sortBy,
      limit,
    });

    res.json(result);
  } catch (error: any) {
    console.error('Error building paper trading leaderboard:', error);
    res.status(500).json({ error: error.message || 'Failed to load paper trading leaderboard' });
  }
});

// TRON Read-Only FullNode Network Telemetry (Mainnet / Shasta / Nile)
apiRouter.get('/tron/telemetry', async (req, res) => {
  try {
    const rawNet = typeof req.query.network === 'string' ? req.query.network.toLowerCase() : 'mainnet';
    const network: TronNetworkId =
      rawNet === 'shasta' || rawNet === 'nile' ? rawNet : 'mainnet';
    const telemetry = await fetchTronNetworkTelemetry(network);
    res.json(telemetry);
  } catch (error: any) {
    console.error('Error fetching TRON telemetry:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch TRON network telemetry' });
  }
});

// TRON Read-Only Account, Resources (Bandwidth/Energy), TRC-20 & Recent TX Lookup
apiRouter.get('/tron/account', async (req, res) => {
  try {
    const address = typeof req.query.address === 'string' ? req.query.address.trim() : '';
    if (!isValidTronAddress(address)) {
      return res.status(400).json({ error: 'Valid TRON Base58Check address (T...) is required' });
    }
    const rawNet = typeof req.query.network === 'string' ? req.query.network.toLowerCase() : 'mainnet';
    const network: TronNetworkId =
      rawNet === 'shasta' || rawNet === 'nile' ? rawNet : 'mainnet';
    const customTrc20 =
      typeof req.query.trc20 === 'string' && req.query.trc20.trim()
        ? req.query.trc20.trim()
        : undefined;

    const data = await fetchTronAccountTelemetry(address, network, customTrc20);
    res.json(data);
  } catch (error: any) {
    console.error('Error fetching TRON account telemetry:', error);
    res.status(500).json({ error: error.message || 'Failed to inspect TRON account' });
  }
});

// Record TronLink / TRON Watch-Only Wallet Binding Event
apiRouter.post('/user/link-tron-wallet', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const tronAddress = typeof req.body?.tronAddress === 'string' ? req.body.tronAddress.trim() : '';
    const mode = req.body?.mode === 'tronlink' ? 'tronlink' : 'watch';
    const network = typeof req.body?.network === 'string' ? req.body.network : 'mainnet';

    if (tronAddress && !isValidTronAddress(tronAddress)) {
      return res.status(400).json({ error: 'Invalid TRON Base58Check address (T...) format' });
    }

    await addAdminLog(
      uid,
      tronAddress ? 'TRON_WALLET_LINKED' : 'TRON_WALLET_DISCONNECTED',
      tronAddress
        ? `User ${uid} connected TRON (${network}) via ${mode}: ${tronAddress} (IP: ${req.ip || '127.0.0.1'}).`
        : `User ${uid} disconnected TRON wallet (IP: ${req.ip || '127.0.0.1'}).`
    );

    res.json({ success: true, tronAddress, network, mode });
  } catch (error: any) {
    console.error('Error logging TRON wallet link:', error);
    res.status(500).json({ error: error.message || 'Failed to record TRON wallet binding' });
  }
});

// Ensure unmatched /api/* routes return JSON 404 instead of falling through to Vite's SPA HTML fallback
apiRouter.use((_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});





