const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const dotenv = require("dotenv");

dotenv.config();

const app = express();
const port = process.env.PORT || 5000;

app.use(cors({ origin: process.env.CORS_ORIGIN?.split(",") || true }));
app.use(express.json());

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

function categorizeHostname(hostname = "") {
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

function getProductivityType(category) {
  if (PRODUCTIVE_CATEGORIES.has(category)) {
    return "productive";
  }

  if (DISTRACTING_CATEGORIES.has(category)) {
    return "distracting";
  }

  return "neutral";
}

const trackingEventSchema = new mongoose.Schema(
  {
    userId: { type: String, index: true, required: true },
    hostname: { type: String, required: true },
    url: String,
    title: String,
    seconds: { type: Number, required: true },
    category: { type: String, required: true },
    productivityType: { type: String, required: true },
    startedAt: { type: Date, required: true },
    date: { type: String, required: true, index: true }
  },
  { timestamps: true }
);

const userPreferenceSchema = new mongoose.Schema(
  {
    userId: { type: String, unique: true, required: true },
    blockedSites: { type: [String], default: [] }
  },
  { timestamps: true }
);

const TrackingEvent = mongoose.model("TrackingEvent", trackingEventSchema);
const UserPreference = mongoose.model("UserPreference", userPreferenceSchema);

app.get("/api/health", (_request, response) => {
  response.json({ ok: true });
});

app.post("/api/tracking/sync", async (request, response) => {
  const { userId, records = [] } = request.body;

  if (!userId || !Array.isArray(records)) {
    return response.status(400).json({ message: "userId and records are required." });
  }

  const docs = records.map((record) => {
    const category = categorizeHostname(record.hostname);
    return {
      userId,
      hostname: record.hostname,
      url: record.url,
      title: record.title,
      seconds: record.seconds,
      category,
      productivityType: getProductivityType(category),
      startedAt: new Date(record.startedAt),
      date: record.date
    };
  });

  if (docs.length) {
    await TrackingEvent.insertMany(docs);
  }

  return response.json({ inserted: docs.length });
});

app.get("/api/reports/daily", async (request, response) => {
  const userId = request.query.userId;
  const date = request.query.date || new Date().toISOString().slice(0, 10);

  if (!userId) {
    return response.status(400).json({ message: "userId is required." });
  }

  const events = await TrackingEvent.find({ userId, date }).lean();
  const siteMap = new Map();

  for (const event of events) {
    const existing = siteMap.get(event.hostname) || {
      hostname: event.hostname,
      seconds: 0,
      category: event.category
    };
    existing.seconds += event.seconds;
    existing.category = event.category;
    siteMap.set(event.hostname, existing);
  }

  const topSites = [...siteMap.values()]
    .sort((first, second) => second.seconds - first.seconds)
    .slice(0, 10);

  const categoryMap = new Map();
  let totalSeconds = 0;
  let productiveSeconds = 0;
  let distractingSeconds = 0;

  for (const event of events) {
    totalSeconds += event.seconds;

    if (event.productivityType === "productive") {
      productiveSeconds += event.seconds;
    }

    if (event.productivityType === "distracting") {
      distractingSeconds += event.seconds;
    }

    categoryMap.set(event.category, (categoryMap.get(event.category) || 0) + event.seconds);
  }

  response.json({
    userId,
    date,
    summary: {
      totalSeconds,
      productiveSeconds,
      distractingSeconds,
      productivityScore: totalSeconds ? Math.round((productiveSeconds / totalSeconds) * 100) : 0
    },
    categoryBreakdown: [...categoryMap.entries()].map(([category, seconds]) => ({
      category,
      seconds
    })),
    topSites
  });
});

app.get("/api/blocklist", async (request, response) => {
  const userId = request.query.userId;
  if (!userId) {
    return response.status(400).json({ message: "userId is required." });
  }

  const preferences = await UserPreference.findOne({ userId }).lean();
  response.json({
    userId,
    blockedSites: preferences?.blockedSites || []
  });
});

app.put("/api/blocklist", async (request, response) => {
  const { userId, blockedSites = [] } = request.body;
  if (!userId) {
    return response.status(400).json({ message: "userId is required." });
  }

  const preferences = await UserPreference.findOneAndUpdate(
    { userId },
    { blockedSites },
    { upsert: true, new: true }
  ).lean();

  response.json(preferences);
});

async function start() {
  await mongoose.connect(process.env.MONGODB_URI);
  app.listen(port, () => {
    console.log(`FocusPulse API listening on http://localhost:${port}`);
  });
}

start().catch((error) => {
  console.error("Failed to start FocusPulse API", error);
  process.exit(1);
});
