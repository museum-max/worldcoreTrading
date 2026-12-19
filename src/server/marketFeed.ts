export interface LiveMarketAsset {
  symbol: string;
  name: string;
  category: 'crypto' | 'stock' | 'ecosystem';
  price: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  marketCap: number;
  sparkline: number[];
  source?: 'binance-live' | 'coingecko-live' | 'yahoo-live' | 'simulated';
}

export const INITIAL_MARKETS: Record<string, LiveMarketAsset> = {
  'BTC/USDT': {
    symbol: 'BTC/USDT',
    name: 'Bitcoin',
    category: 'crypto',
    price: 47000.0,
    change24h: 3.42,
    high24h: 47500.0,
    low24h: 45200.0,
    volume24h: 32500000000,
    marketCap: 940000000000,
    sparkline: [45200, 45600, 45450, 46100, 46600, 46850, 47000],
    source: 'simulated',
  },
  'ETH/USDT': {
    symbol: 'ETH/USDT',
    name: 'Ethereum',
    category: 'crypto',
    price: 1456.0,
    change24h: 2.15,
    high24h: 1485.0,
    low24h: 1410.0,
    volume24h: 14800000000,
    marketCap: 178000000000,
    sparkline: [1410, 1425, 1418, 1438, 1450, 1442, 1456],
    source: 'simulated',
  },
  'CT/USDT': {
    symbol: 'CT/USDT',
    name: 'CoreToken (EtherPulse)',
    category: 'ecosystem',
    price: 1.84,
    change24h: 12.65,
    high24h: 1.95,
    low24h: 1.58,
    volume24h: 18450000,
    marketCap: 184000000,
    sparkline: [1.58, 1.62, 1.69, 1.74, 1.71, 1.80, 1.84],
    source: 'simulated',
  },
  'SOL/USDT': {
    symbol: 'SOL/USDT',
    name: 'Solana',
    category: 'crypto',
    price: 61.4,
    change24h: 3.48,
    high24h: 63.2,
    low24h: 58.9,
    volume24h: 4100000000,
    marketCap: 36400000000,
    sparkline: [58.9, 59.4, 60.1, 60.8, 60.3, 61.1, 61.4],
    source: 'simulated',
  },
  'BNB/USDT': {
    symbol: 'BNB/USDT',
    name: 'BNB Chain',
    category: 'crypto',
    price: 642.3,
    change24h: 0.84,
    high24h: 655.0,
    low24h: 636.5,
    volume24h: 1950000000,
    marketCap: 93800000000,
    sparkline: [638, 642, 640, 644, 645, 641, 642.3],
    source: 'simulated',
  },
  'XRP/USDT': {
    symbol: 'XRP/USDT',
    name: 'Ripple',
    category: 'crypto',
    price: 1.48,
    change24h: 4.8,
    high24h: 1.55,
    low24h: 1.39,
    volume24h: 5200000000,
    marketCap: 84000000000,
    sparkline: [1.39, 1.41, 1.4, 1.45, 1.44, 1.5, 1.48],
    source: 'simulated',
  },
  'TRX/USDT': {
    symbol: 'TRX/USDT',
    name: 'TRON',
    category: 'crypto',
    price: 0.245,
    change24h: 2.85,
    high24h: 0.254,
    low24h: 0.236,
    volume24h: 980000000,
    marketCap: 21100000000,
    sparkline: [0.236, 0.239, 0.241, 0.238, 0.243, 0.244, 0.245],
    source: 'simulated',
  },
  'NVDA/USD': {
    symbol: 'NVDA/USD',
    name: 'NVIDIA Corp',
    category: 'stock',
    price: 142.25,
    change24h: 2.85,
    high24h: 144.5,
    low24h: 139.1,
    volume24h: 14200000000,
    marketCap: 3480000000000,
    sparkline: [139.1, 140.2, 141.5, 140.8, 143.0, 142.25],
    source: 'simulated',
  },
  'AAPL/USD': {
    symbol: 'AAPL/USD',
    name: 'Apple Inc',
    category: 'stock',
    price: 236.4,
    change24h: 0.95,
    high24h: 238.1,
    low24h: 234.2,
    volume24h: 9800000000,
    marketCap: 3580000000000,
    sparkline: [234.2, 235.0, 235.8, 236.1, 237.0, 236.4],
    source: 'simulated',
  },
  'TSLA/USD': {
    symbol: 'TSLA/USD',
    name: 'Tesla Inc',
    category: 'stock',
    price: 312.8,
    change24h: 6.4,
    high24h: 322.0,
    low24h: 295.5,
    volume24h: 16500000000,
    marketCap: 998000000000,
    sparkline: [295.5, 301.2, 308.0, 305.5, 315.0, 312.8],
    source: 'simulated',
  },
  'MSFT/USD': {
    symbol: 'MSFT/USD',
    name: 'Microsoft Corp',
    category: 'stock',
    price: 428.15,
    change24h: -0.42,
    high24h: 432.0,
    low24h: 425.8,
    volume24h: 8400000000,
    marketCap: 3180000000000,
    sparkline: [430.0, 431.5, 429.0, 427.5, 429.2, 428.15],
    source: 'simulated',
  },
  'SPY/USD': {
    symbol: 'SPY/USD',
    name: 'SPDR S&P 500 ETF',
    category: 'stock',
    price: 598.6,
    change24h: 0.72,
    high24h: 601.2,
    low24h: 594.8,
    volume24h: 32000000000,
    marketCap: 580000000000,
    sparkline: [594.8, 596.0, 597.5, 598.1, 599.0, 598.6],
    source: 'simulated',
  },
};

