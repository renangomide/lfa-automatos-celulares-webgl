import { RULE_PRESETS } from '../engine/rules.js';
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
 * Binds all sidebar controls, keyboard shortcuts, and canvas pointer/wheel interactions.
 *
 * @param {{
 *   canvas: HTMLCanvasElement,
 *   overlayCanvas: HTMLCanvasElement,
 *   camera: import('./camera.js').Camera,
 *   getGridSize: () => number,
 *   getWrapMode: () => 'toroidal' | 'fixed',
 *   getVisualOptions: () => { showTrail: boolean, showGrid: boolean, invertColors: boolean },
 *   isModalOpen: () => boolean,
 *   callbacks: {
 *     onTogglePlay: () => void,
 *     onStep: () => void,
 *     onClear: () => void,
 *     onRandomize: () => void,
 *     onSpeedChange: (speed: number) => void,
 *     onApplyRule: (ruleStr: string) => { valid: boolean, normalized?: string, error?: string },
 *     onGridSizeChange: (newSize: number) => void,
 *     onWrapModeChange: (mode: 'toroidal' | 'fixed') => void,
 *     onSetCells: (cells: Array<[number, number]>, alive: boolean) => void,
 *     onStampPreset: (preset: object, centerX: number, centerY: number) => void,
 *     onVisualOptionChange: (partial: { showTrail?: boolean, showGrid?: boolean, invertColors?: boolean }) => void,
 *     onResetCamera: () => void
 *   }
 * }} config
 */
