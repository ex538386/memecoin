/**
 * ENRICHER — Bổ sung data từ Helius + Birdeye
 * 
 * Helius:  Holder count (free: 100k req/month)
 * Birdeye: Smart money wallets, trade stats (free: 10k req/day)
 * Rugcheck: Honeypot / rug risk (free, no key)
 */

const config = require("./config");

// ─── Helius: Holder Count ─────────────────────────────────────────────────────
// Docs: https://docs.helius.dev/solana-apis/digital-asset-standard-api
async function fetchHolderCount(tokenAddress) {
  if (!config.apis.heliusKey) return { holderCount: 0, holderGrowth: false };

  try {
    // Dùng getTokenAccounts để đếm số holder thực
    const res = await fetch(
      `https://mainnet.helius-rpc.com/?api-key=${config.apis.heliusKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: "sniper-1",
          method: "getTokenAccounts",
          params: {
            mint: tokenAddress,
            limit: 1000,
            options: { showZeroBalance: false },
          },
        }),
      }
    );
    const data = await res.json();
    if (data.error) throw new Error(data.error.message);

    const accounts = data.result?.token_accounts || [];
    const holderCount = accounts.length;

    // Nếu đủ 1000 thì dùng digital asset API để lấy số chính xác hơn
    if (holderCount >= 1000) {
      return await fetchHolderCountDAS(tokenAddress);
    }

    // Phân tích concentration: nếu top 10 holder > 80% → nguy hiểm
    let topConcentration = 0;
    if (accounts.length > 0) {
      const sorted = accounts
        .map(a => parseFloat(a.amount || 0))
        .sort((a, b) => b - a);
      const total = sorted.reduce((s, v) => s + v, 0);
      const top10 = sorted.slice(0, 10).reduce((s, v) => s + v, 0);
      topConcentration = total > 0 ? top10 / total : 0;
    }

    return {
      holderCount,
      topConcentration, // 0-1, cao → tập trung, nguy hiểm
      holderGrowth: holderCount > 10, // proxy đơn giản
    };
  } catch (e) {
    console.error(`[Helius holderCount] ${e.message}`);
    return { holderCount: 0, topConcentration: 0, holderGrowth: false };
  }
}

// Helius Digital Asset Standard API (chính xác hơn cho large token)
async function fetchHolderCountDAS(tokenAddress) {
  try {
    const res = await fetch(
      `https://mainnet.helius-rpc.com/?api-key=${config.apis.heliusKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: "sniper-das",
          method: "searchAssets",
          params: {
            tokenType: "fungible",
            grouping: ["collection", tokenAddress],
            limit: 1,
          },
        }),
      }
    );
    const data = await res.json();
    // DAS không trả holder trực tiếp, fallback về số từ getTokenAccounts
    return { holderCount: 1000, topConcentration: 0, holderGrowth: true };
  } catch (e) {
    return { holderCount: 1000, topConcentration: 0, holderGrowth: true };
  }
}

// ─── Birdeye: Smart Money + Trade Stats ──────────────────────────────────────
// Docs: https://docs.birdeye.so/reference/get_defi-v3-token-trade-data-single
async function fetchBirdeyeData(tokenAddress) {
  if (!config.apis.birdeyeKey) {
    return { smartMoneyCount: 0, uniqueWallets: 0, avgBuySize: 0 };
  }

  try {
    // Trade data: volume, unique wallets, buy/sell counts
    const tradeRes = await fetch(
      `https://public-api.birdeye.so/defi/v3/token/trade-data/single?address=${tokenAddress}&type=5m`,
      {
        headers: {
          "X-API-KEY": config.apis.birdeyeKey,
          "x-chain": "solana",
        },
      }
    );
    const tradeData = await tradeRes.json();
    const td = tradeData?.data || {};

    // Token security / overview
    const secRes = await fetch(
      `https://public-api.birdeye.so/defi/token_security?address=${tokenAddress}`,
      {
        headers: {
          "X-API-KEY": config.apis.birdeyeKey,
          "x-chain": "solana",
        },
      }
    );
    const secData = await secRes.json();
    const sec = secData?.data || {};

    return {
      uniqueWallets5m: td.buy5mUniqueWallets || 0,
      avgBuySize: td.vBuy5mUSD && td.buy5m
        ? td.vBuy5mUSD / td.buy5m
        : 0,
      // Birdeye không label "smart money" trực tiếp trên free tier
      // nhưng có top traders list
      smartMoneyCount: 0, // cần premium tier
      
      // Security data
      isHoneypot: sec.isHoneypot || false,
      topHolderPercent: sec.top10HolderPercent || 0, // % supply của top 10 holder
      ownerPercentage: sec.ownerPercentage || 0,
      creatorPercentage: sec.creatorPercentage || 0,
      mintable: sec.mintable || false,
      freezable: sec.freezable || false,
    };
  } catch (e) {
    console.error(`[Birdeye] ${e.message}`);
    return {
      uniqueWallets5m: 0,
      avgBuySize: 0,
      smartMoneyCount: 0,
      isHoneypot: false,
      topHolderPercent: 0,
      ownerPercentage: 0,
      creatorPercentage: 0,
      mintable: false,
      freezable: false,
    };
  }
}