const BINANCE_SYMBOL_MAP: Record<string, string> = {
  'BTC/USDT': 'BTCUSDT',
  'ETH/USDT': 'ETHUSDT',
  'SOL/USDT': 'SOLUSDT',
  'BNB/USDT': 'BNBUSDT',
  'XRP/USDT': 'XRPUSDT',
  'TRX/USDT': 'TRXUSDT',
};

const COINGECKO_ID_MAP: Record<string, string> = {
  bitcoin: 'BTC/USDT',
  ethereum: 'ETH/USDT',
  solana: 'SOL/USDT',
  binancecoin: 'BNB/USDT',
  ripple: 'XRP/USDT',
  tron: 'TRX/USDT',
};

const YAHOO_SYMBOL_MAP: Record<string, string> = {
  'NVDA/USD': 'NVDA',
  'AAPL/USD': 'AAPL',
  'TSLA/USD': 'TSLA',
  'MSFT/USD': 'MSFT',
  'SPY/USD': 'SPY',
};

const LIVE_MARKETS: Record<string, LiveMarketAsset> = Object.fromEntries(
  Object.entries(INITIAL_MARKETS).map(([k, v]) => [k, { ...v, sparkline: [...v.sparkline] }])
);

let lastMarketsFetchAt = 0;
let lastMarketCapFetchAt = 0;
let lastStocksFetchAt = 0;
let inflightMarketsPromise: Promise<void> | null = null;

const MARKETS_TTL_MS = 10_000;
const MARKETCAP_TTL_MS = 60_000;
const STOCKS_TTL_MS = 30_000;

const orderbookCache: Record<string, { ts: number; data: any }> = {};
const recentTradesCache: Record<string, { ts: number; data: any }> = {};
const candlesCache: Record<string, { ts: number; data: any }> = {};

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 3500,
  headers: Record<string, string> = {}
): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'WorlcoreTrade/1.0',
        ...headers,
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function roundPrice(price: number): number {
  if (!Number.isFinite(price)) return 0;
  return Number(price.toFixed(price < 10 ? 4 : 2));
}

function appendSparkline(existing: number[], price: number): number[] {
  const rounded = roundPrice(price);
  if (!Number.isFinite(rounded) || rounded <= 0) return existing;
  const next = existing.length > 0 ? [...existing] : [rounded];
  const last = next[next.length - 1];
  if (Math.abs(last - rounded) / Math.max(last, 1e-9) > 0.0002 || next.length < 6) {
    next.push(rounded);
  } else {
    next[next.length - 1] = rounded;
  }
  return next.slice(-16);
}

