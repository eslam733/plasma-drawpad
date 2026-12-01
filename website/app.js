import { Editor, CATALOG, TEMPLATES, SHORTCUTS } from './core/index.mjs';

const canvas = document.getElementById('demo-canvas');
const ctx = canvas.getContext('2d');
const editorInput = document.getElementById('demo-editor');
const errorMsg = document.getElementById('demo-error');
const toolbar = document.getElementById('toolbar');

let dpr = window.devicePixelRatio || 1;
let width = canvas.clientWidth;
let height = canvas.clientHeight;

function resize() {
  width = canvas.parentElement.clientWidth;
  height = canvas.parentElement.clientHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ed.setViewport(width, height);
  paint();
}

window.addEventListener('resize', () => {
  dpr = window.devicePixelRatio || 1;
  resize();
});

// Measure text
function measure(text, size, bold) {
  ctx.save();
  ctx.font = `${bold ? 'bold ' : ''}${size}px system-ui, -apple-system, sans-serif`;
  const w = ctx.measureText(text).width;
  ctx.restore();
  return w;
}

// Editor instance
const ed = new Editor({
  measure,
  onChange: (kind) => {
    if (kind === 'paint' || kind === 'view' || kind === 'selection') {
      requestAnimationFrame(paint);
    } else if (kind === 'doc') {
      saveDoc();
      requestAnimationFrame(paint);
    } else if (kind === 'tool') {
      updateToolbar();
    } else if (kind === 'edit') {
      updateEditor();
    }
  }
});

// Load from localStorage
function loadDoc() {
  try {
    const saved = localStorage.getItem('drawpad-demo');
    if (saved) {
      ed.load(saved);
    } else {
      // Apply microservices template by default
      ed.command('applyTemplate', 'microservices');
      ed.command('deselect');
      ed.command('zoomFit');
    }
  } catch (e) {
    console.error('Failed to load drawing', e);
  }
}

function saveDoc() {
  try {
    localStorage.setItem('drawpad-demo', ed.toJSON());
  } catch (e) {
    console.error('Failed to save drawing', e);
  }
}

// Theme
function getTheme() {
  const isDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (isDark) {
    return {
      ink: [0.96, 0.96, 0.96, 1], // #f5f5f5
      paper: [0.1, 0.1, 0.1, 1],  // #1a1a1a
      accent: [0.2, 0.6, 1, 1]    // #3399ff
    };
  }
  return {
    ink: [0.1, 0.1, 0.1, 1],     // #1a1a1a
    paper: [1, 1, 1, 1],         // #ffffff
    accent: [0, 0.4, 0.8, 1]     // #0066cc
  };
}

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  requestAnimationFrame(paint);
});