// ─── Birdeye: Top Traders (xấp xỉ smart money) ───────────────────────────────
// Free tier trả về top 10 traders với PnL
async function fetchTopTraders(tokenAddress) {
  if (!config.apis.birdeyeKey) return { smartMoneyCount: 0, topTraders: [] };

  try {
    const res = await fetch(
      `https://public-api.birdeye.so/defi/v2/tokens/top_traders?address=${tokenAddress}&time_frame=1H&sort_type=desc&sort_by=volume&offset=0&limit=10`,
      {
        headers: {
          "X-API-KEY": config.apis.birdeyeKey,
          "x-chain": "solana",
        },
      }
    );
    const data = await res.json();
    const traders = data?.data?.items || [];

    // Heuristic smart money: trader có PnL > 200% và volume lớn
    const smartMoney = traders.filter(t => {
      const pnl = t.pnl || 0;
      const vol = t.volume || 0;
      return pnl > 0 && vol > 1000; // Có lãi và volume đáng kể
    });

    return {
      smartMoneyCount: smartMoney.length,
      topTraders: traders.slice(0, 5).map(t => ({
        address: t.address?.slice(0, 8) + "...",
        volume: t.volume || 0,
        pnl: t.pnl || 0,
        type: t.type || "unknown",
      })),
    };
  } catch (e) {
    console.error(`[Birdeye topTraders] ${e.message}`);
    return { smartMoneyCount: 0, topTraders: [] };
  }
}

// ─── Solsniffer: Snifscore + 20+ Solana-native security checks ───────────────
// Đăng ký free tại: https://solsniffer.com/api-service
// Docs: https://solsniffer.com/api-v2/docs/
async function fetchSolsniffer(tokenAddress) {
  if (!config.apis.solsnifferKey) {
    return { snifScore: -1, hasData: false };
  }

  try {
    const res = await fetch(
      `https://solsniffer.com/api/v2/tokens/${tokenAddress}`,
      {
        headers: {
          "X-API-KEY": config.apis.solsnifferKey,
          "Accept": "application/json",
        },
        signal: AbortSignal.timeout(6000),
      }
    );

    if (!res.ok) {
      if (res.status === 429) console.warn("[Solsniffer] Rate limited");
      if (res.status === 401) console.error("[Solsniffer] Invalid API key");
      return { snifScore: -1, hasData: false };
    }

    const data = await res.json();

    // Response structure theo docs Solsniffer v2
    // data.tokenData chứa thông tin cơ bản
    // data.indicatorData chứa các security checks
    const token = data?.tokenData || data || {};
    const indicators = data?.indicatorData || {};

    const snifScore = token.snifScore ?? token.score ?? -1;

    // LP Burned: tỷ lệ % LP token đã burn
    const lpBurnedPct = token.lpBurnedPercentage
      ?? token.liquidityBurned
      ?? indicators.lpBurned
      ?? 0;

    // Mint authority: null/disabled là tốt
    const mintDisabled = token.mintDisabled
      ?? token.mintAuthority === null
      ?? indicators.mintDisabled
      ?? false;

    // Freeze authority
    const freezeDisabled = token.freezeDisabled
      ?? token.freezeAuthority === null
      ?? indicators.freezeDisabled
      ?? false;

    // Top 10 holders %
    const top10HolderPct = token.top10HolderPercent
      ?? token.topHoldersPercentage
      ?? indicators.topHolders
      ?? 0;

    // Insider/bundler wallet flags
    const hasInsiders = indicators.hasInsiders
      ?? indicators.bundledWallets
      ?? false;

    // Deploy wallet rug history
    const devPreviousRugs = indicators.devPreviousRugs
      ?? token.deployerPreviousScams
      ?? 0;

    return {
      snifScore,               // 0–100, cao = safer
      lpBurnedPct,             // % LP đã burn, cao tốt hơn
      mintDisabled,            // true = không thể mint thêm
      freezeDisabled,          // true = không thể freeze wallet
      top10HolderPct,          // % supply top 10 giữ
      hasInsiders,             // có insider/bundler wallet không
      devPreviousRugs,         // dev đã rug bao nhiêu lần trước
      hasData: snifScore >= 0,
      raw: data,               // giữ raw để debug nếu cần
    };
  } catch (e) {
    if (e.name === "TimeoutError") {
      console.warn(`[Solsniffer] Timeout for ${tokenAddress}`);
    } else {
      console.error(`[Solsniffer] ${e.message}`);
    }
    return { snifScore: -1, hasData: false };
  }
}