async function refreshBinanceCrypto(): Promise<boolean> {
  const binanceSymbols = Object.values(BINANCE_SYMBOL_MAP);
  const url = `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(
    JSON.stringify(binanceSymbols)
  )}`;
  const rows = await fetchJsonWithTimeout(url, 3200);
  if (!Array.isArray(rows)) return false;

  const reverseMap: Record<string, string> = {};
  for (const [pair, bSym] of Object.entries(BINANCE_SYMBOL_MAP)) {
    reverseMap[bSym] = pair;
  }

  let updatedCount = 0;
  for (const row of rows) {
    const pair = reverseMap[String(row?.symbol || '')];
    if (!pair || !LIVE_MARKETS[pair]) continue;
    const price = parseFloat(row.lastPrice);
    const change24h = parseFloat(row.priceChangePercent);
    const high24h = parseFloat(row.highPrice);
    const low24h = parseFloat(row.lowPrice);
    const volume24h = parseFloat(row.quoteVolume);

    if (!Number.isFinite(price) || price <= 0) continue;

    const current = LIVE_MARKETS[pair];
    LIVE_MARKETS[pair] = {
      ...current,
      price: roundPrice(price),
      change24h: Number.isFinite(change24h) ? Number(change24h.toFixed(2)) : current.change24h,
      high24h: Number.isFinite(high24h) && high24h > 0 ? roundPrice(high24h) : current.high24h,
      low24h: Number.isFinite(low24h) && low24h > 0 ? roundPrice(low24h) : current.low24h,
      volume24h: Number.isFinite(volume24h) && volume24h > 0 ? Math.round(volume24h) : current.volume24h,
      sparkline: appendSparkline(current.sparkline, price),
      source: 'binance-live',
    };
    updatedCount++;
  }
  return updatedCount > 0;
}

async function refreshCoinGeckoCapsAndFallback(needPrices: boolean): Promise<void> {
  const ids = Object.keys(COINGECKO_ID_MAP).join(',');
  const url = `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true&include_market_cap=true`;
  const data = await fetchJsonWithTimeout(url, 3500);
  if (!data || typeof data !== 'object') return;

  for (const [cgId, pair] of Object.entries(COINGECKO_ID_MAP)) {
    const entry = data[cgId];
    if (!entry || !LIVE_MARKETS[pair]) continue;
    const current = LIVE_MARKETS[pair];
    const mCap = Number(entry.usd_market_cap);
    const vol = Number(entry.usd_24h_vol);
    const cgPrice = Number(entry.usd);
    const cgChange = Number(entry.usd_24h_change);

    LIVE_MARKETS[pair] = {
      ...current,
      marketCap: Number.isFinite(mCap) && mCap > 0 ? Math.round(mCap) : current.marketCap,
      ...(needPrices && Number.isFinite(cgPrice) && cgPrice > 0
        ? {
            price: roundPrice(cgPrice),
            change24h: Number.isFinite(cgChange) ? Number(cgChange.toFixed(2)) : current.change24h,
            volume24h: Number.isFinite(vol) && vol > 0 ? Math.round(vol) : current.volume24h,
            sparkline: appendSparkline(current.sparkline, cgPrice),
            source: 'coingecko-live',
          }
        : {}),
    };
  }
  lastMarketCapFetchAt = Date.now();
}

