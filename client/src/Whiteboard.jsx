import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

// Prefer env, fallback to localhost server
const SOCKET_SERVER_URL =
  process.env.REACT_APP_SOCKET_SERVER_URL || 'http://localhost:4000';

export default function Whiteboard() {
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);
  const socketRef = useRef(null);

  // Drawing state
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef({ x: 0, y: 0 });

  // UI state
  const [strokeColor, setStrokeColor] = useState('#00e1ff');
  const [lineWidth, setLineWidth] = useState(3);
  const [textInput, setTextInput] = useState('');
  const [isAddingText, setIsAddingText] = useState(false);
  const [tool, setTool] = useState('pen'); // 'pen' | 'eraser'
  const [remoteCursors, setRemoteCursors] = useState({}); // socketId -> { x, y, color, tool }

  // Setup Socket.IO connection
  useEffect(() => {
    const socket = io(SOCKET_SERVER_URL, {
      transports: ['websocket'], // reduce handshake overhead
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      // Connected to server
    });

    // Remote drawing segments
    socket.on('drawing', (payload) => {
      const ctx = ctxRef.current;
      const canvas = canvasRef.current;
      if (!ctx || !canvas) return;

      const start = denormalizePoint(payload.start, canvas);
      const end = denormalizePoint(payload.end, canvas);
      drawSegment(ctx, start, end, payload.color, payload.lineWidth);
    });

    // Remote text
    socket.on('addText', (payload) => {
      const ctx = ctxRef.current;
      const canvas = canvasRef.current;
      if (!ctx || !canvas) return;

      const pos = denormalizePoint(payload.position, canvas);
      drawText(ctx, payload.text, pos, payload.color, payload.font);
    });

    // Remote live cursors
    socket.on('cursor', ({ socketId, position, color, tool: remoteTool }) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const pos = denormalizePoint(position, canvas);
      setRemoteCursors((prev) => ({
        ...prev,
        [socketId]: { x: pos.x, y: pos.y, color, tool: remoteTool },
      }));
    });

    // Clear board
    socket.on('clearBoard', () => {
      const canvas = canvasRef.current;
      const ctx = ctxRef.current;
      if (!canvas || !ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    });

    // Remove remote cursor on disconnect
    socket.on('userDisconnected', ({ socketId }) => {
      setRemoteCursors((prev) => {
        const copy = { ...prev };
        delete copy[socketId];
        return copy;
      });
    });

    return () => {
      socket.off('drawing');
      socket.off('addText');
      socket.off('cursor');
      socket.off('clearBoard');
      socket.off('userDisconnected');
      socket.disconnect();
    };
  }, []);

  // Initialize canvas and handle resize with DPR awareness
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    ctxRef.current = ctx;

    function resizeCanvasToContainer() {
      const parent = canvas.parentElement;
      const rect = parent.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;

      // Set internal pixel size accounting for DPR
      canvas.width = Math.max(1, Math.floor(rect.width * ratio));
      canvas.height = Math.max(1, Math.floor(rect.height * ratio));

      // Set CSS size to container
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;

      // Reset transform then scale so that 1 unit in canvas equals 1 CSS pixel
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(ratio, ratio);

      // Default canvas styles
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
    }

    resizeCanvasToContainer();
    window.addEventListener('resize', resizeCanvasToContainer);

    return () => {
      window.removeEventListener('resize', resizeCanvasToContainer);
    };
  }, []);

  // Local draw helpers
  function drawSegment(ctx, start, end, color, width, mode = 'pen') {
    if (mode === 'eraser') {
      // Eraser uses destination-out to punch transparent holes
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = (width || lineWidth) * 1.5; // Slightly thicker eraser
    } else {
      ctx.strokeStyle = color || strokeColor;
      ctx.lineWidth = width || lineWidth;
    }
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    if (mode === 'eraser') ctx.restore();
  }

  function drawText(ctx, text, pos, color, font) {
    ctx.fillStyle = color || strokeColor;
    ctx.font = font || '16px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial';
    ctx.textBaseline = 'top';
    ctx.fillText(text, pos.x, pos.y);
  }

  // Convert between absolute canvas coords and normalized 0..1 coords
  function normalizePoint(point, canvas) {
    // Use CSS pixel size from computed style
    const cssWidth = parseFloat(getComputedStyle(canvas).width);
    const cssHeight = parseFloat(getComputedStyle(canvas).height);
    return {
      x: cssWidth ? point.x / cssWidth : 0,
      y: cssHeight ? point.y / cssHeight : 0
    };
  }

  function denormalizePoint(point, canvas) {
    const cssWidth = parseFloat(getComputedStyle(canvas).width);
    const cssHeight = parseFloat(getComputedStyle(canvas).height);
    return {
      x: point.x * cssWidth,
      y: point.y * cssHeight
    };
  }

  // Mouse helpers
  function getCanvasPosFromEvent(e, canvas) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  // Mouse events for freehand drawing
  function handleMouseDown(e) {
    if (isAddingText) {
      // Add text at click position
      const canvas = canvasRef.current;
      const ctx = ctxRef.current;
      const socket = socketRef.current;
      if (!canvas || !ctx || !socket) return;

      const pos = getCanvasPosFromEvent(e, canvas);
      if (!textInput.trim()) {
        // No text, ignore
        setIsAddingText(false);
        return;
      }

      drawText(ctx, textInput, pos, strokeColor, '16px ui-sans-serif, system-ui');
      const normalized = normalizePoint(pos, canvas);

      socket.emit('addText', {
        text: textInput,
        position: normalized,
        color: strokeColor,
        font: '16px ui-sans-serif, system-ui'
      });

      setIsAddingText(false);
      return;
    }

    // Begin freehand drawing
    isDrawingRef.current = true;
    const canvas = canvasRef.current;
    const pos = getCanvasPosFromEvent(e, canvas);
    lastPointRef.current = pos;
  }

  function handleMouseMove(e) {
    if (!isDrawingRef.current) return;

    const canvas = canvasRef.current;
    const ctx = ctxRef.current;
    const socket = socketRef.current;
    if (!canvas || !ctx || !socket) return;

    const current = getCanvasPosFromEvent(e, canvas);
    const last = lastPointRef.current;

    // Draw locally
    drawSegment(ctx, last, current, strokeColor, lineWidth, tool);

    // Emit normalized segment to others
    socket.emit('drawing', {
      start: normalizePoint(last, canvas),
      end: normalizePoint(current, canvas),
      color: strokeColor,
      lineWidth,
      mode: tool
    });

    lastPointRef.current = current;
  }

  // Emit live cursor positions periodically
  useEffect(() => {
    const socket = socketRef.current;
    const canvas = canvasRef.current;
    if (!socket || !canvas) return;

    let raf = 0;
    const handler = (e) => {
      const pos = getCanvasPosFromEvent(e, canvas);
      socket.emit('cursor', {
        position: normalizePoint(pos, canvas),
        color: strokeColor,
        tool,
      });
    };
    const throttled = (e) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        handler(e);
      });
    };

    canvas.addEventListener('mousemove', throttled);
    return () => {
      canvas.removeEventListener('mousemove', throttled);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [strokeColor, tool]);

  function handleMouseUp() {
    isDrawingRef.current = false;
  }

  function handleMouseLeave() {
    isDrawingRef.current = false;
  }

  return (
    <>
      <div className="sidebar">
        <h1>Realtime Whiteboard</h1>

        <div className="row">
          <label>Color</label>
          <input
            type="color"
            value={strokeColor}
            onChange={(e) => setStrokeColor(e.target.value)}
            aria-label="Stroke color"
          />
        </div>

        <div className="row">
          <label>Tool</label>
          <button onClick={() => setTool('pen')} disabled={tool === 'pen'}>
            ✏️ Pen
          </button>
          <button onClick={() => setTool('eraser')} disabled={tool === 'eraser'}>
            🩹 Eraser
          </button>
        </div>

        <div className="row">
          <label>Thickness</label>
          <input
            type="range"
            min="1"
            max="24"
            value={lineWidth}
            onChange={(e) => setLineWidth(Number(e.target.value))}
            aria-label="Line thickness"
          />
          <span>{lineWidth}px</span>
        </div>

        <div className="row" style={{ alignItems: 'stretch' }}>
          <input
            type="text"
            placeholder="Enter text…"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
          />
        </div>

        <div className="row">
          <button
            onClick={() => setIsAddingText(true)}
            disabled={!textInput.trim()}
            title="Click, then click on the canvas to place text"
          >
            ➕ Add Text
          </button>
          {isAddingText ? <span>Click on canvas…</span> : null}
        </div>

        <div className="row">
          <button
            onClick={() => socketRef.current?.emit('clearBoard')}
            title="Clear the board for everyone"
          >
            🗑️ Clear Board
          </button>
        </div>
      </div>

      <div className="canvas-wrap">
        <canvas
          ref={canvasRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseLeave}
        />
        <div className="cursor-layer">
          {Object.entries(remoteCursors).map(([id, c]) => (
            <div
              key={id}
              className="remote-cursor"
              style={{ left: `${c.x}px`, top: `${c.y}px` }}
            >
              <div className="dot" style={{ background: c.color || '#fff' }} />
              <div className="label">{c.tool === 'eraser' ? 'Eraser' : 'Pen'}</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}