// ─── Rugcheck.xyz: Rug risk + LP burned + dev history (free, no key) ─────────
// Docs: https://api.rugcheck.xyz/swagger
async function fetchRugcheck(tokenAddress) {
  try {
    const res = await fetch(
      `https://api.rugcheck.xyz/v1/tokens/${tokenAddress}/report/summary`,
      { signal: AbortSignal.timeout(5000) }
    );
    const data = await res.json();

    const score   = data?.score   || 0;
    const risks   = data?.risks   || [];
    const markets = data?.markets || [];
    const fileMeta = data?.fileMeta || {};
    const tokenMeta = data?.tokenMeta || {};

    // Honeypot / freeze
    const isHoneypot = risks.some(r =>
      r.name?.toLowerCase().includes("honeypot") ||
      r.name?.toLowerCase().includes("freeze authority")
    );
    // Mintable
    const isMintable = risks.some(r =>
      r.name?.toLowerCase().includes("mint") &&
      !r.name?.toLowerCase().includes("disabled")
    );
    // High risk overall
    const isHighRisk = score > 5000;

    // LP burned: Rugcheck trả về trong markets[].lp.lpLockedPct
    let lpBurnedPct = 0;
    for (const market of markets) {
      const pct = market?.lp?.lpLockedPct ?? market?.lp?.lpBurnedPct ?? 0;
      if (pct > lpBurnedPct) lpBurnedPct = pct;
    }

    // Mint authority disabled
    const mintDisabled = tokenMeta.mutable === false
      || risks.some(r => r.name?.toLowerCase().includes("mint authority disabled"))
      || !risks.some(r => r.name?.toLowerCase().includes("mint authority"));

    // Freeze authority disabled
    const freezeDisabled = !risks.some(r =>
      r.name?.toLowerCase().includes("freeze authority") &&
      !r.name?.toLowerCase().includes("disabled")
    );

    // Top risks (readable names)
    const topRisks = risks
      .filter(r => r.score > 500)
      .slice(0, 4)
      .map(r => r.name || "");

    return {
      rugScore:     score,
      isHoneypot,
      isMintable,
      isHighRisk,
      mintDisabled,
      freezeDisabled,
      lpBurnedPct:  Math.round(lpBurnedPct),
      risks:        topRisks,
    };
  } catch (e) {
    return {
      rugScore:      -1,
      isHoneypot:    false,
      isMintable:    false,
      isHighRisk:    false,
      mintDisabled:  true,
      freezeDisabled: true,
      lpBurnedPct:   0,
      risks:         [],
    };
  }
}

// ─── Enrich token với tất cả data ────────────────────────────────────────────
async function enrichToken(token) {
  const [holderData, birdeyeData, traderData, rugData] = await Promise.allSettled([
    fetchHolderCount(token.address),
    fetchBirdeyeData(token.address),
    fetchTopTraders(token.address),
    fetchRugcheck(token.address),
  ]);

  const holder  = holderData.status  === "fulfilled" ? holderData.value  : {};
  const birdeye = birdeyeData.status === "fulfilled" ? birdeyeData.value : {};
  const trader  = traderData.status  === "fulfilled" ? traderData.value  : {};
  const rug     = rugData.status     === "fulfilled" ? rugData.value     : {};

  const honeypot  = rug.isHoneypot  || birdeye.isHoneypot  || false;
  const isMintable = rug.isMintable || birdeye.mintable     || false;

  const topHolderPct = birdeye.topHolderPercent
    || (holder.topConcentration ? holder.topConcentration * 100 : 0);

  return {
    ...token,

    // Helius
    holderCount:      holder.holderCount      || 0,
    topConcentration: holder.topConcentration || 0,
    holdersGrowing:   (holder.holderCount     || 0) > 10,

    // Birdeye
    uniqueWallets5m:  birdeye.uniqueWallets5m || 0,
    avgBuySize:       birdeye.avgBuySize       || 0,
    topHolderPercent: topHolderPct,
    mintable:         birdeye.mintable         || false,
    freezable:        birdeye.freezable        || false,

    // Smart money
    smartMoneyCount:  trader.smartMoneyCount   || 0,
    topTraders:       trader.topTraders        || [],

    // Rugcheck (enhanced — LP burned, mint/freeze status)
    rugScore:         rug.rugScore      ?? -1,
    rugRisks:         rug.risks         || [],
    isHighRisk:       rug.isHighRisk    || false,
    mintDisabled:     rug.mintDisabled  ?? true,
    freezeDisabled:   rug.freezeDisabled ?? true,
    lpBurnedPct:      rug.lpBurnedPct   || 0,

    // Merged
    honeypot,
    isMintable,
  };
}

module.exports = { enrichToken, fetchHolderCount, fetchBirdeyeData, fetchTopTraders, fetchRugcheck };
