const DEFAULT_SETTINGS = {
  apiBaseUrl: "http://localhost:5000",
  userId: "demo-user",
  blockedSites: ["facebook.com", "instagram.com", "x.com"],
  dashboardUrl: "http://localhost:5173",
  syncEnabled: true
};

const CATEGORY_PATTERNS = {
  study: [
    "coursera.org",
    "udemy.com",
    "edx.org",
    "khanacademy.org",
    "wikipedia.org",
    "scholar.google.com",
    "notion.so"
  ],
  code: [
    "github.com",
    "stackoverflow.com",
    "gitlab.com",
    "bitbucket.org",
    "npmjs.com",
    "developer.mozilla.org",
    "vercel.com"
  ],
  sport: ["espn.com", "cricbuzz.com", "nba.com", "fifa.com", "ufc.com"],
  entertainment: ["youtube.com", "netflix.com", "primevideo.com", "hotstar.com", "spotify.com", "twitch.tv"],
  social: ["facebook.com", "instagram.com", "x.com", "reddit.com", "linkedin.com", "discord.com"],
  shopping: ["amazon.com", "flipkart.com", "ebay.com", "walmart.com"],
  news: ["nytimes.com", "bbc.com", "cnn.com", "thehindu.com", "ndtv.com"]
};

const PRODUCTIVE_CATEGORIES = new Set(["study", "code"]);
const DISTRACTING_CATEGORIES = new Set(["entertainment", "social"]);
const FLUSH_INTERVAL_MINUTES = 1;

let activeState = {
  tabId: null,
  url: null,
  hostname: null,
  title: null,
  startedAt: null
};

function getDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function formatHostname(urlString) {
  try {
    return new URL(urlString).hostname.replace(/^www\./, "");
  } catch (error) {
    return "";
  }
}

function categorizeHostname(hostname) {
  if (!hostname) {
    return "other";
  }

  for (const [category, patterns] of Object.entries(CATEGORY_PATTERNS)) {
    if (patterns.some((pattern) => hostname === pattern || hostname.endsWith(`.${pattern}`))) {
      return category;
    }
  }

  if (hostname.includes("docs") || hostname.includes("learn")) {
    return "study";
  }

  if (hostname.includes("dev") || hostname.includes("code")) {
    return "code";
  }

  return "other";
}

async function ensureDefaults() {
  const current = await chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
  const updates = {};

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    if (current[key] === undefined) {
      updates[key] = value;
    }
  }

  if (Object.keys(updates).length) {
    await chrome.storage.sync.set(updates);
  }
}

async function getSettings() {
  return chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
}

async function getUsageStore() {
  const data = await chrome.storage.local.get(["usageByDate", "pendingSync"]);
  return {
    usageByDate: data.usageByDate || {},
    pendingSync: data.pendingSync || []
  };
}

function buildUsageRecord({ hostname, url, title, seconds, startedAt }) {
  const category = categorizeHostname(hostname);
  return {
    hostname,
    url,
    title,
    seconds,
    category,
    productivityType: PRODUCTIVE_CATEGORIES.has(category)
      ? "productive"
      : DISTRACTING_CATEGORIES.has(category)
        ? "distracting"
        : "neutral",
    startedAt,
    date: getDateKey(new Date(startedAt))
  };
}

