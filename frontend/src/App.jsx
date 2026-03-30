import { useEffect, useState } from "react";
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip
} from "chart.js";
import { Bar, Doughnut } from "react-chartjs-2";

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);

const DEFAULT_API_BASE_URL = "http://localhost:5000";
const DEFAULT_USER_ID = "demo-user";

function formatDuration(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.round((totalSeconds % 3600) / 60);
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

export default function App() {
  const [apiBaseUrl, setApiBaseUrl] = useState(DEFAULT_API_BASE_URL);
  const [userId, setUserId] = useState(DEFAULT_USER_ID);
  const [report, setReport] = useState(null);
  const [blocklist, setBlocklist] = useState([]);
  const [blockInput, setBlockInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function fetchReport(activeUserId = userId, activeBaseUrl = apiBaseUrl) {
    setLoading(true);
    setError("");

    try {
      const [reportResponse, blocklistResponse] = await Promise.all([
        fetch(`${activeBaseUrl}/api/reports/daily?userId=${encodeURIComponent(activeUserId)}`),
        fetch(`${activeBaseUrl}/api/blocklist?userId=${encodeURIComponent(activeUserId)}`)
      ]);

      if (!reportResponse.ok || !blocklistResponse.ok) {
        throw new Error("Unable to load dashboard data.");
      }

      const reportJson = await reportResponse.json();
      const blocklistJson = await blocklistResponse.json();
      setReport(reportJson);
      setBlocklist(blocklistJson.blockedSites || []);
      setBlockInput((blocklistJson.blockedSites || []).join(", "));
    } catch (fetchError) {
      setError(fetchError.message);
    } finally {
      setLoading(false);
    }
  }

  async function saveBlocklist() {
    const blockedSites = blockInput
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    const response = await fetch(`${apiBaseUrl}/api/blocklist`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ userId, blockedSites })
    });

    if (response.ok) {
      setBlocklist(blockedSites);
    }
  }

  useEffect(() => {
    fetchReport();
  }, []);

  const categoryChartData = report
    ? {
        labels: report.categoryBreakdown.map((item) => item.category),
        datasets: [
          {
            label: "Minutes",
            data: report.categoryBreakdown.map((item) => Math.round(item.seconds / 60)),
            backgroundColor: ["#0f766e", "#f59e0b", "#2563eb", "#ef4444", "#8b5cf6", "#14b8a6"]
          }
        ]
      }
    : null;

  const topSitesChartData = report
    ? {
        labels: report.topSites.map((item) => item.hostname),
        datasets: [
          {
            label: "Minutes spent",
            data: report.topSites.map((item) => Math.round(item.seconds / 60)),
            backgroundColor: "#115e59",
            borderRadius: 10
          }
        ]
      }
    : null;

  return (
    <div className="page-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">Productivity dashboard</p>
          <h1>Track study, code, sport, entertainment, and more in one place.</h1>
          <p className="hero-copy">
            FocusPulse turns browser activity into a categorized daily report with synced data from your extension.
          </p>
        </div>

        <div className="hero-panel">
          <label>
            User ID
            <input value={userId} onChange={(event) => setUserId(event.target.value)} />
          </label>
          <label>
            API base URL
            <input value={apiBaseUrl} onChange={(event) => setApiBaseUrl(event.target.value)} />
          </label>
          <button onClick={() => fetchReport(userId, apiBaseUrl)}>Refresh report</button>
        </div>
      </header>

      {loading && <section className="panel">Loading dashboard...</section>}
      {error && <section className="panel error">{error}</section>}

      {report && !loading && (
        <>
          <section className="stats-grid">
            <article className="panel stat">
              <span>Total tracked</span>
              <strong>{formatDuration(report.summary.totalSeconds)}</strong>
            </article>
            <article className="panel stat">
              <span>Productive time</span>
              <strong>{formatDuration(report.summary.productiveSeconds)}</strong>
            </article>
            <article className="panel stat">
              <span>Distracting time</span>
              <strong>{formatDuration(report.summary.distractingSeconds)}</strong>
            </article>
            <article className="panel stat accent">
              <span>Productivity score</span>
              <strong>{report.summary.productivityScore}%</strong>
            </article>
          </section>

          <section className="charts-grid">
            <article className="panel">
              <div className="section-head">
                <h2>Category breakdown</h2>
                <p>Study, code, sport, entertainment, social, shopping, news, and other.</p>
              </div>
              {categoryChartData && <Doughnut data={categoryChartData} />}
            </article>

            <article className="panel">
              <div className="section-head">
                <h2>Top websites today</h2>
                <p>Highest tracked sites for the selected user.</p>
              </div>
              {topSitesChartData && (
                <Bar
                  data={topSitesChartData}
                  options={{
                    plugins: { legend: { display: false } },
                    scales: { y: { beginAtZero: true } }
                  }}
                />
              )}
            </article>
          </section>

          <section className="detail-grid">
            <article className="panel">
              <div className="section-head">
                <h2>Website details</h2>
                <p>Each entry is categorized automatically from the hostname.</p>
              </div>
              <div className="table-like">
                {report.topSites.map((site) => (
                  <div key={site.hostname} className="table-row">
                    <span>{site.hostname}</span>
                    <span>{site.category}</span>
                    <strong>{formatDuration(site.seconds)}</strong>
                  </div>
                ))}
              </div>
            </article>

            <article className="panel">
              <div className="section-head">
                <h2>Blocklist sync</h2>
                <p>These domains are used by the extension to redirect distracting tabs.</p>
              </div>
              <textarea
                rows="6"
                value={blockInput}
                onChange={(event) => setBlockInput(event.target.value)}
              />
              <button onClick={saveBlocklist}>Save blocklist</button>
              <p className="helper-text">Current list: {blocklist.join(", ") || "None"}</p>
            </article>
          </section>
        </>
      )}
    </div>
  );
}