// Paint
function paint() {
  try {
    errorMsg.classList.add('hidden');
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(dpr, dpr);

    const theme = getTheme();
    const ops = ed.render(theme, { grid: true });
    const view = ed.page.view;

    ctx.translate(-view.x * view.zoom, -view.y * view.zoom);
    ctx.scale(view.zoom, view.zoom);

    for (const op of ops) {
      if (op.op === 'path') {
        ctx.beginPath();
        for (const seg of op.d) {
          if (seg[0] === 'M') ctx.moveTo(seg[1], seg[2]);
          else if (seg[0] === 'L') ctx.lineTo(seg[1], seg[2]);
          else if (seg[0] === 'C') ctx.bezierCurveTo(seg[1], seg[2], seg[3], seg[4], seg[5], seg[6]);
          else if (seg[0] === 'Z') ctx.closePath();
        }
        if (op.fill) {
          ctx.fillStyle = `rgba(${op.fill.color[0]*255}, ${op.fill.color[1]*255}, ${op.fill.color[2]*255}, ${op.fill.color[3]})`;
          ctx.fill();
        }
        if (op.stroke) {
          ctx.strokeStyle = `rgba(${op.stroke.color[0]*255}, ${op.stroke.color[1]*255}, ${op.stroke.color[2]*255}, ${op.stroke.color[3]})`;
          ctx.lineWidth = op.stroke.width;
          ctx.lineCap = op.stroke.cap || 'round';
          ctx.lineJoin = op.stroke.join || 'round';
          if (op.stroke.dash) {
            ctx.setLineDash(op.stroke.dash);
          } else {
            ctx.setLineDash([]);
          }
          ctx.stroke();
        }
      } else if (op.op === 'text') {
        ctx.save();
        ctx.translate(op.cx, op.cy);
        ctx.rotate(op.rot);
        ctx.translate(-op.cx, -op.cy);
        
        ctx.font = `${op.bold ? 'bold ' : ''}${op.size}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = `rgba(${op.color[0]*255}, ${op.color[1]*255}, ${op.color[2]*255}, ${op.color[3]})`;
        ctx.textAlign = op.align;
        ctx.textBaseline = 'top';
        
        let tx = op.x;
        if (op.align === 'center') tx = op.x + op.w / 2;
        if (op.align === 'right') tx = op.x + op.w;
        
        for (let i = 0; i < op.lines.length; i++) {
          ctx.fillText(op.lines[i], tx, op.y + i * op.lineHeight);
        }
        ctx.restore();
      } else if (op.op === 'image') {
        // Simple image rendering (needs preloading in a real app, but works for data URLs if synchronous)
        const img = new Image();
        img.src = op.src;
        if (img.complete) {
          ctx.save();
          ctx.translate(op.x + op.w/2, op.y + op.h/2);
          ctx.rotate(op.rot);
          ctx.drawImage(img, -op.w/2, -op.h/2, op.w, op.h);
          ctx.restore();
        } else {
          img.onload = () => requestAnimationFrame(paint);
        }
      }
    }
  } catch (e) {
    console.error('Paint error', e);
    errorMsg.textContent = 'Render error: ' + e.message;
    errorMsg.classList.remove('hidden');
  }
}

// Input mapping
function getEventInfo(e) {
  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;
  let button = 'left';
  if (e.button === 1) button = 'middle';
  if (e.button === 2) button = 'right';
  return { sx, sy, ev: { button, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey, time: Date.now() } };
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.focus();
  canvas.setPointerCapture(e.pointerId);
  const { sx, sy, ev } = getEventInfo(e);
  try { ed.pointerDown(sx, sy, ev); } catch (err) { console.error(err); }
});

canvas.addEventListener('pointermove', (e) => {
  const { sx, sy, ev } = getEventInfo(e);
  try { ed.pointerMove(sx, sy, ev); } catch (err) { console.error(err); }
});

canvas.addEventListener('pointerup', (e) => {
  canvas.releasePointerCapture(e.pointerId);
  const { sx, sy, ev } = getEventInfo(e);
  try { ed.pointerUp(sx, sy, ev); } catch (err) { console.error(err); }
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const { sx, sy, ev } = getEventInfo(e);
  try { ed.wheel(sx, sy, e.deltaX, e.deltaY, ev); } catch (err) { console.error(err); }
}, { passive: false });

canvas.addEventListener('keydown', (e) => {
  const name = e.key;
  const ev = { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey };
  try {
    if (ed.key(name, ev)) {
      e.preventDefault();
    }
  } catch (err) { console.error(err); }
});

canvas.addEventListener('keyup', (e) => {
  try { ed.keyUp(e.key); } catch (err) { console.error(err); }
});

// Text editor
function updateEditor() {
  if (ed.editing) {
    const { rect, text, fontSize, bold, align } = ed.editing;
    editorInput.value = text;
    editorInput.style.left = `${rect.x}px`;
    editorInput.style.top = `${rect.y}px`;
    editorInput.style.width = `${rect.w}px`;
    editorInput.style.height = `${rect.h}px`;
    editorInput.style.fontSize = `${fontSize * ed.page.view.zoom}px`;
    editorInput.style.fontWeight = bold ? 'bold' : 'normal';
    editorInput.style.textAlign = align;
    editorInput.classList.remove('hidden');
    editorInput.focus();
    editorInput.select();
  } else {
    editorInput.classList.add('hidden');
    canvas.focus();
  }
}

editorInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    ed.command('commitText', editorInput.value);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    ed.command('cancelText');
  }
});

// Toolbar
function updateToolbar() {
  toolbar.querySelectorAll('[data-tool]').forEach(btn => {
    if (btn.dataset.tool === ed.tool) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
}

toolbar.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  
  if (btn.dataset.tool) {
    ed.command('setTool', btn.dataset.tool);
  } else if (btn.dataset.cmd) {
    const cmd = btn.dataset.cmd;
    if (cmd === 'exportPNG') {
      exportFile('png');
    } else if (cmd === 'exportSVG') {
      exportFile('svg');
    } else if (cmd === 'importMermaid') {
      const mmd = prompt('Enter Mermaid code:');
      if (mmd) {
        const res = ed.command('importMermaid', mmd);
        if (res && res.error) alert('Mermaid error: ' + res.error);
      }
    } else {
      ed.command(cmd);
    }
  }
});

// Popovers
function setupPopovers() {
  const shapesPopover = document.getElementById('shapes-popover');
  CATALOG.forEach(shape => {
    const btn = document.createElement('button');
    btn.textContent = shape.name;
    btn.onclick = () => {
      ed.command('setTool', shape.type);
      shapesPopover.classList.remove('show');
    };
    shapesPopover.appendChild(btn);
  });

  const templatesPopover = document.getElementById('templates-popover');
  TEMPLATES.forEach(tpl => {
    const btn = document.createElement('button');
    btn.textContent = tpl.name;
    btn.onclick = () => {
      ed.command('applyTemplate', tpl.id);
      ed.command('zoomFit');
      ed.command('deselect');
      templatesPopover.classList.remove('show');
    };
    templatesPopover.appendChild(btn);
  });

  document.querySelectorAll('.popover-container > button').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const popover = btn.nextElementSibling;
      const isShowing = popover.classList.contains('show');
      document.querySelectorAll('.popover').forEach(p => p.classList.remove('show'));
      if (!isShowing) popover.classList.add('show');
    });
  });

  document.addEventListener('click', () => {
    document.querySelectorAll('.popover').forEach(p => p.classList.remove('show'));
  });
}

// Shortcuts table
function setupShortcuts() {
  const container = document.getElementById('shortcuts-table-container');
  const table = document.createElement('table');
  table.innerHTML = `<tr><th>Key</th><th>Action</th></tr>`;
  SHORTCUTS.forEach(sc => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${sc.keys}</td><td>${sc.action}</td>`;
    table.appendChild(tr);
  });
  container.appendChild(table);
}

// Export
function exportFile(format) {
  try {
    const theme = getTheme();
    if (format === 'svg') {
      const svg = ed.command('exportSVG', { transparent: false, theme });
      downloadFile(svg, 'drawpad-export.svg', 'image/svg+xml');
    } else if (format === 'png') {
      const { ops, bounds } = ed.command('exportOps', { transparent: false, theme });
      const expCanvas = document.createElement('canvas');
      expCanvas.width = bounds.w;
      expCanvas.height = bounds.h;
      const expCtx = expCanvas.getContext('2d');
      
      // Paint background
      expCtx.fillStyle = `rgba(${theme.paper[0]*255}, ${theme.paper[1]*255}, ${theme.paper[2]*255}, ${theme.paper[3]})`;
      expCtx.fillRect(0, 0, bounds.w, bounds.h);
      
      expCtx.translate(-bounds.x, -bounds.y);
      
      // Simplified paint for export
      for (const op of ops) {
        if (op.op === 'path') {
          expCtx.beginPath();
          for (const seg of op.d) {
            if (seg[0] === 'M') expCtx.moveTo(seg[1], seg[2]);
            else if (seg[0] === 'L') expCtx.lineTo(seg[1], seg[2]);
            else if (seg[0] === 'C') expCtx.bezierCurveTo(seg[1], seg[2], seg[3], seg[4], seg[5], seg[6]);
            else if (seg[0] === 'Z') expCtx.closePath();
          }
          if (op.fill) {
            expCtx.fillStyle = `rgba(${op.fill.color[0]*255}, ${op.fill.color[1]*255}, ${op.fill.color[2]*255}, ${op.fill.color[3]})`;
            expCtx.fill();
          }
          if (op.stroke) {
            expCtx.strokeStyle = `rgba(${op.stroke.color[0]*255}, ${op.stroke.color[1]*255}, ${op.stroke.color[2]*255}, ${op.stroke.color[3]})`;
            expCtx.lineWidth = op.stroke.width;
            expCtx.lineCap = op.stroke.cap || 'round';
            expCtx.lineJoin = op.stroke.join || 'round';
            if (op.stroke.dash) expCtx.setLineDash(op.stroke.dash);
            else expCtx.setLineDash([]);
            expCtx.stroke();
          }
        } else if (op.op === 'text') {
          expCtx.save();
          expCtx.translate(op.cx, op.cy);
          expCtx.rotate(op.rot);
          expCtx.translate(-op.cx, -op.cy);
          expCtx.font = `${op.bold ? 'bold ' : ''}${op.size}px system-ui, -apple-system, sans-serif`;
          expCtx.fillStyle = `rgba(${op.color[0]*255}, ${op.color[1]*255}, ${op.color[2]*255}, ${op.color[3]})`;
          expCtx.textAlign = op.align;
          expCtx.textBaseline = 'top';
          let tx = op.x;
          if (op.align === 'center') tx = op.x + op.w / 2;
          if (op.align === 'right') tx = op.x + op.w;
          for (let i = 0; i < op.lines.length; i++) {
            expCtx.fillText(op.lines[i], tx, op.y + i * op.lineHeight);
          }
          expCtx.restore();
        }
      }
      
      expCanvas.toBlob(blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'drawpad-export.png';
        a.click();
        URL.revokeObjectURL(url);
      }, 'image/png');
    }
  } catch (e) {
    console.error('Export error', e);
    alert('Export failed: ' + e.message);
  }
}

function downloadFile(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Init
resize();
setupPopovers();
setupShortcuts();
loadDoc();