async function flushActiveTab(reason = "switch") {
  if (!activeState.tabId || !activeState.startedAt || !activeState.hostname) {
    activeState = { tabId: null, url: null, hostname: null, title: null, startedAt: null };
    return;
  }

  const elapsedSeconds = Math.max(1, Math.round((Date.now() - activeState.startedAt) / 1000));
  const usageRecord = buildUsageRecord({
    hostname: activeState.hostname,
    url: activeState.url,
    title: activeState.title,
    seconds: elapsedSeconds,
    startedAt: activeState.startedAt
  });

  const { usageByDate, pendingSync } = await getUsageStore();
  const dayRecords = usageByDate[usageRecord.date] || {};
  const siteRecord = dayRecords[usageRecord.hostname] || {
    hostname: usageRecord.hostname,
    title: usageRecord.title,
    url: usageRecord.url,
    seconds: 0,
    category: usageRecord.category,
    productivityType: usageRecord.productivityType,
    visits: 0,
    lastActiveAt: usageRecord.startedAt
  };

  siteRecord.seconds += usageRecord.seconds;
  siteRecord.visits += 1;
  siteRecord.title = usageRecord.title || siteRecord.title;
  siteRecord.url = usageRecord.url || siteRecord.url;
  siteRecord.category = usageRecord.category;
  siteRecord.productivityType = usageRecord.productivityType;
  siteRecord.lastActiveAt = Date.now();

  usageByDate[usageRecord.date] = {
    ...dayRecords,
    [usageRecord.hostname]: siteRecord
  };

  pendingSync.push({
    ...usageRecord,
    flushedFor: reason,
    capturedAt: Date.now()
  });

  await chrome.storage.local.set({ usageByDate, pendingSync });
  activeState = { tabId: null, url: null, hostname: null, title: null, startedAt: null };
}

async function shouldBlock(hostname) {
  const { blockedSites } = await getSettings();
  return blockedSites.some((site) => hostname === site || hostname.endsWith(`.${site}`));
}

async function redirectIfBlocked(tabId, urlString) {
  const hostname = formatHostname(urlString);
  if (!hostname) {
    return false;
  }

  const blocked = await shouldBlock(hostname);
  if (!blocked) {
    return false;
  }

  const blockedUrl = chrome.runtime.getURL(`blocked.html?site=${encodeURIComponent(hostname)}`);
  await chrome.tabs.update(tabId, { url: blockedUrl });
  return true;
}

async function setActiveTab(tabId) {
  if (!tabId && tabId !== 0) {
    await flushActiveTab("clear");
    return;
  }

  const tab = await chrome.tabs.get(tabId);
  if (!tab || !tab.url || !/^https?:/.test(tab.url)) {
    await flushActiveTab("unsupported");
    return;
  }

  const blocked = await redirectIfBlocked(tab.id, tab.url);
  if (blocked) {
    await flushActiveTab("blocked");
    return;
  }

  if (activeState.tabId === tab.id && activeState.url === tab.url) {
    return;
  }

  await flushActiveTab("switch");
  activeState = {
    tabId: tab.id,
    url: tab.url,
    hostname: formatHostname(tab.url),
    title: tab.title || formatHostname(tab.url),
    startedAt: Date.now()
  };
}

