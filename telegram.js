/**
 * TELEGRAM ALERT
 * Gửi message đẹp về Telegram channel/group
 */

const config = require("./config");

const ALERT_EMOJI = {
  ULTRA:    "🔥",
  STRONG:   "⚡",
  PRE_PUMP: "👁",
  WATCHLIST: "📋",
};

const ALERT_LABEL = {
  ULTRA:    "🔥 ULTRA SIGNAL",
  STRONG:   "⚡ STRONG ALERT",
  PRE_PUMP: "👁 PRE-PUMP DETECTED",
  WATCHLIST: "📋 WATCHLIST",
};

const STAGE_DESC = {
  ULTRA:       "Consolidation trên breakout zone — leg 2 xác suất cao",
  STRONG:      "Smart money vào, volume sustain — setup đẹp",
  PRE_PUMP:    "Volume bất thường, giá chưa pump — vùng RR tốt nhất",
  WATCHLIST:   "Cần theo dõi thêm",
};

function formatMoney(n) {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000)     return `$${(n / 1000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function formatPct(n, withSign = true) {
  const s = withSign && n > 0 ? "+" : "";
  return `${s}${n.toFixed(1)}%`;
}

function scoreBar(score) {
  const filled = Math.round(score / 10);
  const empty = 10 - filled;
  return "█".repeat(filled) + "░".repeat(empty) + ` ${score}/100`;
}

function buildMessage(token) {
  const f = token.filterResult;
  const emoji = ALERT_EMOJI[token.alertLevel];
  const label = ALERT_LABEL[token.alertLevel];
  const desc = STAGE_DESC[token.alertLevel];

  const checkLine = (pass, text) => `${pass ? "✅" : "❌"} ${text}`;

  const dexUrl = token.url || `https://dexscreener.com/solana/${token.pairAddress}`;
  const gmgnUrl = `https://gmgn.ai/sol/token/${token.address}`;
  const rugcheckUrl = `https://rugcheck.xyz/tokens/${token.address}`;

  const lines = [
    `${emoji} *${label}*`,
    ``,
    `*${token.name}* \\(\\$${escMd(token.symbol)}\\)`,
    `📍 Solana · ${escMd(token.dexId || "DEX")}`,
    ``,
    `━━━━━━━━━━━━━━━━━━`,
    `💰 MC: *${escMd(formatMoney(token.mcap))}*`,
    `💧 Liquidity: *${escMd(formatMoney(token.liquidity))}* \\(${escMd((token.liqRatio * 100).toFixed(1))}%\\)`,
    `📈 Price 5m: *${escMd(formatPct(token.priceChange5m))}* · 1h: *${escMd(formatPct(token.priceChange1h))}*`,
    ``,
    `📊 Volume 5m: *${escMd(formatMoney(token.volume5m))}*`,
    `🚀 Vol Spike: *${escMd(formatPct(token.volSpikePct))}*`,
    `🟢 Buy/Sell: *${escMd(token.buySellRatio.toFixed(1))}x* \\(${token.buys5m}B / ${token.sells5m}S\\)`,
    token.uniqueWallets5m > 0
      ? `👥 Unique buyers 5m: *${token.uniqueWallets5m}*`
      : null,
    `⏳ Age: *${escMd(token.ageHours.toFixed(1))}h*`,
    ``,
    // Holder data
    token.holderCount > 0
      ? `👤 Holders: *${token.holderCount}* ${token.topConcentration > 0 ? `\\(top10: ${escMd((token.topConcentration * 100).toFixed(0))}%\\)` : ""}`
      : null,
    // Smart money
    token.smartMoneyCount > 0
      ? `🧠 Smart money: *${token.smartMoneyCount} wallets* ✅`
      : `🧠 Smart money: _not detected_`,
    // Security — Rugcheck (free, no key)
    `🛡 Rugcheck: *${token.rugScore >= 0 ? escMd(String(token.rugScore)) : "N/A"}*${token.rugScore > 3000 ? " ⚠️" : token.rugScore >= 0 ? " ✅" : ""}`,
    escMd([
      token.mintDisabled   ? "✅ Mint off"   : "❌ Mint ON",
      token.freezeDisabled ? "✅ Freeze off" : "❌ Freeze ON",
      token.lpBurnedPct > 0
        ? (token.lpBurnedPct >= 80 ? `🔥 LP ${token.lpBurnedPct}% burned` : `⚠️ LP ${token.lpBurnedPct}% burned`)
        : "⚠️ LP not burned",
    ].join(" · ")),
    token.isMintable ? `⚠️ _Token is MINTABLE_` : null,
    token.rugRisks?.length > 0
      ? `⚠️ Risks: ${escMd(token.rugRisks.join(", "))}`
      : null,
    ``,
    `🎯 *AI Score: ${scoreBar(token.score)}*`,
    ``,
    `*Conditions:*`,
    checkLine(f.mcap,                `MC in range`),
    checkLine(f.liquidity,           `Liquidity > $15K`),
    checkLine(f.liqRatio,            `Liq/MC > 8%`),
    checkLine(f.volumeSpike,         `Volume spike > 200%`),
    checkLine(f.buySellRatio,        `Buy/Sell > 1.8x`),
    checkLine(f.priceChange5m,       `Price change 5m < 30%`),
    checkLine(f.retracement,         `Retracement < 40%`),
    checkLine(f.age,                 `Token age < 48h`),
    checkLine(f.honeypot,            `Honeypot safe`),
    checkLine(f.rugScore,            `Rugcheck score ok`),
    checkLine(f.mintDisabled,        `Mint authority off`),
    checkLine(f.freezeDisabled,      `Freeze authority off`),
    checkLine(f.holderCount,         `Holders ≥ 10`),
    checkLine(f.holderConcentration, `Top10 conc. < 80%`),
    checkLine(f.notMintable,         `Not mintable`),
    checkLine(f.rugScore,            `Rugcheck ok`),
    checkLine(f.consolidation,       `Consolidating above breakout`),
    ``,
    `💡 _${escMd(desc)}_`,
    ``,
    `━━━━━━━━━━━━━━━━━━`,
    `[DexScreener](${dexUrl}) · [GMGN](${gmgnUrl}) · [RugCheck](${rugcheckUrl})`,
    ``,
    `\`${token.address}\``,
  ].filter(l => l !== null);

  return lines.join("\n");
}

// Escape Markdown v2 special chars
function escMd(str) {
  if (typeof str !== "string") str = String(str);
  return str.replace(/[_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
}

async function sendTelegramAlert(token) {
  const text = buildMessage(token);

  const body = JSON.stringify({
    chat_id: config.telegram.chatId,
    text,
    parse_mode: "MarkdownV2",
    disable_web_page_preview: true,
  });

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${config.telegram.botToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      }
    );
    const data = await res.json();
    if (!data.ok) {
      console.error(`[Telegram] Error: ${data.description}`);
      // Log raw text để debug
      if (config.debug) {
        console.log("[Telegram] Message was:\n", text);
      }
    } else {
      console.log(`   ✅ Alerted ${token.symbol} (${token.alertLevel}) to Telegram`);
    }
  } catch (e) {
    console.error(`[Telegram] fetch error:`, e.message);
  }
}

// Gửi tin nhắn plain text (dùng cho startup/heartbeat)
async function sendTelegramText(text) {
  try {
    await fetch(
      `https://api.telegram.org/bot${config.telegram.botToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: config.telegram.chatId,
          text,
          parse_mode: "HTML",
        }),
      }
    );
  } catch (e) {
    console.error("[Telegram plain]", e.message);
  }
}

module.exports = { sendTelegramAlert, sendTelegramText };
