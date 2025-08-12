// server/server.js
// Express + Socket.IO backend for realtime collaborative whiteboard

require('dotenv').config();

const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 4000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:3000';

const app = express();

// CORS for HTTP routes (not strictly necessary for Socket.IO)
app.use(cors({ origin: CLIENT_ORIGIN }));

// Basic health route
app.get('/', (_req, res) => {
  res.json({ status: 'ok', message: 'Whiteboard server is running' });
});

// Create HTTP server and attach Socket.IO with CORS
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: CLIENT_ORIGIN,
    methods: ['GET', 'POST']
  }
});

io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id}`);

  // When a client is drawing, broadcast to all other clients
  // Expecting payload shape: { start: {x, y}, end: {x, y}, color, lineWidth }
  // Coordinates should be normalized (0..1) for cross-device consistency.
  socket.on('drawing', (payload) => {
    // Broadcast to all except the sender
    // payload may include optional fields: { mode: 'pen' | 'eraser' }
    socket.broadcast.emit('drawing', payload);
  });

  // When a client adds text, broadcast to all other clients
  // Expecting payload shape: { text, position: {x, y}, color, font }
  // Coordinates should be normalized (0..1).
  socket.on('addText', (payload) => {
    socket.broadcast.emit('addText', payload);
  });

  // Live cursors: broadcast the position to everyone else, tagging the sender id
  // Expecting payload shape: { position: {x, y}, color, tool }
  socket.on('cursor', (payload) => {
    socket.broadcast.emit('cursor', {
      socketId: socket.id,
      ...payload,
    });
  });

  // Clear board for all clients
  socket.on('clearBoard', () => {
    // Notify everyone including the sender for consistency
    io.emit('clearBoard');
  });

  socket.on('disconnect', (reason) => {
    console.log(`Client disconnected: ${socket.id} (${reason})`);
    // Let others remove the cursor indicator
    io.emit('userDisconnected', { socketId: socket.id });
  });
});

httpServer.listen(PORT, () => {
  console.log(`Whiteboard server listening on http://localhost:${PORT}`);
  console.log(`Allowing CORS for: ${CLIENT_ORIGIN}`);
});


