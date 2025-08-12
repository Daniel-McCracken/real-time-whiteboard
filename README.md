# Realtime Collaborative Whiteboard (MERN + Socket.IO)

A realtime collaborative whiteboard built with React (Canvas API) and a Node.js/Express backend using Socket.IO. Users can draw, erase, add text, see live cursors, and clear the board in sync across all connected clients.

## Features
- Pen and eraser tools with adjustable thickness and color
- Add text anywhere on the board
- Live cursors so you can see where others are working
- Clear board for everyone
- Normalized coordinates for consistent rendering across different screen sizes

## Tech Stack
- Client: React 18 (Create React App), Canvas API, `socket.io-client`
- Server: Node.js, Express, Socket.IO

## Project Structure
```
whiteboard/
  server/
    server.js
    package.json
    .env.example
  client/
    public/
      index.html
    src/
      App.jsx
      Whiteboard.jsx
      index.css
      index.js
    package.json
    .env.example
  README.md
```

## Prerequisites
- Node.js 18+ and npm
- For Windows PowerShell, prefer `npm.cmd` in commands if you encounter execution policy issues

## Local Development
1. Copy env files:
   - Server: copy `server/.env.example` to `server/.env`
     - `PORT=4000`
     - `CLIENT_ORIGIN=http://localhost:3000`
   - Client: copy `client/.env.example` to `client/.env`
     - `REACT_APP_SOCKET_SERVER_URL=http://localhost:4000`

2. Install dependencies:
```bash
# from project root
cd server && npm install
cd ../client && npm install
```

3. Run dev servers (in two terminals):
```bash
# Terminal A
cd server
npm run dev

# Terminal B
cd client
npm start
```

4. Open two browser windows at `http://localhost:3000`, draw/add text in one, watch it sync in the other.

---

## Production Build
- Build the client:
```bash
cd client
npm run build
```
This produces a `client/build/` directory with static assets.

- The server runs on the port set in `PORT` (defaults to `4000`). It requires proper CORS settings via `CLIENT_ORIGIN` (the public URL of your deployed client).

> Note: This repo deploys client and server separately by default. If you want the server to also serve the static React build, see the “Single-Host (serve client from server)” section below.

---

## Deployment Options

### Option A: Server on Render (or Railway/Fly.io) + Client on Netlify (or Vercel)
This is the simplest and most common separation.

#### 1) Deploy the Server (Render example)
- Create a new Web Service on Render
- Repo path: the `server/` folder
- Build command: `npm install`
- Start command: `node server.js`
- Environment Variables:
  - `PORT`: `4000` (Render sets `PORT` automatically; Socket.IO will bind to it)
  - `CLIENT_ORIGIN`: your client URL (e.g., `https://your-whiteboard.netlify.app`)
- Health check path (optional): `/`

> Railway/Fly.io setup is similar: set environment variables and start the Node service.

#### 2) Deploy the Client
- Netlify
  - Build command: `npm run build`
  - Publish directory: `client/build`
  - Base directory: `client`
  - Environment Variables:
    - `REACT_APP_SOCKET_SERVER_URL`: your deployed server URL (e.g., `https://your-whiteboard.onrender.com`)
- Vercel
  - Framework preset: Create React App
  - Build command: `npm run build`
  - Output directory: `client/build`
  - Root directory: `client`
  - Environment Variables:
    - `REACT_APP_SOCKET_SERVER_URL`: your deployed server URL

> After both are deployed, open the client URL and ensure it can connect to the server over WebSocket.

### Option B: Single-Host (serve client from server)
If you prefer one deployment target, you can serve the built React app from Express.

1) Build the client
```bash
cd client
npm run build
cd ..
```

2) Copy the build to the server’s public folder (or point Express to it)
- Create `server/public/` and copy `client/build/*` into it, or reference the build output directly
- Update `server/server.js` to serve static files and a catch-all route:

```js
// Add near the top
const path = require('path');

// After app initialization
app.use(express.static(path.join(__dirname, 'public'))); // or path to client/build

// Fallback to index.html for SPA routes
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
```

3) Environment variables
- `CLIENT_ORIGIN` should be the same origin (e.g., `https://yourdomain.com`)
- `REACT_APP_SOCKET_SERVER_URL` should match your server origin (same domain)

4) Deploy the server (now also serving the client) to your platform of choice (Render/Railway/Fly.io/VM).

### Option C: Docker (server and static client)
A minimal approach is to containerize the server and serve the static client via Nginx or the same server.

- Server `Dockerfile` example (in `server/`):
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
ENV PORT=4000
EXPOSE 4000
CMD ["node", "server.js"]
```

- Client static hosting: Use Netlify/Vercel/S3+CloudFront, or build a small Nginx container with `client/build`.

---

## Environment Variables
- Server
  - `PORT`: Port for Express/Socket.IO (hosting platform may set this)
  - `CLIENT_ORIGIN`: Exact origin of your client, e.g., `https://yourclient.com`
- Client
  - `REACT_APP_SOCKET_SERVER_URL`: Full URL to the Socket.IO server, e.g., `https://yourserver.com`

> In production, these must be set correctly on both sides, otherwise you’ll see CORS or connection errors.

---

## Socket Events
- `drawing`: `{ start, end, color, lineWidth, mode?: 'pen'|'eraser' }`
- `addText`: `{ text, position, color, font }`
- `cursor`: `{ position, color, tool }` (server broadcasts back `{ socketId, ... }`)
- `clearBoard`: empty payload; clears canvas for everyone
- `userDisconnected`: `{ socketId }` for removing remote cursors

All positions are normalized (0..1) on the sender and de-normalized on the receiver, so drawings remain resolution-independent.

---

## Troubleshooting
- WebSocket connection fails
  - Ensure `CLIENT_ORIGIN` on the server matches your client’s deployed URL
  - Ensure `REACT_APP_SOCKET_SERVER_URL` on the client matches your server’s deployed URL (https)
  - Some hosts require explicit WebSocket enablement (check Render/Railway settings)
- CORS errors
  - Verify the exact scheme+host+port in `CLIENT_ORIGIN`
- Blank page after deploy
  - Make sure your client’s build directory is correct and published

---

## License
MIT
