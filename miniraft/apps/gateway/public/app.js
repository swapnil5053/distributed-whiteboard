
    // ─── Canvas Setup ─────────────────────────────────────────────────────────
    const gridCanvas = document.getElementById('grid-canvas');
    const drawCanvas = document.getElementById('draw-canvas');
    const wrapper    = document.getElementById('canvas-wrapper');
    const cursor     = document.getElementById('cursor-preview');
    const gctx = gridCanvas.getContext('2d');
    const ctx  = drawCanvas.getContext('2d');

    function resize() {
      const w = wrapper.clientWidth, h = wrapper.clientHeight;
      [gridCanvas, drawCanvas].forEach(c => { c.width = w; c.height = h; });
      drawGrid();
      if (savedImageData) ctx.putImageData(savedImageData, 0, 0);
    }

    let savedImageData = null;

    function drawGrid() {
      gctx.clearRect(0, 0, gridCanvas.width, gridCanvas.height);
      gctx.strokeStyle = '#7070ff';
      gctx.lineWidth = 0.5;
      const step = 40;
      // Vertical
      for (let x = 0.5; x < gridCanvas.width; x += step) {
        gctx.beginPath(); gctx.moveTo(x, 0); gctx.lineTo(x, gridCanvas.height); gctx.stroke();
      }
      // Horizontal
      for (let y = 0.5; y < gridCanvas.height; y += step) {
        gctx.beginPath(); gctx.moveTo(0, y); gctx.lineTo(gridCanvas.width, y); gctx.stroke();
      }
      // Dot intersections
      gctx.fillStyle = '#9090ff';
      for (let x = 0; x < gridCanvas.width; x += step) {
        for (let y = 0; y < gridCanvas.height; y += step) {
          gctx.beginPath(); gctx.arc(x, y, 1, 0, Math.PI * 2); gctx.fill();
        }
      }
    }

    window.addEventListener('resize', () => {
      savedImageData = ctx.getImageData(0, 0, drawCanvas.width, drawCanvas.height);
      resize();
    });
    resize();

    // ─── State ────────────────────────────────────────────────────────────────
    let drawing      = false;
    let currentColor = '#e8e8f8';
    let currentSize  = 3;
    let currentPath  = [];
    let strokeCount  = 0;
    let drawMode     = 'draw'; // 'draw' | 'erase'

    // ─── Mode ─────────────────────────────────────────────────────────────────
    function setMode(mode) {
      drawMode = mode;
      document.getElementById('mode-draw').classList.toggle('active', mode === 'draw');
      document.getElementById('mode-erase').classList.toggle('active', mode === 'erase');
      updateCursorPreview();
    }

    // ─── Toolbar: Colors ──────────────────────────────────────────────────────
    document.querySelectorAll('.swatch').forEach(s => {
      s.addEventListener('click', () => {
        document.querySelectorAll('.swatch').forEach(x => x.classList.remove('active'));
        s.classList.add('active');
        currentColor = s.dataset.color;
        s.style.boxShadow = `0 0 12px ${currentColor}80`;
        updateCursorPreview();
      });
    });

    // Custom color picker
    document.getElementById('custom-color').addEventListener('input', (e) => {
      currentColor = e.target.value;
      document.querySelectorAll('.swatch').forEach(x => x.classList.remove('active'));
      updateCursorPreview();
    });

    // ─── Toolbar: Sizes ───────────────────────────────────────────────────────
    document.querySelectorAll('.size-btn').forEach(b => {
      b.addEventListener('click', () => {
        document.querySelectorAll('.size-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        currentSize = parseInt(b.dataset.size);
        updateCursorPreview();
      });
    });

    // ─── Toolbar: Clear ───────────────────────────────────────────────────────
    document.getElementById('clear-btn').addEventListener('click', () => {
      ctx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
      strokeCount = 0;
      document.getElementById('stroke-count').textContent = '0';
      addLog('Canvas cleared locally', 'warn');
      showToast('[WARN]', 'Canvas cleared', 'warning');
    });

    // ─── Custom cursor ────────────────────────────────────────────────────────
    function updateCursorPreview() {
      const size = drawMode === 'erase' ? Math.max(currentSize * 2, 20) : currentSize;
      cursor.style.width  = `${size + 4}px`;
      cursor.style.height = `${size + 4}px`;
      cursor.style.backgroundColor = drawMode === 'erase'
        ? 'rgba(255,255,255,0.05)'
        : `${currentColor}30`;
      cursor.style.borderColor = drawMode === 'erase' ? 'rgba(239,68,68,0.7)' : currentColor;
    }

    wrapper.addEventListener('mousemove', e => {
      const rect = wrapper.getBoundingClientRect();
      cursor.style.display = 'block';
      cursor.style.left = `${e.clientX - rect.left}px`;
      cursor.style.top  = `${e.clientY - rect.top}px`;
    });

    wrapper.addEventListener('mouseleave', () => {
      cursor.style.display = 'none';
    });

    updateCursorPreview();

    // ─── Draw Logic ───────────────────────────────────────────────────────────
    function getPos(e) {
      const rect = drawCanvas.getBoundingClientRect();
      const src  = e.touches ? e.touches[0] : e;
      return {
        x: (src.clientX - rect.left) / rect.width,
        y: (src.clientY - rect.top)  / rect.height
      };
    }

    function applyStroke(stroke) {
      if (!stroke.points || stroke.points.length < 2) return;
      ctx.save();
      if (stroke.erase) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = stroke.color;
      }
      ctx.lineWidth  = stroke.size;
      ctx.lineCap    = 'round';
      ctx.lineJoin   = 'round';
      ctx.beginPath();
      const p0 = stroke.points[0];
      ctx.moveTo(p0.x * drawCanvas.width, p0.y * drawCanvas.height);
      for (let i = 1; i < stroke.points.length; i++) {
        const p = stroke.points[i];
        ctx.lineTo(p.x * drawCanvas.width, p.y * drawCanvas.height);
      }
      ctx.stroke();
      ctx.restore();

      strokeCount++;
      document.getElementById('stroke-count').textContent = strokeCount;
    }

    drawCanvas.addEventListener('pointerdown', e => {
      drawing = true;
      currentPath = [getPos(e)];
      ctx.save();
      if (drawMode === 'erase') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = currentColor;
      }
      ctx.lineWidth = drawMode === 'erase' ? currentSize * 2 : currentSize;
      ctx.lineCap   = 'round';
      ctx.lineJoin  = 'round';
      const p = getPos(e);
      ctx.moveTo(p.x * drawCanvas.width, p.y * drawCanvas.height);
    });

    drawCanvas.addEventListener('pointermove', e => {
      if (!drawing) return;
      const p = getPos(e);
      currentPath.push(p);
      ctx.beginPath();
      const prev = currentPath[currentPath.length - 2];
      ctx.moveTo(prev.x * drawCanvas.width, prev.y * drawCanvas.height);
      ctx.lineTo(p.x * drawCanvas.width, p.y * drawCanvas.height);
      ctx.stroke();
    });

    function finishStroke() {
      if (!drawing) return;
      ctx.restore();
      drawing = false;
      const stroke = {
        color:  currentColor,
        size:   drawMode === 'erase' ? currentSize * 2 : currentSize,
        erase:  drawMode === 'erase',
        points: currentPath,
        roomId: roomId
      };
      sendStroke(stroke);
    }

    drawCanvas.addEventListener('pointerup', finishStroke);
    drawCanvas.addEventListener('pointerleave', finishStroke);

    // ─── Room Management ──────────────────────────────────────────────────────
    const urlParams = new URLSearchParams(window.location.search);
    const roomId = urlParams.get('room') || 'main';
    document.getElementById('room-name').textContent = `room: ${roomId}`;

    function changeRoom() {
      const newRoom = prompt('Enter room name:', roomId);
      if (newRoom && newRoom.trim() !== '' && newRoom !== roomId) {
        window.location.href = `/?room=${encodeURIComponent(newRoom.trim())}`;
      }
    }

    // ─── WebSocket ────────────────────────────────────────────────────────────
    const WS_URL = `ws://${location.hostname}:4010/?room=${roomId}`;
    let ws = null, reconnectTimer = null, reconnectAttempts = 0;
    let pendingStrokes = [];

    function connect() {
      clearTimeout(reconnectTimer);
      addLog(`Connecting → ${WS_URL}`, 'info');
      ws = new WebSocket(WS_URL);

      ws.onopen = () => {
        setConnStatus('connected');
        reconnectAttempts = 0;
        addLog('WebSocket connected to Gateway', 'success');
        showToast('[OK]', 'Connected to cluster', 'success');
        
        if (pendingStrokes.length > 0) {
          addLog(`Flushing ${pendingStrokes.length} pending strokes`, 'info');
          pendingStrokes.forEach(stroke => {
            ws.send(JSON.stringify({ type: 'stroke', stroke }));
          });
          pendingStrokes = [];
        }
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === 'stroke') {
          msg.stroke._remote = true;
          applyStroke(msg.stroke);
        } else if (msg.type === 'init') {
          addLog(`Received ${msg.strokes.length} committed strokes from cluster`, 'info');
          // Clear canvas before full sync
          ctx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
          strokeCount = 0;
          msg.strokes.forEach(s => { s._remote = true; applyStroke(s); });
          document.getElementById('stroke-count').textContent = strokeCount;
        }
      };

      ws.onclose = () => {
        reconnectAttempts++;
        const delay = Math.min(500 * Math.pow(2, reconnectAttempts - 1), 10000);
        setConnStatus(`reconnecting (${reconnectAttempts})`);
        addLog(`Connection lost — reconnecting in ${delay}ms…`, 'warn');
        reconnectTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => addLog('WebSocket error', 'error');
    }

    function sendStroke(stroke) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'stroke', stroke }));
        addLog(`Stroke sent — ${stroke.points.length} pts, color: ${stroke.color}${stroke.erase ? ' [erase]' : ''}`, 'info');
      } else {
        pendingStrokes.push(stroke);
        addLog(`Offline — stroke queued (${pendingStrokes.length} pending)`, 'warn');
        showToast('[WARN]', `Offline (${pendingStrokes.length} pending)`, 'warning');
      }
    }

    // ─── Status ───────────────────────────────────────────────────────────────
    function setConnStatus(s) {
      const pill  = document.getElementById('ws-pill');
      const label = document.getElementById('ws-status');
      pill.className  = `status-pill ${s}`;
      label.textContent = s;
    }

    // Poll gateway for leader & node health
    setInterval(async () => {
      try {
        const res  = await fetch(`http://${location.hostname}:4010/health`);
        const data = await res.json();
        document.getElementById('leader-status').textContent = `leader: ${data.leader || '—'}`;
      } catch (_) {}
    }, 1000);

    // ─── Log Panel ────────────────────────────────────────────────────────────
    function addLog(msg, type = '') {
      const panel = document.getElementById('log-panel');
      const now   = new Date().toLocaleTimeString('en', { hour12: false });
      const entry = document.createElement('div');
      entry.className = `log-entry ${type}`;
      if (type === 'chaos') entry.style.color = '#ff9944';
      entry.innerHTML = `<span class="ts">[${now}]</span> ${msg}`;
      panel.appendChild(entry);
      panel.scrollTop = panel.scrollHeight;
      while (panel.children.length > 150) panel.removeChild(panel.firstChild);
    }

    let logVisible = true;
    function toggleLog() {
      logVisible = !logVisible;
      const wrap  = document.getElementById('log-panel-wrapper');
      const label = document.getElementById('log-label');
      wrap.classList.toggle('collapsed', !logVisible);
      label.textContent = logVisible ? 'hide' : 'show';
    }

    // ─── Toast ────────────────────────────────────────────────────────────────
    let toastTimer;
    function showToast(icon, msg, type = '') {
      const t  = document.getElementById('toast');
      const ti = document.getElementById('toast-icon');
      const tm = document.getElementById('toast-msg');
      ti.textContent = icon;
      tm.textContent = msg;
      t.className = `show ${type}`;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { t.className = type; }, 2800);
    }

    // ─── Boot ─────────────────────────────────────────────────────────────────
    connect();

    // ─── Chaos & Visualizer Polling ───────────────────────────────────────────
    let lastTerm = -1;
    let lastLeaderId = null;
    let timelineSegments = [];

    async function pollClusterStatus() {
      try {
        const res = await fetch(`http://${location.hostname}:4010/status`);
        const data = await res.json();
        
        const visNodes = document.getElementById('visualizer-nodes');
        if (visNodes) visNodes.innerHTML = '';
        
        let currentLeader = null;
        let highestTerm = -1;

        data.replicas.forEach(r => {
          const color = !r.ok ? '#ef4444' : (r.status.state === 'leader' ? '#22c55e' : (r.status.state === 'candidate' ? '#eab308' : '#3b82f6'));
          const stateTxt = r.ok ? r.status.state.toUpperCase() : 'OFFLINE';
          const termTxt = r.ok ? `T:${r.status.term}` : '';
          const idxTxt = r.ok ? `Idx:${r.status.commitIndex || 0}` : '';
          
          if (r.ok && r.status.state === 'leader') currentLeader = r.id;
          if (r.ok && r.status.term > highestTerm) highestTerm = r.status.term;

          if (visNodes) {
            visNodes.innerHTML += `
              <div style="display: flex; justify-content: space-between; align-items: center; background: rgba(0,0,0,0.3); padding: 8px; border-radius: 6px; border-left: 3px solid ${color}">
                <span style="font-weight: bold; color: #e2e8f0;">${r.id}</span>
                <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 2px;">
                  <span style="color: ${color}; font-weight: bold;">${stateTxt}</span>
                  <span style="color: #94a3b8; font-size: 10px;">${termTxt} ${idxTxt}</span>
                </div>
              </div>
            `;
          }
        });

        if (currentLeader && currentLeader !== lastLeaderId) {
          if (lastLeaderId !== null) {
            const wm = document.getElementById('leader-watermark');
            if (wm) {
              wm.textContent = `NEW LEADER: ${currentLeader} (term ${highestTerm})`;
              wm.style.opacity = '0.15';
              setTimeout(() => { wm.style.opacity = '0'; }, 4000);
            }
          }
          lastLeaderId = currentLeader;
        }

        if (highestTerm > lastTerm && currentLeader) {
          lastTerm = highestTerm;
          timelineSegments.push({ term: highestTerm, leader: currentLeader, width: 1 });
          if (timelineSegments.length > 12) timelineSegments.shift();
        } else if (timelineSegments.length > 0) {
          timelineSegments[timelineSegments.length - 1].width += 1;
        }

        const tl = document.getElementById('election-timeline');
        if (tl) {
          tl.innerHTML = '';
          const totalWidth = timelineSegments.reduce((sum, s) => sum + s.width, 0);
          timelineSegments.forEach(s => {
            const colors = { replica1: '#3a6ea5', replica2: '#5a9e6f', replica3: '#9e6a3a' };
            const flexPct = (s.width / totalWidth) * 100;
            tl.innerHTML += `<div style="width: ${Math.max(flexPct, 5)}%; background: ${colors[s.leader] || '#555'}; height: 100%; border-right: 1px solid rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; font-size: 8px; color: white; overflow: hidden; white-space: nowrap;" title="Term ${s.term} - ${s.leader}">T:${s.term}</div>`;
          });
        }
      } catch (err) {}
      setTimeout(pollClusterStatus, 500);
    }
    
    window.injectChaos = async function(replicaId, latencyMs, dropRate) {
      const typeStr = dropRate > 0 ? 'partitioned' : 'latency injected';
      addLog(`[CHAOS] ${replicaId} ${typeStr}`, 'chaos');
      showToast('[WARN]', `${replicaId} ${typeStr} — watching for election`, 'warning');
      try {
        await fetch(`http://${location.hostname}:4010/chaos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ replicaId, latencyMs, dropRate })
        });
      } catch (e) {}
    };
    
    window.restoreNetwork = async function() {
      addLog(`[HEAL] cluster healed`, 'chaos');
      showToast('[OK]', `cluster healed — rejoining`, 'success');
      ['replica1', 'replica2', 'replica3'].forEach(r => {
        fetch(`http://${location.hostname}:4010/chaos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ replicaId: r, latencyMs: 0, dropRate: 0 })
        }).catch(()=>{});
      });
    };

    pollClusterStatus();

    // ─── Export & Rooms ───────────────────────────────────────────────────────
    const exportBtn = document.getElementById('export-btn');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => {
        const link = document.createElement('a');
        link.download = `raftcanvas-${roomId}-${Date.now()}.png`;
        link.href = drawCanvas.toDataURL('image/png');
        link.click();
        showToast('[EXPORT]', 'Exported Snapshot', 'success');
      });
    }

    async function pollRooms() {
      try {
        const res = await fetch(`http://${location.hostname}:4010/rooms`);
        const data = await res.json();
        const list = document.getElementById('room-list');
        if (list && data.rooms) {
          list.innerHTML = '';
          if (data.rooms.length === 0 && roomId !== 'main') data.rooms.push(roomId);
          if (data.rooms.length === 0) {
            list.innerHTML = '<span style="font-size: 11px; color: #94a3b8;">No active rooms</span>';
          } else {
            const uniqueRooms = [...new Set([roomId, ...data.rooms])].slice(0, 8);
            uniqueRooms.forEach(r => {
              const isActive = r === roomId;
              list.innerHTML += `<a href="/?room=${r}" style="text-decoration: none; padding: 4px 8px; border-radius: 4px; font-size: 11px; background: ${isActive ? 'rgba(34, 197, 94, 0.2)' : 'rgba(255,255,255,0.05)'}; color: ${isActive ? '#22c55e' : '#94a3b8'}; border: 1px solid ${isActive ? 'rgba(34,197,94,0.3)' : 'rgba(255,255,255,0.1)'}">${r}</a>`;
            });
          }
        }
      } catch (err) {}
      setTimeout(pollRooms, 3000);
    }
    pollRooms();
  