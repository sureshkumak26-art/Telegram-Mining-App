const commands = [
  { command: "start", description: "Open Telegram Miner" },
  { command: "help", description: "Show miner help" },
];

const welcomeMessage = [
  "🎉 Welcome to Telegram Miner!",
  "",
  "⛏️ Tap to mine points and track your mining balance.",
  "💎 Open your ETH wallet to view your wallet details.",
  "",
  "👥 Invite friends and earn referral rewards!",
].join("\n");

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function telegramRequest(endpoint: string, method: string, body?: unknown) {
  // Telegram long polling can hold a request for 25 seconds; allow extra time
  // for the HTTP response while keeping setup requests from hanging forever.
  const timeoutMs = method === "getUpdates" ? 35_000 : 15_000;
  const response = await fetch(`${endpoint}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await response.json() as { ok?: boolean; result?: any; description?: string };
  if (!response.ok || !data.ok) {
    throw new Error(`Telegram ${method} failed: ${data.description || response.status}`);
  }
  return data.result;
}

// Retry setup calls because a single temporary Render-to-Telegram network
// timeout must not permanently disable the bot until the next deployment.
async function telegramRequestWithRetry(endpoint: string, method: string, body?: unknown) {
  let delayMs = 1_000;
  for (let attempt = 1; ; attempt++) {
    try {
      return await telegramRequest(endpoint, method, body);
    } catch (error) {
      console.error(`Telegram ${method} attempt ${attempt} failed:`, error instanceof Error ? error.message : error);
      await sleep(delayMs);
      delayMs = Math.min(delayMs * 2, 30_000);
    }
  }
}

async function startCommandPolling(endpoint: string, webAppUrl: string) {
  let offset = 0;
  console.log("Telegram /start polling loop started.");
  while (true) {
    try {
      const updates = await telegramRequest(endpoint, "getUpdates", {
        offset,
        timeout: 25,
        allowed_updates: ["message"],
      }) as Array<any>;

      for (const update of updates) {
        offset = Math.max(offset, Number(update.update_id) + 1);
        const message = update.message;
        const messageText = typeof message?.text === "string" ? message.text.trim() : "";
        if (!message?.chat?.id || !/^\/(?:start|help)(?:@\w+)?(?:\s|$)/i.test(messageText)) continue;

        console.log(`Telegram command received: ${messageText.split(/\s/)[0]}`);
        await telegramRequestWithRetry(endpoint, "sendMessage", {
          chat_id: message.chat.id,
          text: welcomeMessage,
          reply_markup: {
            inline_keyboard: [[
              { text: "🚀 Launch Mini App", web_app: { url: webAppUrl } },
            ]],
          },
        });
        console.log("Telegram welcome message sent.");
      }
    } catch (error) {
      console.error("Telegram bot polling error:", error instanceof Error ? error.message : error);
      await sleep(3_000);
    }
  }
}

export async function configureTelegramBot() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const webAppUrl = process.env.TELEGRAM_WEB_APP_URL;
  if (!token || token === "replace_me") {
    throw new Error("TELEGRAM_BOT_TOKEN is missing or still set to replace_me in Render environment variables.");
  }
  if (!webAppUrl) {
    throw new Error("TELEGRAM_WEB_APP_URL is missing in Render environment variables.");
  }
  if (!/^https:\/\//i.test(webAppUrl)) throw new Error("TELEGRAM_WEB_APP_URL must use HTTPS.");

  const endpoint = `https://api.telegram.org/bot${token}`;

  // Keep retrying initialization in the background. The HTTP API and mining
  // service stay available while Telegram connectivity recovers.
  void (async () => {
    await telegramRequestWithRetry(endpoint, "deleteWebhook", { drop_pending_updates: false });
    await telegramRequestWithRetry(endpoint, "setMyCommands", { commands });
    await telegramRequestWithRetry(endpoint, "setChatMenuButton", {
      menu_button: { type: "web_app", text: "Open Miner", web_app: { url: webAppUrl } },
    });
    console.log("Telegram bot API configured; starting long polling.");
    await startCommandPolling(endpoint, webAppUrl);
  })().catch(error => {
    console.error("Telegram bot initialization stopped:", error);
  });
}
