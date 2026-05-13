/**
 * FILTER LOGIC — Toàn bộ điều kiện alert
 * Dựa theo pattern: Stealth → Accumulation → Volume Expansion → Breakout
 */

const config = require("./config");

// ─── Individual checks ────────────────────────────────────────────────────────

function checkMcap(token) {
  return token.mcap >= config.filters.minMcap && token.mcap <= config.filters.maxMcap;
}

function checkLiquidity(token) {
  return token.liquidity >= config.filters.minLiquidity;
}

function checkLiqRatio(token) {
  return token.liqRatio >= config.filters.minLiqRatio;
}

function checkVolumeSpike(token) {
  return token.volSpikePct >= config.filters.minVolSpikePct;
}

function checkBuySellRatio(token) {
  return token.buySellRatio >= config.filters.minBuySellRatio;
}

function checkPriceChange5m(token) {
  // Không tăng quá nóng — dấu hiệu accumulation thật
  return Math.abs(token.priceChange5m) <= config.filters.maxPriceChange5m;
}

function checkRetracement(token) {
  return token.retracement <= config.filters.maxRetracement;
}

function checkAge(token) {
  return token.ageHours <= config.filters.maxAgeHours;
}

function checkHoldersGrowing(token) {
  return token.holdersGrowing;
}

function checkHoneypot(token) {
  return !token.honeypot;
}

// ─── Holder count (Helius) ────────────────────────────────────────────────────
function checkHolderCount(token) {
  if (!token.holderCount) return true; // skip nếu không có Helius key
  return token.holderCount >= config.filters.minHolderCount;
}

// Top 10 holder không giữ quá nhiều supply
function checkHolderConcentration(token) {
  if (token.topConcentration === 0) return true; // không có data → pass
  return token.topConcentration <= (config.filters.maxTopConcentration || 0.85);
}

// Smart money wallets (Birdeye)
function checkSmartMoney(token) {
  // Nếu không có Birdeye → không block, chỉ dùng để boost score
  return token.smartMoneyCount >= 0;
}

// Unique wallets mua trong 5m (Birdeye)
function checkUniqueBuyers(token) {
  if (!token.uniqueWallets5m) return true;
  return token.uniqueWallets5m >= 3; // ít nhất 3 ví khác nhau đang mua
}

// Dev/creator không giữ quá nhiều
function checkDevHolding(token) {
  if (!token.creatorPercentage) return true;
  return token.creatorPercentage < 0.15; // dev không giữ quá 15%
}

// Token không mintable (có thể in thêm vô hạn)
function checkNotMintable(token) {
  return !token.isMintable;
}

// Rugcheck score
function checkRugScore(token) {
  if (token.rugScore < 0) return true; // no data → pass
  return token.rugScore <= (config.filters.maxRugScore || 5000);
}


function checkConsolidation(token) {
  // 1h tăng mạnh nhưng 5m flat → đang giữ range sau pump
  const strongMove1h = token.priceChange1h > 50;
  const flat5m = Math.abs(token.priceChange5m) < 15;
  const volumeNotDead = token.volume5m > 500;
  return strongMove1h && flat5m && volumeNotDead;
}

// Volume sustain: volume không chết sau spike
function checkVolumeSustain(token) {
  return token.volume5m > 1000 && token.buys5m > 5;
}

// Sideway detection: giá flat ở vùng thấp trước khi pump
function checkStealth(token) {
  const flatPrice = Math.abs(token.priceChange1h) < 15;
  const lowMcap = token.mcap < 200000;
  const freshToken = token.ageHours < 12;
  return flatPrice && lowMcap && freshToken;
}

// LP burned từ Rugcheck (soft signal — pump.fun token thường không burn LP)
function checkLpBurned(token) {
  return true; // không block, chỉ dùng để hiện trong alert
}

// Mint disabled (từ Rugcheck)
function checkMintDisabled(token) {
  if (token.mintDisabled === undefined) return true; // no data → pass
  return token.mintDisabled;
}

// Freeze disabled (từ Rugcheck)  
function checkFreezeDisabled(token) {
  if (token.freezeDisabled === undefined) return true;
  return token.freezeDisabled;
}

