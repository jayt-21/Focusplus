function formatDuration(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.round((totalSeconds % 3600) / 60);

  if (hours) {
    return `${hours}h ${minutes}m`;
  }

  return `${minutes}m`;
}

function renderTopSites(topSites) {
  const container = document.getElementById("topSites");
  container.innerHTML = "";

  if (!topSites.length) {
    container.innerHTML = '<p class="empty-state">No tracked activity yet today.</p>';
    return;
  }

  topSites.forEach((site) => {
    const row = document.createElement("div");
    row.className = "site-row";
    row.innerHTML = `
      <div>
        <strong>${site.hostname}</strong>
        <span>${site.category}</span>
      </div>
      <strong>${formatDuration(site.seconds)}</strong>
    `;
    container.appendChild(row);
  });
}

async function sendMessage(type, payload) {
  return chrome.runtime.sendMessage({ type, payload });
}

async function loadPopupStats() {
  const stats = await sendMessage("GET_POPUP_STATS");
  document.getElementById("totalTime").textContent = formatDuration(stats.totalSeconds);
  document.getElementById("productiveTime").textContent = formatDuration(stats.productiveSeconds);
  document.getElementById("productivityScore").textContent = `${stats.productivityScore}%`;
  renderTopSites(stats.topSites || []);
}

async function loadSettings() {
  const settings = await sendMessage("GET_SETTINGS");
  document.getElementById("userId").value = settings.userId || "";
  document.getElementById("apiBaseUrl").value = settings.apiBaseUrl || "";
  document.getElementById("dashboardUrl").value = settings.dashboardUrl || "";
  document.getElementById("blockedSites").value = (settings.blockedSites || []).join(", ");
  document.getElementById("syncEnabled").checked = Boolean(settings.syncEnabled);
}

async function saveSettings() {
  const blockedSites = document
    .getElementById("blockedSites")
    .value
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  await sendMessage("SAVE_SETTINGS", {
    userId: document.getElementById("userId").value.trim(),
    apiBaseUrl: document.getElementById("apiBaseUrl").value.trim(),
    dashboardUrl: document.getElementById("dashboardUrl").value.trim(),
    blockedSites,
    syncEnabled: document.getElementById("syncEnabled").checked
  });

  document.getElementById("statusMessage").textContent = "Settings saved.";
}

document.getElementById("saveSettingsBtn").addEventListener("click", saveSettings);
document.getElementById("openDashboardBtn").addEventListener("click", async () => {
  await sendMessage("OPEN_DASHBOARD");
});
document.getElementById("syncNowBtn").addEventListener("click", async () => {
  await sendMessage("SYNC_NOW");
  await loadPopupStats();
  document.getElementById("statusMessage").textContent = "Sync completed.";
});

loadPopupStats();
loadSettings();