async function refreshYahooStocks(): Promise<void> {
  const entries = Object.entries(YAHOO_SYMBOL_MAP);
  await Promise.allSettled(
    entries.map(async ([pair, ticker]) => {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        ticker
      )}?interval=15m&range=1d`;
      const json = await fetchJsonWithTimeout(url, 3500);
      const result = json?.chart?.result?.[0];
      const meta = result?.meta;
      if (!meta || !LIVE_MARKETS[pair]) return;

      const price = Number(meta.regularMarketPrice);
      if (!Number.isFinite(price) || price <= 0) return;

      const prevClose = Number(meta.chartPreviousClose ?? meta.previousClose);
      const computedChange =
        Number.isFinite(prevClose) && prevClose > 0
          ? ((price - prevClose) / prevClose) * 100
          : LIVE_MARKETS[pair].change24h;
      const high = Number(meta.regularMarketDayHigh);
      const low = Number(meta.regularMarketDayLow);
      const volumeShares = Number(meta.regularMarketVolume);
      const rawCloses: number[] = Array.isArray(result?.indicators?.quote?.[0]?.close)
        ? result.indicators.quote[0].close.filter(
            (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
          )
        : [];

      const current = LIVE_MARKETS[pair];
      LIVE_MARKETS[pair] = {
        ...current,
        price: roundPrice(price),
        change24h: Number(computedChange.toFixed(2)),
        high24h: Number.isFinite(high) && high > 0 ? roundPrice(high) : current.high24h,
        low24h: Number.isFinite(low) && low > 0 ? roundPrice(low) : current.low24h,
        volume24h:
          Number.isFinite(volumeShares) && volumeShares > 0
            ? Math.round(volumeShares * price)
            : current.volume24h,
        sparkline:
          rawCloses.length >= 4
            ? rawCloses.slice(-12).map((c) => roundPrice(c))
            : appendSparkline(current.sparkline, price),
        source: 'yahoo-live',
      };
    })
  );
  lastStocksFetchAt = Date.now();
}

function tickCoreTokenSimulated() {
  const ct = LIVE_MARKETS['CT/USDT'];
  if (!ct) return;
  // Gentle bounded mean-reverting tick around 1.84 for simulated CoreToken
  const driftToAnchor = (1.84 - ct.price) * 0.08;
  const jitter = (Math.random() - 0.495) * 0.004;
  const nextPrice = Math.max(1.2, Math.min(2.6, +(ct.price + driftToAnchor + jitter).toFixed(4)));
  LIVE_MARKETS['CT/USDT'] = {
    ...ct,
    price: nextPrice,
    high24h: Math.max(ct.high24h, nextPrice),
    low24h: Math.min(ct.low24h, nextPrice),
    sparkline: appendSparkline(ct.sparkline, nextPrice),
    source: 'simulated',
  };
}

export async function refreshLiveMarketsIfNeeded(): Promise<void> {
  const now = Date.now();
  if (now - lastMarketsFetchAt < MARKETS_TTL_MS) {
    tickCoreTokenSimulated();
    return;
  }
  if (inflightMarketsPromise) {
    await inflightMarketsPromise;
    return;
  }

  inflightMarketsPromise = (async () => {
    try {
      let binanceOk = false;
      try {
        binanceOk = await refreshBinanceCrypto();
      } catch {
        binanceOk = false;
      }

      const tasks: Promise<void>[] = [];
      if (!binanceOk || now - lastMarketCapFetchAt >= MARKETCAP_TTL_MS) {
        tasks.push(refreshCoinGeckoCapsAndFallback(!binanceOk).catch(() => {}));
      }
      if (now - lastStocksFetchAt >= STOCKS_TTL_MS) {
        tasks.push(refreshYahooStocks().catch(() => {}));
      }
      if (tasks.length > 0) {
        await Promise.allSettled(tasks);
      }

      tickCoreTokenSimulated();
      lastMarketsFetchAt = Date.now();
    } finally {
      inflightMarketsPromise = null;
    }
  })();

  await inflightMarketsPromise;
}

export async function getLiveMarketsSnapshot(): Promise<LiveMarketAsset[]> {
  await refreshLiveMarketsIfNeeded();
  return Object.values(LIVE_MARKETS).map((m) => ({
    ...m,
    sparkline: [...m.sparkline],
  }));
}

export function getCachedMarketAsset(symbol: string): LiveMarketAsset {
  return LIVE_MARKETS[symbol] || LIVE_MARKETS['BTC/USDT'];
}

export async function getLiveOrderBook(symbol: string): Promise<{
  symbol: string;
  lastPrice: number;
  spread: number;
  bids: number[][];
  asks: number[][];
  timestamp: number;
  source: string;
}> {
  const cached = orderbookCache[symbol];
  if (cached && Date.now() - cached.ts < 2000) {
    return cached.data;
  }

  const binanceSym = BINANCE_SYMBOL_MAP[symbol];
  if (binanceSym) {
    try {
      const json = await fetchJsonWithTimeout(
        `https://api.binance.com/api/v3/depth?symbol=${binanceSym}&limit=12`,
        2400
      );
      if (Array.isArray(json?.bids) && Array.isArray(json?.asks) && json.bids.length > 0 && json.asks.length > 0) {
        const bids = json.bids.slice(0, 12).map((row: [string, string]) => {
          const p = parseFloat(row[0]);
          const q = parseFloat(row[1]);
          return [roundPrice(p), Number(q.toFixed(4)), Number((p * q).toFixed(2))];
        });
        const asks = json.asks.slice(0, 12).map((row: [string, string]) => {
          const p = parseFloat(row[0]);
          const q = parseFloat(row[1]);
          return [roundPrice(p), Number(q.toFixed(4)), Number((p * q).toFixed(2))];
        });
        const bestBid = bids[0]?.[0] || 0;
        const bestAsk = asks[0]?.[0] || 0;
        const mid = bestBid && bestAsk ? roundPrice((bestBid + bestAsk) / 2) : getCachedMarketAsset(symbol).price;
        const payload = {
          symbol,
          lastPrice: mid,
          spread: Number(Math.max(0, bestAsk - bestBid).toFixed(mid < 10 ? 4 : 2)),
          bids,
          asks,
          timestamp: Date.now(),
          source: 'binance-live',
        };
        orderbookCache[symbol] = { ts: Date.now(), data: payload };
        return payload;
      }
    } catch {
      // Fall through to synthetic book anchored on current live price
    }
  }

  const market = getCachedMarketAsset(symbol);
  const basePrice = market.price;
  const spread = basePrice * 0.0004;
  const bids: number[][] = [];
  const asks: number[][] = [];

  for (let i = 1; i <= 12; i++) {
    const bidPrice = roundPrice(basePrice - spread * i * 0.8);
    const bidSize = Number((Math.random() * 2.5 + 0.1).toFixed(4));
    bids.push([bidPrice, bidSize, Number((bidPrice * bidSize).toFixed(2))]);

    const askPrice = roundPrice(basePrice + spread * i * 0.8);
    const askSize = Number((Math.random() * 2.5 + 0.1).toFixed(4));
    asks.push([askPrice, askSize, Number((askPrice * askSize).toFixed(2))]);
  }

  const payload = {
    symbol,
    lastPrice: basePrice,
    spread: Number(spread.toFixed(basePrice < 10 ? 4 : 2)),
    bids,
    asks,
    timestamp: Date.now(),
    source: 'simulated',
  };
  orderbookCache[symbol] = { ts: Date.now(), data: payload };
  return payload;
}

