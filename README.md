# PEX Frontend — Personal Exchange

Single-page React application for the PEX real-time trading platform. Connects to the backend via REST API and native WebSockets.

## Tech Stack

- **React 18** — UI library
- **Vite** — build tool and dev server
- **Axios** — HTTP client
- **Native WebSocket API** — real-time price updates (no Socket.io, no polling)

## Project Structure

```
├── index.html             # HTML entry point
├── vite.config.js         # Vite configuration
├── vercel.json            # Vercel SPA routing config
├── package.json
├── .env                   # Environment variables (not committed)
└── src/
    ├── main.jsx           # React entry point, imports App and global CSS
    ├── App.jsx            # Entire application: Auth + Dashboard in one file
    └── index.css          # All styles (light theme)
```

## Features

The app has two screens — Auth and Dashboard. Everything is on a single page with no client-side routing.

### Auth Screen
- Toggle between Login and Register
- Register creates account with $10,000 starting balance
- JWT token stored in `localStorage` for session persistence

### Dashboard (single page, no navigation)
- **Header** — logo, WebSocket status indicator (Live/Offline), wallet balance, invested amount, net worth, username, logout
- **Your Stock** — create a new stock (ticker + price + description) or update price of existing one
- **Trade** — dropdown to select any stock, input quantity, Buy/Sell buttons
- **Holdings** — list of owned shares with live prices and values
- **All Stocks** — table of all listed stocks with ticker, owner, live price, description

## How It Works

### Authentication
1. User submits login/register form
2. Backend returns `{ token, user }`
3. Token is saved to `localStorage` and set as `Authorization: Bearer <token>` header for all future requests
4. On page reload, `App` checks if token exists and validates it via `GET /api/auth/me`

### Real-Time Prices (WebSocket)
1. On login, the app opens a WebSocket connection: `new WebSocket(WS_URL, [token])`
2. JWT is passed through the `Sec-WebSocket-Protocol` header (second argument) — this is required because browsers don't support custom headers for WebSocket connections
3. The client listens for messages. When someone updates a stock price, the server broadcasts:
   ```json
   { "type": "TICKER_UPDATE", "payload": { "ticker": "DEV", "price": 42.50 } }
   ```
4. `onmessage` handler updates the `prices` state → React re-renders → UI shows new price instantly
5. **No polling** — there is no `setInterval` or periodic HTTP requests. Prices update only when the server pushes a WebSocket message
6. If connection drops, auto-reconnect after 3 seconds

### Net Worth Calculation
```
Net Worth = Wallet Balance + Σ(Shares Held × Current Live Price)
```
- Calculated entirely on the frontend using React state
- **Never stored in the database** — this is a strict requirement
- Updates automatically when WebSocket delivers a new price

### Trading
- `POST /api/trades/buy` — sends `{ ticker, shares }`, backend verifies sufficient wallet balance
- `POST /api/trades/sell` — sends `{ ticker, shares }`, backend verifies sufficient share count
- Both operations are atomic on the backend
- Response includes updated `walletBalance` and `portfolio`, which are applied to local state immediately

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Create `.env` file

```env
VITE_API_URL=http://localhost:5000
VITE_WS_URL=ws://localhost:5000
```

### 3. Run

```bash
npm run dev
```

Opens at `http://localhost:3000`

### 4. Build for production

```bash
npm run build
```

Output goes to `dist/` folder.

## Deployment (Vercel)

1. Push code to GitHub
2. Go to [vercel.com](https://vercel.com) → New Project → import your repo
3. Vercel auto-detects Vite. Settings:
   - Framework Preset: Vite
   - Build Command: `npm run build`
   - Output Directory: `dist`
4. Add environment variables:
   - `VITE_API_URL` = `https://your-backend.up.railway.app`
   - `VITE_WS_URL` = `wss://your-backend.up.railway.app` (note: `wss://` not `ws://`)
5. Deploy

`vercel.json` handles SPA routing — all paths serve `index.html`.

## Architectural Constraints (from assignment)

| Constraint | Implementation |
|---|---|
| Native WebSockets only (no Socket.io) | `new WebSocket(url, [token])` — browser's built-in API |
| JWT via Sec-WebSocket-Protocol | Token passed as second argument to WebSocket constructor |
| Net Worth not stored in DB | Calculated as `wallet + Σ(shares × price)` in React state |
| No polling (no setInterval) | Only `ws.onmessage` updates prices |
| TICKER_UPDATE format | Parsed in onmessage: `{ type, payload: { ticker, price } }` |
| Owner-only price changes | PATCH request to backend, which returns 403 for non-owners |
| Atomic transactions | Backend handles buy/sell atomically; frontend updates state from response |
