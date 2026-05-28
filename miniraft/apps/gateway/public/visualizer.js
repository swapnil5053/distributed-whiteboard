const svg = document.getElementById('cluster-svg');
const pathsLayer = document.getElementById('paths-layer');
const nodesLayer = document.getElementById('nodes-layer');
const msgsLayer = document.getElementById('messages-layer');
const logEl = document.getElementById('event-log');

const nodes = [
  { id: 'replica1', cx: 0, cy: 0 },
  { id: 'replica2', cx: 0, cy: 0 },
  { id: 'replica3', cx: 0, cy: 0 }
];

let nodeElements = {};
let lastState = {};

function layoutNodes() {
  const rect = svg.getBoundingClientRect();
  const w = rect.width;
  const h = rect.height;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.35;

  // Triangle layout
  nodes[0].cx = cx;
  nodes[0].cy = cy - r;
  
  nodes[1].cx = cx - r * Math.cos(Math.PI / 6);
  nodes[1].cy = cy + r * Math.sin(Math.PI / 6);
  
  nodes[2].cx = cx + r * Math.cos(Math.PI / 6);
  nodes[2].cy = cy + r * Math.sin(Math.PI / 6);

  renderBase();
}

function renderBase() {
  pathsLayer.innerHTML = '';
  nodesLayer.innerHTML = '';
  nodeElements = {};

  // Draw paths
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      p.setAttribute('x1', nodes[i].cx);
      p.setAttribute('y1', nodes[i].cy);
      p.setAttribute('x2', nodes[j].cx);
      p.setAttribute('y2', nodes[j].cy);
      p.setAttribute('stroke', 'var(--border)');
      p.setAttribute('stroke-width', '2');
      p.setAttribute('stroke-dasharray', '5,5');
      pathsLayer.appendChild(p);
    }
  }

  // Draw nodes
  nodes.forEach(n => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', n.cx - 60);
    rect.setAttribute('y', n.cy - 35);
    rect.setAttribute('width', 120);
    rect.setAttribute('height', 70);
    rect.setAttribute('class', 'node-rect');
    rect.setAttribute('stroke', 'var(--border)');
    
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', n.cx);
    text.setAttribute('y', n.cy - 5);
    text.setAttribute('class', 'node-text');
    text.textContent = n.id;

    const term = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    term.setAttribute('x', n.cx);
    term.setAttribute('y', n.cy + 15);
    term.setAttribute('class', 'node-term');
    term.textContent = 'Term: -';

    g.appendChild(rect);
    g.appendChild(text);
    g.appendChild(term);
    nodesLayer.appendChild(g);

    nodeElements[n.id] = { rect, term };
  });
}

function addEventLog(msg, color) {
  const now = new Date().toLocaleTimeString('en', { hour12: false });
  const div = document.createElement('div');
  div.className = 'event-entry';
  div.style.borderLeftColor = color;
  div.innerHTML = `<span class="ts">[${now}]</span> ${msg}`;
  logEl.appendChild(div);
  logEl.scrollTop = logEl.scrollHeight;
  if (logEl.children.length > 100) logEl.removeChild(logEl.firstChild);
}

function getColor(stateStr) {
  switch(stateStr) {
    case 'leader': return 'var(--leader)';
    case 'candidate': return 'var(--candidate)';
    case 'follower': return 'var(--follower)';
    default: return 'var(--offline)';
  }
}

function shootMessage(fromId, toId, color) {
  const from = nodes.find(n => n.id === fromId);
  const to = nodes.find(n => n.id === toId);
  if (!from || !to) return;

  const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  dot.setAttribute('r', '4');
  dot.setAttribute('class', 'msg-dot');
  dot.style.fill = color;

  const anim = document.createElementNS('http://www.w3.org/2000/svg', 'animateMotion');
  anim.setAttribute('dur', '0.4s');
  anim.setAttribute('fill', 'freeze');
  anim.setAttribute('path', `M ${from.cx},${from.cy} L ${to.cx},${to.cy}`);
  
  dot.appendChild(anim);
  msgsLayer.appendChild(dot);

  setTimeout(() => {
    if (msgsLayer.contains(dot)) msgsLayer.removeChild(dot);
  }, 450);
}

async function poll() {
  try {
    const res = await fetch(`http://${location.hostname}:4010/status`);
    const data = await res.json();
    
    let currentLeader = null;

    data.replicas.forEach(r => {
      const state = r.ok ? r.status.state : 'offline';
      const term = r.ok ? r.status.term : '-';
      const color = getColor(state);

      const els = nodeElements[r.id];
      if (els) {
        els.rect.setAttribute('stroke', color);
        els.rect.setAttribute('fill', state === 'offline' ? 'rgba(239,68,68,0.1)' : 'var(--surface-2)');
        els.term.textContent = `Term: ${term}`;
      }

      const prev = lastState[r.id];
      if (!prev || prev.state !== state) {
        addEventLog(`${r.id} state changed to <b>${state.toUpperCase()}</b>`, color);
      }
      if (prev && prev.term !== term && term !== '-') {
        addEventLog(`${r.id} advanced to Term ${term}`, 'var(--border)');
      }

      lastState[r.id] = { state, term };

      if (state === 'leader') currentLeader = r.id;
    });

    // Simulate AppendEntries from leader
    if (currentLeader) {
      nodes.forEach(n => {
        if (n.id !== currentLeader && lastState[n.id] && lastState[n.id].state !== 'offline') {
          shootMessage(currentLeader, n.id, 'var(--accent)');
        }
      });
    }

  } catch (err) {
    // console.error(err);
  }
  setTimeout(poll, 600);
}

window.addEventListener('resize', layoutNodes);
layoutNodes();
poll();