export async function getLiveRecentTrades(symbol: string): Promise<{
  trades: Array<{ id: string; price: number; amount: number; side: 'buy' | 'sell'; time: string }>;
  source: string;
}> {
  const cached = recentTradesCache[symbol];
  if (cached && Date.now() - cached.ts < 2000) {
    return cached.data;
  }

  const binanceSym = BINANCE_SYMBOL_MAP[symbol];
  if (binanceSym) {
    try {
      const rows = await fetchJsonWithTimeout(
        `https://api.binance.com/api/v3/trades?symbol=${binanceSym}&limit=20`,
        2400
      );
      if (Array.isArray(rows) && rows.length > 0) {
        const trades = rows
          .slice()
          .reverse()
          .map((t: any) => {
            const p = parseFloat(t.price);
            const q = parseFloat(t.qty);
            const ts = Number(t.time) || Date.now();
            return {
              id: `bn_${t.id}_${ts}`,
              price: roundPrice(p),
              amount: Number(q.toFixed(4)),
              side: t.isBuyerMaker ? ('sell' as const) : ('buy' as const),
              time: new Date(ts).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              }),
            };
          });
        const payload = { trades, source: 'binance-live' };
        recentTradesCache[symbol] = { ts: Date.now(), data: payload };
        return payload;
      }
    } catch {
      // Fall through to simulated trades anchored on live price
    }
  }

  const market = getCachedMarketAsset(symbol);
  const basePrice = market.price;
  const trades = Array.from({ length: 20 }).map((_, idx) => {
    const isBuy = Math.random() > 0.48;
    const delta = (Math.random() - 0.5) * 0.002 * basePrice;
    const price = roundPrice(basePrice + delta);
    const amount = Number((Math.random() * 1.8 + 0.05).toFixed(4));
    return {
      id: `sim_${Date.now() - idx * 2400}_${idx}`,
      price,
      amount,
      side: isBuy ? ('buy' as const) : ('sell' as const),
      time: new Date(Date.now() - idx * 2400).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    };
  });
  const payload = { trades, source: 'simulated' };
  recentTradesCache[symbol] = { ts: Date.now(), data: payload };
  return payload;
}

const BINANCE_INTERVAL_MAP: Record<string, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1H': '1h',
  '4H': '4h',
  '1D': '1d',
  '1W': '1w',
};

