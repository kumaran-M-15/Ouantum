const express = require('express');
const path = require('path');

const app = express();

// Middleware
app.use(express.json());

// Serve frontend files from the project root
// (index.html, app.js, kalman.js, styles.css all live here — no /public folder)
app.use(express.static(__dirname));

// Example API route
app.get('/api/health', (req, res) => {
  res.json({ status: 'Backend running OK' });
});

// Explicit fallback to index.html for the root route
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));

/*
 * Not using MongoDB/Mongoose right now — this app is fully client-side
 * (Three.js + Chart.js + kalman.js all run in the browser, no DB reads/writes
 * exist in app.js yet). If/when you add persistence (Phase 2 of the roadmap:
 * saving zone state/history server-side instead of in browser memory),
 * re-add mongoose + a real MONGO_URI in a .env file and reconnect here.
 */