// ─── Run all filters ──────────────────────────────────────────────────────────
function checkAllFilters(token) {
  return {
    mcap:                checkMcap(token),
    liquidity:           checkLiquidity(token),
    liqRatio:            checkLiqRatio(token),
    volumeSpike:         checkVolumeSpike(token),
    buySellRatio:        checkBuySellRatio(token),
    priceChange5m:       checkPriceChange5m(token),
    retracement:         checkRetracement(token),
    age:                 checkAge(token),
    holdersGrowing:      checkHoldersGrowing(token),
    honeypot:            checkHoneypot(token),
    consolidation:       checkConsolidation(token),
    volumeSustain:       checkVolumeSustain(token),
    stealth:             checkStealth(token),
    // Helius
    holderCount:         checkHolderCount(token),
    holderConcentration: checkHolderConcentration(token),
    // Birdeye
    uniqueBuyers:        checkUniqueBuyers(token),
    devHolding:          checkDevHolding(token),
    notMintable:         checkNotMintable(token),
    // Rugcheck
    rugScore:            checkRugScore(token),
    // Rugcheck enhanced
    mintDisabled:        checkMintDisabled(token),
    freezeDisabled:      checkFreezeDisabled(token),
    rugScore:            checkRugScore(token),
    lpBurned:            checkLpBurned(token),
    // Smart money: không block, chỉ score
    smartMoney:          (token.smartMoneyCount || 0) >= 2,
  };
}

// ─── AI Score (0-100) ─────────────────────────────────────────────────────────
const WEIGHTS = {
  volumeSpike:         20,
  buySellRatio:        15,
  smartMoney:          15,
  liqRatio:            10,
  holderCount:          8,
  holderConcentration:  7,
  uniqueBuyers:         6,
  holdersGrowing:       4,
  retracement:          4,
  consolidation:        4,
  mintDisabled:         3,   // Rugcheck: mint authority tắt
  freezeDisabled:       2,   // Rugcheck: freeze authority tắt
  notMintable:          2,
  stealth:              2,
  devHolding:           2,
  rugScore:             2,
};

function calcScore(token, filterResult) {
  let score = 0;
  let total = 0;

  for (const [key, weight] of Object.entries(WEIGHTS)) {
    total += weight;
    if (filterResult[key]) {
      score += weight;
    }
  }

  // Bonus points
  if (token.volSpikePct > 500) score = Math.min(100, score + 5);
  if (token.buySellRatio > 4) score = Math.min(100, score + 5);
  if (token.mcap < 150000 && token.mcap > 50000) score = Math.min(100, score + 5);

  return Math.round((score / total) * 100);
}

// ─── Alert level ──────────────────────────────────────────────────────────────
function getAlertLevel(filterResult, score, token) {
  const f = filterResult;

  // Điều kiện cơ bản bắt buộc
  const basePassed = f.mcap && f.liquidity && f.honeypot && f.age;
  if (!basePassed) return "NONE";

  // PRE-PUMP: dòng tiền bất thường, chưa pump
  const prePump = f.volumeSpike && f.buySellRatio && f.priceChange5m && f.retracement;
  if (!prePump) return "NONE";

  // ULTRA: MC 100K-300K + consolidation sau pump thật
  if (
    score >= 80 &&
    token.mcap >= 80000 && token.mcap <= 350000 &&
    f.consolidation &&
    f.volumeSustain &&
    f.liqRatio &&
    !token.honeypot &&
    f.holderConcentration
  ) {
    return "ULTRA";
  }

  // STRONG: đủ điều kiện mạnh + không rug
  if (score >= 65 && f.liqRatio && f.volumeSustain && !token.honeypot && f.rugScore) {
    return "STRONG";
  }

  // PRE_PUMP: volume bắt đầu bất thường, chưa tăng nhiều
  if (score >= 45 && f.stealth && f.volumeSpike && !token.honeypot) {
    return "PRE_PUMP";
  }

  // Đủ base nhưng score thấp → watchlist không alert
  if (score >= 35) return "WATCHLIST";

  return "NONE";
}

module.exports = { checkAllFilters, calcScore, getAlertLevel };