const YAHOO_RANGE_MAP: Record<string, { interval: string; range: string }> = {
  '1m': { interval: '1m', range: '1d' },
  '5m': { interval: '5m', range: '5d' },
  '15m': { interval: '15m', range: '5d' },
  '1H': { interval: '1h', range: '1mo' },
  '4H': { interval: '1h', range: '3mo' },
  '1D': { interval: '1d', range: '1y' },
  '1W': { interval: '1wk', range: '5y' },
};

export async function getLiveCandles(
  symbol: string,
  timeframe = '15m',
  limit = 360
): Promise<{
  symbol: string;
  timeframe: string;
  candles: Array<{ time: number; open: number; high: number; low: number; close: number }>;
  volumes: Array<{ time: number; value: number; color: string }>;
  source: string;
}> {
  const safeLimit = Math.max(50, Math.min(500, limit));
  const cacheKey = `${symbol}_${timeframe}_${safeLimit}`;
  const cached = candlesCache[cacheKey];
  if (cached && Date.now() - cached.ts < 15_000) {
    return cached.data;
  }

  const binanceSym = BINANCE_SYMBOL_MAP[symbol];
  if (binanceSym) {
    try {
      const interval = BINANCE_INTERVAL_MAP[timeframe] || '15m';
      const rows = await fetchJsonWithTimeout(
        `https://api.binance.com/api/v3/klines?symbol=${binanceSym}&interval=${interval}&limit=${safeLimit}`,
        3500
      );
      if (Array.isArray(rows) && rows.length > 0) {
        const candles: Array<{ time: number; open: number; high: number; low: number; close: number }> = [];
        const volumes: Array<{ time: number; value: number; color: string }> = [];

        for (const r of rows) {
          const time = Math.floor(Number(r[0]) / 1000);
          const open = roundPrice(parseFloat(r[1]));
          const high = roundPrice(parseFloat(r[2]));
          const low = roundPrice(parseFloat(r[3]));
          const close = roundPrice(parseFloat(r[4]));
          const vol = parseFloat(r[5]) || 0;
          if (!Number.isFinite(time) || !Number.isFinite(close) || close <= 0) continue;

          candles.push({ time, open, high, low, close });
          volumes.push({
            time,
            value: Math.round(vol * 100) / 100,
            color: close >= open ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)',
          });
        }

        if (candles.length > 0) {
          const payload = { symbol, timeframe, candles, volumes, source: 'binance-live' };
          candlesCache[cacheKey] = { ts: Date.now(), data: payload };
          return payload;
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  const yahooTicker = YAHOO_SYMBOL_MAP[symbol];
  if (yahooTicker) {
    try {
      const cfg = YAHOO_RANGE_MAP[timeframe] || YAHOO_RANGE_MAP['15m'];
      const json = await fetchJsonWithTimeout(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
          yahooTicker
        )}?interval=${cfg.interval}&range=${cfg.range}`,
        3500
      );
      const res = json?.chart?.result?.[0];
      const timestamps: number[] = Array.isArray(res?.timestamp) ? res.timestamp : [];
      const quote = res?.indicators?.quote?.[0];
      if (timestamps.length > 0 && quote) {
        const candles: Array<{ time: number; open: number; high: number; low: number; close: number }> = [];
        const volumes: Array<{ time: number; value: number; color: string }> = [];
        for (let i = 0; i < timestamps.length; i++) {
          const t = timestamps[i];
          const o = Number(quote.open?.[i]);
          const h = Number(quote.high?.[i]);
          const l = Number(quote.low?.[i]);
          const c = Number(quote.close?.[i]);
          const v = Number(quote.volume?.[i] ?? 1000);
          if (![t, o, h, l, c].every((n) => Number.isFinite(n) && n > 0)) continue;

          candles.push({
            time: t,
            open: roundPrice(o),
            high: roundPrice(h),
            low: roundPrice(l),
            close: roundPrice(c),
          });
          volumes.push({
            time: t,
            value: Number.isFinite(v) && v > 0 ? Math.round(v) : 1000,
            color: c >= o ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)',
          });
        }
        if (candles.length >= 20) {
          const payload = { symbol, timeframe, candles, volumes, source: 'yahoo-live' };
          candlesCache[cacheKey] = { ts: Date.now(), data: payload };
          return payload;
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  return { symbol, timeframe, candles: [], volumes: [], source: 'simulated' };
}
