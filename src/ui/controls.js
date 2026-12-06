import { PATTERN_PRESETS, getPresetById } from '../engine/presets.js';

/**
 * Computes integer grid points along the segment from (x0, y0) to (x1, y1)
 * using Bresenham's line algorithm to prevent gaps during fast pointer strokes.
 *
 * @param {number} x0
 * @param {number} y0
 * @param {number} x1
 * @param {number} y1
 * @returns {Array<[number, number]>}
 */
export function bresenhamLine(x0, y0, x1, y1) {
  const points = [];
  let x = Math.trunc(x0);
  let y = Math.trunc(y0);
  const tx = Math.trunc(x1);
  const ty = Math.trunc(y1);

  const dx = Math.abs(tx - x);
  const dy = Math.abs(ty - y);
  const sx = x < tx ? 1 : -1;
  const sy = y < ty ? 1 : -1;
  let err = dx - dy;

  while (true) {
    points.push([x, y]);
    if (x === tx && y === ty) {
      break;
    }
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }

  return points;
}

/**
 * Checks whether grid cell (x, y) lies inside [0, gridSize - 1].
 * @param {number} x
 * @param {number} y
 * @param {number} gridSize
 * @returns {boolean}
 */
function isInsideGrid(x, y, gridSize) {
  return x >= 0 && x < gridSize && y >= 0 && y < gridSize;
}

/**
 * Normalizes wheel deltaY across pixel, line, and page modes into a zoom factor.
 * @param {WheelEvent} event
 * @returns {number}
 */
function computeWheelZoomFactor(event) {
  let delta = event.deltaY;
  if (event.deltaMode === 1) {
    delta *= 16;
  } else if (event.deltaMode === 2) {
    delta *= 120;
  }
  const clampedDelta = Math.max(-240, Math.min(240, delta));
  return Math.exp(-clampedDelta * 0.0018);
}

/**
 * Binds sidebar controls, keyboard shortcuts, and canvas pointer/wheel interactions.
 *
 * @param {{
 *   canvas: HTMLCanvasElement,
 *   overlayCanvas: HTMLCanvasElement,
 *   camera: import('./camera.js').Camera,
 *   getGridSize: () => number,
 *   isCellAlive: (x: number, y: number) => boolean,
 *   isModalOpen: () => boolean,
 *   callbacks: {
 *     onTogglePlay: () => void,
 *     onStep: () => void,
 *     onClear: () => void,
 *     onRandomize: () => void,
 *     onSpeedChange: (speed: number) => void,
 *     onGridSizeChange: (newSize: number) => void,
 *     onSetCells: (cells: Array<[number, number]>, alive: boolean) => void,
 *     onStampPreset: (preset: object, centerX: number, centerY: number) => void,
 *     onVisualOptionChange: (partial: { showGrid?: boolean }) => void,
 *     onResetCamera: () => void
 *   }
 * }} config
 */
