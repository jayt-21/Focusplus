# FocusPulse Productivity Tracker

FocusPulse is a Chrome extension plus MERN-style dashboard stack for tracking website time, blocking distracting sites, syncing activity to MongoDB, and showing categorized daily reports with Chart.js.

## Features

- Track time spent on websites in a background service worker
- Block user-defined distracting sites
- Show daily productivity reports with charts
- Popup UI for quick stats and settings
- Store synced browsing data in MongoDB
- Categorize websites into `study`, `code`, `sport`, `entertainment`, `social`, `shopping`, `news`, and `other`

## Project structure

```text
yt speed booster/
├── manifest.json
├── background.js
├── popup.html
├── popup.js
├── blocked.html
├── styles/popup.css
├── frontend/
└── backend/
```

## Website categorization

The tracker groups domains automatically:

- `study`: Coursera, Udemy, Khan Academy, Wikipedia, learning/docs sites
- `code`: GitHub, Stack Overflow, MDN, GitLab, dev/code sites
- `sport`: ESPN, Cricbuzz, NBA, FIFA
- `entertainment`: YouTube, Netflix, Prime Video, Spotify, Twitch
- `social`: Facebook, Instagram, X, Reddit, LinkedIn, Discord
- `shopping`: Amazon, Flipkart, eBay, Walmart
- `news`: BBC, CNN, NDTV, The Hindu
- `other`: unmatched sites

Productivity score is calculated mainly from `study` and `code` time.

## Backend setup

1. Go to the backend folder:

```bash
cd backend
```

2. Install dependencies:

```bash
npm install
```

3. Create `.env` from the example:

```bash
cp .env.example .env
```

4. Start MongoDB locally or use MongoDB Atlas.

5. Run the API:

```bash
npm run dev
```

The backend runs at `http://localhost:5000`.

## Frontend setup

1. Go to the frontend folder:

```bash
cd frontend
```

2. Install dependencies:

```bash
npm install
```

3. Start the React dashboard:

```bash
npm run dev
```

The dashboard runs at `http://localhost:5173`.

## Step-by-step Chrome extension setup

1. Open Chrome and visit `chrome://extensions/`
2. Enable `Developer mode`
3. Click `Load unpacked`
4. Select the project folder: `d:\web dev\yt speed booster`
5. Open the extension popup
6. Set:
   - `User ID` like `demo-user`
   - `API base URL` as `http://localhost:5000`
   - `Dashboard URL` as `http://localhost:5173`
   - `Blocked websites` as comma-separated domains
7. Click `Save settings`

## How syncing works across sessions

1. The extension tracks time in `chrome.storage.local`
2. The background worker batches pending records
3. Every minute, the worker sends them to `POST /api/tracking/sync`
4. The backend stores them in MongoDB by `userId`
5. The React dashboard reads the same user data and shows synced charts

Use the same `User ID` on multiple browser sessions to share synced data.

## Chart.js report

The React dashboard includes:

- a doughnut chart for category breakdown
- a bar chart for top websites
- daily stat cards for total, productive, distracting, and score

## API endpoints

- `POST /api/tracking/sync`
- `GET /api/reports/daily?userId=demo-user`
- `GET /api/blocklist?userId=demo-user`
- `PUT /api/blocklist`

## Notes

- The extension UI is ready to load unpacked immediately.
- The React dashboard and backend require `npm install` before running.
- This replaces the old video-speed-controller scaffold that was previously in the repo.
