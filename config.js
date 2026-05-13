/**
 * CONFIG — Chỉnh tất cả ở đây
 */

module.exports = {

  // ─── Telegram ──────────────────────────────────────────────────────────────
  telegram: {
    botToken: process.env.TG_BOT_TOKEN || "YOUR_BOT_TOKEN_HERE",
    chatId:   process.env.TG_CHAT_ID   || "YOUR_CHAT_ID_HERE",
  },

  // ─── API Keys ──────────────────────────────────────────────────────────────
  apis: {
    // Helius (holder count) — free tại https://helius.dev → 100k req/month
    heliusKey: process.env.HELIUS_API_KEY || "",

    // Birdeye (smart money, token security) — free tại https://birdeye.so/developer
    // Free tier: 10k req/day
    birdeyeKey: process.env.BIRDEYE_API_KEY || "",

    // Solsniffer: KHÔNG dùng — free plan chỉ 100 calls/month (hết trong 1.5h)
    // Rugcheck thay thế hoàn toàn: LP burned, mint/freeze, rug score — free unlimited
  },

  // ─── Scan settings ─────────────────────────────────────────────────────────
  scanIntervalMs: 60_000,

  // ─── Filter thresholds ─────────────────────────────────────────────────────
  filters: {
    minMcap:          30_000,
    maxMcap:         800_000,
    minLiquidity:     15_000,
    minLiqRatio:        0.08,
    minVolSpikePct:      200,
    minBuySellRatio:     1.8,
    maxPriceChange5m:     30,
    maxRetracement:       40,
    maxAgeHours:          48,

    // Holder filters (dùng được khi có Helius key)
    minHolderCount:       10,
    maxTopConcentration: 0.80,  // Top 10 holder không giữ quá 80% supply

    // Rug filters
    maxRugScore:        5000,   // Rugcheck score (0 = safe)
  },

  minAlertLevel: "PRE_PUMP",
  debug: false,
};