export function createControls({
  canvas,
  overlayCanvas,
  camera,
  getGridSize,
  isCellAlive,
  isModalOpen,
  callbacks,
}) {
  const dom = {
    btnPlayPause: document.getElementById('btnPlayPause'),
    playPauseLabel: document.getElementById('playPauseLabel'),
    btnStep: document.getElementById('btnStep'),
    btnClear: document.getElementById('btnClear'),
    btnRandom: document.getElementById('btnRandom'),
    speedRange: document.getElementById('speedRange'),
    speedValue: document.getElementById('speedValue'),
    gridSizeSelect: document.getElementById('gridSizeSelect'),
    patternPresetSelect: document.getElementById('patternPresetSelect'),
    patternDescription: document.getElementById('patternDescription'),
    btnCenterPreset: document.getElementById('btnCenterPreset'),
    chkGrid: document.getElementById('chkGrid'),
    btnResetCamera: document.getElementById('btnResetCamera'),
    hudCursor: document.getElementById('hudCursor'),
  };

  let selectedPresetId = 'gosper_glider_gun';
  let hoverCell = null;

  let activePointerId = null;
  let dragAction = null; // 'draw' | 'erase' | 'pan' | null
  let lastClientX = 0;
  let lastClientY = 0;
  let lastCell = null;

  // Populate Pattern Presets
  for (const pattern of PATTERN_PRESETS) {
    const option = document.createElement('option');
    option.value = pattern.id;
    option.textContent = `${pattern.name} (${pattern.category})`;
    dom.patternPresetSelect.appendChild(option);
  }
  if (getPresetById(selectedPresetId)) {
    dom.patternPresetSelect.value = selectedPresetId;
  } else if (PATTERN_PRESETS.length > 0) {
    selectedPresetId = PATTERN_PRESETS[0].id;
    dom.patternPresetSelect.value = selectedPresetId;
  }

  function updatePatternDescription() {
    const preset = getPresetById(selectedPresetId);
    if (!preset) {
      dom.patternDescription.textContent = '';
      return;
    }
    dom.patternDescription.textContent = `${preset.category} · ${preset.width}×${preset.height} — ${preset.description}`;
  }

  function updateCursorStyle() {
    canvas.dataset.cursor = dragAction === 'pan' ? 'grabbing' : 'draw';
  }

  function setRunningUI(isRunning) {
    dom.playPauseLabel.textContent = isRunning ? 'Pausar' : 'Iniciar';
    dom.btnPlayPause.setAttribute('aria-pressed', String(isRunning));
    dom.btnPlayPause.classList.toggle('btn-primary', isRunning);
  }

  function updateHoverHud(cell) {
    const gridSize = getGridSize();
    if (cell && isInsideGrid(cell.x, cell.y, gridSize)) {
      dom.hudCursor.textContent = `(${cell.x}, ${cell.y})`;
    } else {
      dom.hudCursor.textContent = 'fora';
    }
  }

  /**
   * Renders lightweight cursor highlight onto overlayCanvas at zoomed scales.
   */
  function renderOverlay() {
    if (!overlayCanvas) {
      return;
    }
    const ctx = overlayCanvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }

    const dpr = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));
    if (overlayCanvas.width !== targetW || overlayCanvas.height !== targetH) {
      overlayCanvas.width = targetW;
      overlayCanvas.height = targetH;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const gridSize = getGridSize();
    if (!hoverCell || !isInsideGrid(hoverCell.x, hoverCell.y, gridSize)) {
      return;
    }

    const cellPx = camera.pixelsPerCell;
    if (cellPx >= 5) {
      const pos = camera.worldToLocal(hoverCell.x, hoverCell.y, rect);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 1;
      ctx.strokeRect(pos.x + 0.5, pos.y + 0.5, Math.max(1, cellPx - 1), Math.max(1, cellPx - 1));
      ctx.restore();
    }
  }

  function paintStrokeSegment(fromCell, toCell, alive) {
    const gridSize = getGridSize();
    const segment = bresenhamLine(fromCell.x, fromCell.y, toCell.x, toCell.y).filter(([x, y]) =>
      isInsideGrid(x, y, gridSize)
    );
    if (segment.length > 0) {
      callbacks.onSetCells(segment, alive);
    }
  }

  updatePatternDescription();
  updateCursorStyle();

  // Sidebar event bindings
  dom.btnPlayPause.addEventListener('click', () => callbacks.onTogglePlay());
  dom.btnStep.addEventListener('click', () => callbacks.onStep());
  dom.btnClear.addEventListener('click', () => callbacks.onClear());
  dom.btnRandom.addEventListener('click', () => callbacks.onRandomize());

  dom.speedRange.addEventListener('input', () => {
    const speed = Number(dom.speedRange.value);
    dom.speedValue.textContent = `${speed} gen/s`;
    callbacks.onSpeedChange(speed);
  });

  dom.gridSizeSelect.addEventListener('change', () => {
    const nextSize = Number(dom.gridSizeSelect.value);
    if (Number.isInteger(nextSize) && nextSize > 0) {
      callbacks.onGridSizeChange(nextSize);
      updateHoverHud(hoverCell);
      renderOverlay();
    }
  });

  dom.patternPresetSelect.addEventListener('change', () => {
    selectedPresetId = dom.patternPresetSelect.value;
    updatePatternDescription();
  });

  dom.btnCenterPreset.addEventListener('click', () => {
    const preset = getPresetById(selectedPresetId);
    if (!preset) {
      return;
    }
    const center = Math.floor(getGridSize() / 2);
    callbacks.onStampPreset(preset, center, center);
  });

  dom.chkGrid.addEventListener('change', () => {
    callbacks.onVisualOptionChange({ showGrid: dom.chkGrid.checked });
  });

  dom.btnResetCamera.addEventListener('click', () => {
    callbacks.onResetCamera();
    renderOverlay();
  });

  // Canvas pointer & wheel interactions
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  canvas.addEventListener('pointerdown', (event) => {
    if (activePointerId !== null) {
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const cell = camera.screenToCell(event.clientX, event.clientY, rect);
    hoverCell = cell;
    updateHoverHud(cell);

    const wantsPan =
      event.button === 1 ||
      event.button === 2 ||
      (event.button === 0 && event.shiftKey);

    if (wantsPan) {
      dragAction = 'pan';
      activePointerId = event.pointerId;
      lastClientX = event.clientX;
      lastClientY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
      updateCursorStyle();
      return;
    }

    if (event.button !== 0) {
      return;
    }

    const gridSize = getGridSize();
    const aliveNow = isInsideGrid(cell.x, cell.y, gridSize) && isCellAlive(cell.x, cell.y);
    dragAction = aliveNow ? 'erase' : 'draw';
    activePointerId = event.pointerId;
    lastCell = cell;
    canvas.setPointerCapture(event.pointerId);
    paintStrokeSegment(cell, cell, !aliveNow);
    renderOverlay();
  });

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    const cell = camera.screenToCell(event.clientX, event.clientY, rect);
    hoverCell = cell;
    updateHoverHud(cell);

    if (activePointerId === event.pointerId && dragAction === 'pan') {
      const dx = event.clientX - lastClientX;
      const dy = event.clientY - lastClientY;
      lastClientX = event.clientX;
      lastClientY = event.clientY;
      camera.panByPixels(dx, dy);
      renderOverlay();
      return;
    }

    if (
      activePointerId === event.pointerId &&
      (dragAction === 'draw' || dragAction === 'erase')
    ) {
      const origin = lastCell || cell;
      paintStrokeSegment(origin, cell, dragAction === 'draw');
      lastCell = cell;
    }

    renderOverlay();
  });

  function endPointerDrag(event) {
    if (activePointerId !== event.pointerId) {
      return;
    }
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    activePointerId = null;
    dragAction = null;
    lastCell = null;
    updateCursorStyle();
  }

  canvas.addEventListener('pointerup', endPointerDrag);
  canvas.addEventListener('pointercancel', endPointerDrag);

  canvas.addEventListener('pointerleave', () => {
    if (activePointerId === null) {
      hoverCell = null;
      updateHoverHud(null);
      renderOverlay();
    }
  });

  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const factor = computeWheelZoomFactor(event);
      camera.zoomAt(event.clientX, event.clientY, factor, rect);
      const cell = camera.screenToCell(event.clientX, event.clientY, rect);
      hoverCell = cell;
      updateHoverHud(cell);
      renderOverlay();
    },
    { passive: false }
  );

  // Global keyboard shortcuts
  function handleKeyDown(event) {
    if (isModalOpen() || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    const target = event.target;
    const isFormField =
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);

    if (isFormField) {
      return;
    }

    if (event.code === 'Space') {
      event.preventDefault();
      callbacks.onTogglePlay();
      return;
    }

    const key = event.key.toLowerCase();
    if (key === 's') {
      event.preventDefault();
      callbacks.onStep();
    } else if (key === 'c') {
      event.preventDefault();
      callbacks.onClear();
    } else if (key === 'r') {
      event.preventDefault();
      callbacks.onRandomize();
    }
  }

  document.addEventListener('keydown', handleKeyDown);

  return {
    setRunningUI,
    renderOverlay,
    destroy: () => {
      document.removeEventListener('keydown', handleKeyDown);
    },
  };
}