export function createControls({
  canvas,
  overlayCanvas,
  camera,
  getGridSize,
  getWrapMode,
  getVisualOptions,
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
    rulePresetSelect: document.getElementById('rulePresetSelect'),
    ruleDescription: document.getElementById('ruleDescription'),
    ruleCustomInput: document.getElementById('ruleCustomInput'),
    btnApplyRule: document.getElementById('btnApplyRule'),
    ruleFeedback: document.getElementById('ruleFeedback'),
    gridSizeSelect: document.getElementById('gridSizeSelect'),
    wrapButtons: Array.from(document.querySelectorAll('[data-wrap]')),
    toolButtons: Array.from(document.querySelectorAll('[data-tool]')),
    patternPresetSelect: document.getElementById('patternPresetSelect'),
    patternDescription: document.getElementById('patternDescription'),
    btnCenterPreset: document.getElementById('btnCenterPreset'),
    chkTrail: document.getElementById('chkTrail'),
    chkGrid: document.getElementById('chkGrid'),
    chkInvert: document.getElementById('chkInvert'),
    btnResetCamera: document.getElementById('btnResetCamera'),
    hudCursor: document.getElementById('hudCursor'),
  };

  let activeTool = 'draw';
  let selectedPresetId = 'gosper_glider_gun';
  let hoverCell = null;

  let activePointerId = null;
  let dragAction = null; // 'draw' | 'erase' | 'pan' | null
  let lastClientX = 0;
  let lastClientY = 0;
  let lastCell = null;

  // Populate Rule Presets
  for (const preset of RULE_PRESETS) {
    const option = document.createElement('option');
    option.value = preset.rule;
    option.textContent = `${preset.name} (${preset.rule})`;
    dom.rulePresetSelect.appendChild(option);
  }
  const customRuleOption = document.createElement('option');
  customRuleOption.value = '__custom__';
  customRuleOption.textContent = 'Regra customizada';
  customRuleOption.hidden = true;
  dom.rulePresetSelect.appendChild(customRuleOption);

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

  function updateRuleHint(ruleStr) {
    const match = RULE_PRESETS.find((item) => item.rule === ruleStr);
    if (match) {
      dom.rulePresetSelect.value = match.rule;
      customRuleOption.hidden = true;
      dom.ruleDescription.textContent = match.description;
    } else {
      customRuleOption.hidden = false;
      dom.rulePresetSelect.value = '__custom__';
      dom.ruleDescription.textContent = `Regra personalizada ativa: ${ruleStr}.`;
    }
  }

  function updatePatternDescription() {
    const preset = getPresetById(selectedPresetId);
    if (!preset) {
      dom.patternDescription.textContent = '';
      return;
    }
    dom.patternDescription.textContent = `${preset.category} · ${preset.width}×${preset.height} — ${preset.description}`;
  }

  function setRuleFeedback(message, status) {
    dom.ruleFeedback.textContent = message;
    dom.ruleFeedback.classList.remove('is-valid', 'is-invalid');
    dom.ruleCustomInput.classList.remove('is-valid', 'is-invalid');
    if (status === 'valid') {
      dom.ruleFeedback.classList.add('is-valid');
      dom.ruleCustomInput.classList.add('is-valid');
    } else if (status === 'invalid') {
      dom.ruleFeedback.classList.add('is-invalid');
      dom.ruleCustomInput.classList.add('is-invalid');
    }
  }

  function updateCursorStyle() {
    canvas.dataset.cursor = dragAction === 'pan' ? 'grabbing' : activeTool;
  }

  function setActiveTool(tool) {
    activeTool = tool;
    for (const button of dom.toolButtons) {
      const isMatch = button.dataset.tool === tool;
      button.classList.toggle('is-active', isMatch);
      button.setAttribute('aria-pressed', String(isMatch));
    }
    updateCursorStyle();
    renderOverlay();
  }

  function setWrapModeUI(mode) {
    for (const button of dom.wrapButtons) {
      const isMatch = button.dataset.wrap === mode;
      button.classList.toggle('is-active', isMatch);
      button.setAttribute('aria-pressed', String(isMatch));
    }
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
   * Renders lightweight cursor highlights and preset stamp previews onto overlayCanvas.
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

    const { invertColors } = getVisualOptions();
    const strokeColor = invertColors ? 'rgba(12, 12, 12, 0.72)' : 'rgba(255, 255, 255, 0.78)';
    const fillColor = invertColors ? 'rgba(12, 12, 12, 0.25)' : 'rgba(255, 255, 255, 0.28)';
    const cellPx = camera.pixelsPerCell;

    if (activeTool === 'stamp') {
      const preset = getPresetById(selectedPresetId);
      if (!preset) {
        return;
      }

      const startX = Math.floor(hoverCell.x) - Math.floor((preset.width ?? 0) / 2);
      const startY = Math.floor(hoverCell.y) - Math.floor((preset.height ?? 0) / 2);
      const topLeft = camera.worldToLocal(startX, startY, rect);
      const boxW = Math.max(2, preset.width * cellPx);
      const boxH = Math.max(2, preset.height * cellPx);

      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(topLeft.x + 0.5, topLeft.y + 0.5, boxW, boxH);
      ctx.setLineDash([]);

      ctx.fillStyle = fillColor;
      const toroidal = getWrapMode() === 'toroidal';
      for (const [cx, cy] of preset.cells) {
        let gx = startX + cx;
        let gy = startY + cy;
        if (toroidal) {
          gx = ((gx % gridSize) + gridSize) % gridSize;
          gy = ((gy % gridSize) + gridSize) % gridSize;
        } else if (!isInsideGrid(gx, gy, gridSize)) {
          continue;
        }
        const pos = camera.worldToLocal(gx, gy, rect);
        ctx.fillRect(pos.x, pos.y, Math.max(1, cellPx), Math.max(1, cellPx));
      }
      ctx.restore();
      return;
    }

    if ((activeTool === 'draw' || activeTool === 'erase') && cellPx >= 5) {
      const pos = camera.worldToLocal(hoverCell.x, hoverCell.y, rect);
      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(pos.x + 0.5, pos.y + 0.5, Math.max(1, cellPx - 1), Math.max(1, cellPx - 1));
      ctx.restore();
    }
  }

  function applyRuleText(ruleText) {
    const result = callbacks.onApplyRule(ruleText);
    if (result.valid) {
      const normalized = result.normalized || ruleText.trim().toUpperCase();
      dom.ruleCustomInput.value = normalized;
      updateRuleHint(normalized);
      setRuleFeedback(`Regra aplicada: ${normalized}`, 'valid');
    } else {
      setRuleFeedback(result.error || 'Regra inválida.', 'invalid');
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

  // Initialize initial descriptions
  updateRuleHint('B3/S23');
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

  dom.rulePresetSelect.addEventListener('change', () => {
    const value = dom.rulePresetSelect.value;
    if (value && value !== '__custom__') {
      applyRuleText(value);
    }
  });

  dom.btnApplyRule.addEventListener('click', () => {
    applyRuleText(dom.ruleCustomInput.value);
  });

  dom.ruleCustomInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applyRuleText(dom.ruleCustomInput.value);
    }
  });

  dom.gridSizeSelect.addEventListener('change', () => {
    const nextSize = Number(dom.gridSizeSelect.value);
    if (Number.isInteger(nextSize) && nextSize > 0) {
      callbacks.onGridSizeChange(nextSize);
      updateHoverHud(hoverCell);
      renderOverlay();
    }
  });

  for (const button of dom.wrapButtons) {
    button.addEventListener('click', () => {
      const mode = button.dataset.wrap;
      if (mode === 'toroidal' || mode === 'fixed') {
        setWrapModeUI(mode);
        callbacks.onWrapModeChange(mode);
        renderOverlay();
      }
    });
  }

  for (const button of dom.toolButtons) {
    button.addEventListener('click', () => {
      setActiveTool(button.dataset.tool);
    });
  }

  dom.patternPresetSelect.addEventListener('change', () => {
    selectedPresetId = dom.patternPresetSelect.value;
    updatePatternDescription();
    renderOverlay();
  });

  dom.btnCenterPreset.addEventListener('click', () => {
    const preset = getPresetById(selectedPresetId);
    if (!preset) {
      return;
    }
    const center = Math.floor(getGridSize() / 2);
    callbacks.onStampPreset(preset, center, center);
  });

  dom.chkTrail.addEventListener('change', () => {
    callbacks.onVisualOptionChange({ showTrail: dom.chkTrail.checked });
  });

  dom.chkGrid.addEventListener('change', () => {
    callbacks.onVisualOptionChange({ showGrid: dom.chkGrid.checked });
  });

  dom.chkInvert.addEventListener('change', () => {
    const invertColors = dom.chkInvert.checked;
    document.body.classList.toggle('theme-inverted', invertColors);
    callbacks.onVisualOptionChange({ invertColors });
    renderOverlay();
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
      (event.button === 0 && (event.shiftKey || activeTool === 'pan'));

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

    if (activeTool === 'stamp') {
      const preset = getPresetById(selectedPresetId);
      const gridSize = getGridSize();
      if (preset && isInsideGrid(cell.x, cell.y, gridSize)) {
        callbacks.onStampPreset(preset, cell.x, cell.y);
      }
      renderOverlay();
      return;
    }

    if (activeTool === 'draw' || activeTool === 'erase') {
      dragAction = activeTool;
      activePointerId = event.pointerId;
      lastCell = cell;
      canvas.setPointerCapture(event.pointerId);
      paintStrokeSegment(cell, cell, activeTool === 'draw');
      renderOverlay();
    }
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