async function syncPendingRecords() {
  const settings = await getSettings();
  if (!settings.syncEnabled || !settings.apiBaseUrl || !settings.userId) {
    return;
  }

  const { pendingSync } = await getUsageStore();
  if (!pendingSync.length) {
    return;
  }

  try {
    const response = await fetch(`${settings.apiBaseUrl}/api/tracking/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: settings.userId,
        records: pendingSync
      })
    });

    if (!response.ok) {
      throw new Error(`Sync failed with status ${response.status}`);
    }

    await chrome.storage.local.set({ pendingSync: [] });
  } catch (error) {
    console.warn("FocusPulse sync failed", error);
  }
}

async function syncBlocklistFromBackend() {
  const settings = await getSettings();
  if (!settings.syncEnabled || !settings.apiBaseUrl || !settings.userId) {
    return;
  }

  try {
    const response = await fetch(
      `${settings.apiBaseUrl}/api/blocklist?userId=${encodeURIComponent(settings.userId)}`
    );

    if (!response.ok) {
      throw new Error(`Blocklist sync failed with status ${response.status}`);
    }

    const data = await response.json();
    if (Array.isArray(data.blockedSites)) {
      await chrome.storage.sync.set({ blockedSites: data.blockedSites });
    }
  } catch (error) {
    console.warn("FocusPulse blocklist fetch failed", error);
  }
}

async function pushBlocklistToBackend(blockedSites) {
  const settings = await getSettings();
  if (!settings.syncEnabled || !settings.apiBaseUrl || !settings.userId) {
    return;
  }

  try {
    await fetch(`${settings.apiBaseUrl}/api/blocklist`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: settings.userId,
        blockedSites
      })
    });
  } catch (error) {
    console.warn("FocusPulse blocklist push failed", error);
  }
}

async function openDashboard() {
  const { dashboardUrl } = await getSettings();
  await chrome.tabs.create({ url: dashboardUrl });
}

async function getPopupStats() {
  const { usageByDate } = await getUsageStore();
  const dateKey = getDateKey();
  const todayRecords = Object.values(usageByDate[dateKey] || {});
  const totalSeconds = todayRecords.reduce((sum, item) => sum + item.seconds, 0);

  const productiveSeconds = todayRecords
    .filter((item) => PRODUCTIVE_CATEGORIES.has(item.category))
    .reduce((sum, item) => sum + item.seconds, 0);

  const distractingSeconds = todayRecords
    .filter((item) => DISTRACTING_CATEGORIES.has(item.category))
    .reduce((sum, item) => sum + item.seconds, 0);

  const categoryTotals = todayRecords.reduce((accumulator, item) => {
    accumulator[item.category] = (accumulator[item.category] || 0) + item.seconds;
    return accumulator;
  }, {});

  const topSites = todayRecords.sort((first, second) => second.seconds - first.seconds).slice(0, 5);

  return {
    dateKey,
    totalSeconds,
    productiveSeconds,
    distractingSeconds,
    productivityScore: totalSeconds ? Math.round((productiveSeconds / totalSeconds) * 100) : 0,
    categoryTotals,
    topSites
  };
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureDefaults();
  chrome.alarms.create("sync-records", { periodInMinutes: FLUSH_INTERVAL_MINUTES });
  await syncBlocklistFromBackend();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureDefaults();
  chrome.alarms.create("sync-records", { periodInMinutes: FLUSH_INTERVAL_MINUTES });
  await syncBlocklistFromBackend();
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  await setActiveTab(tabId);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.url && /^https?:/.test(changeInfo.url)) {
    await redirectIfBlocked(tabId, changeInfo.url);
  }

  if (tab.active && changeInfo.status === "complete") {
    await setActiveTab(tabId);
  }
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    await flushActiveTab("blur");
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, windowId });
  if (tab) {
    await setActiveTab(tab.id);
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "sync-records") {
    await flushActiveTab("interval");
    await syncPendingRecords();
    await syncBlocklistFromBackend();

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      await setActiveTab(tab.id);
    }
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  void sender;

  (async () => {
    if (message.type === "GET_POPUP_STATS") {
      sendResponse(await getPopupStats());
      return;
    }

    if (message.type === "GET_SETTINGS") {
      sendResponse(await getSettings());
      return;
    }

    if (message.type === "SAVE_SETTINGS") {
      await chrome.storage.sync.set({
        apiBaseUrl: message.payload.apiBaseUrl,
        userId: message.payload.userId,
        blockedSites: message.payload.blockedSites,
        dashboardUrl: message.payload.dashboardUrl,
        syncEnabled: message.payload.syncEnabled
      });
      await pushBlocklistToBackend(message.payload.blockedSites);
      sendResponse({ success: true });
      return;
    }

    if (message.type === "OPEN_DASHBOARD") {
      await openDashboard();
      sendResponse({ success: true });
      return;
    }

    if (message.type === "SYNC_NOW") {
      await flushActiveTab("manual-sync");
      await syncPendingRecords();
      await syncBlocklistFromBackend();
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) {
        await setActiveTab(tab.id);
      }
      sendResponse({ success: true });
    }
  })();

  return true;
});
