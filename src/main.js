import { PATTERN_PRESETS, getPresetById } from './engine/presets.js';
import { WebGLAutomatonEngine } from './engine/webglEngine.js';
import { Camera } from './ui/camera.js';
import { createControls } from './ui/controls.js';
import { createTheoryModal } from './ui/theoryModal.js';

const INITIAL_GRID_SIZE = 256;
const INITIAL_RULE = 'B3/S23';
const INITIAL_WRAP_MODE = 'toroidal';
const INITIAL_SPEED_GEN_PER_SEC = 18;
const ALIVE_THROTTLE_MS = 250;
const FPS_SAMPLE_INTERVAL_MS = 500;

/**
 * Formats integer metrics with Brazilian Portuguese thousands separators.
 * @param {number} value
 * @returns {string}
 */
function formatInt(value) {
  return Number(value).toLocaleString('pt-BR');
}

/**
 * Checks whether the browser exposes the WebGL2 API.
 * @returns {boolean}
 */
function supportsWebGL2Api() {
  return typeof window !== 'undefined' && typeof window.WebGL2RenderingContext === 'function';
}

function initApp() {
  const canvas = document.getElementById('automatonCanvas');
  const overlayCanvas = document.getElementById('overlayCanvas');
  const canvasStage = document.getElementById('canvasStage');
  const webglFallback = document.getElementById('webglFallback');
  const btnTheory = document.getElementById('btnTheory');
  const theoryModalRoot = document.getElementById('theoryModalRoot');

  const hud = {
    generation: document.getElementById('hudGeneration'),
    alive: document.getElementById('hudAlive'),
    fps: document.getElementById('hudFps'),
    rule: document.getElementById('hudRule'),
    grid: document.getElementById('hudGrid'),
  };

  const theoryModal = createTheoryModal({
    triggerButton: btnTheory,
    container: theoryModalRoot,
  });

  function showWebGLFallback() {
    if (canvas) {
      canvas.hidden = true;
    }
    if (overlayCanvas) {
      overlayCanvas.hidden = true;
    }
    if (webglFallback) {
      webglFallback.hidden = false;
    }
  }

  if (!canvas || !supportsWebGL2Api()) {
    showWebGLFallback();
    return;
  }

  let engine;
  try {
    engine = new WebGLAutomatonEngine(canvas, {
      gridSize: INITIAL_GRID_SIZE,
      rule: INITIAL_RULE,
      wrapMode: INITIAL_WRAP_MODE,
    });
  } catch (error) {
    console.error('Erro ao inicializar o motor WebGL2:', error);
    showWebGLFallback();
    return;
  }

  const camera = new Camera({
    centerX: INITIAL_GRID_SIZE / 2,
    centerY: INITIAL_GRID_SIZE / 2,
    pixelsPerCell: 6,
  });

  const visualOptions = {
    showTrail: false,
    showGrid: false,
    invertColors: false,
  };

  let isRunning = true;
  let speedGenPerSec = INITIAL_SPEED_GEN_PER_SEC;
  let stepAccumulator = 0;
  let lastFrameTime = performance.now();
  let lastAliveCheckTime = 0;
  let fpsFrameCount = 0;
  let fpsLastSampleTime = lastFrameTime;

  function updateMetadataHud() {
    hud.rule.textContent = engine.rule;
    hud.grid.textContent = `${engine.gridSize}×${engine.gridSize}`;
  }

  function updateGenerationHud() {
    hud.generation.textContent = formatInt(engine.generation);
  }

  function refreshAliveCount(force = false, now = performance.now()) {
    if (!force && now - lastAliveCheckTime < ALIVE_THROTTLE_MS) {
      return;
    }
    lastAliveCheckTime = now;
    hud.alive.textContent = formatInt(engine.countAliveCells());
  }

  function renderScene() {
    engine.render(camera.getState(), visualOptions);
  }

  // Stamp Gosper Glider Gun at grid center and frame it cleanly on open
  const initialPreset = getPresetById('gosper_glider_gun') || PATTERN_PRESETS[0];
  if (initialPreset) {
    engine.stampPreset(initialPreset, INITIAL_GRID_SIZE / 2, INITIAL_GRID_SIZE / 2);
  }

  const initialRect = canvas.getBoundingClientRect();
  if (initialRect.width > 0 && initialRect.height > 0) {
    camera.focusArea(INITIAL_GRID_SIZE / 2, INITIAL_GRID_SIZE / 2, 96, initialRect);
  } else {
    requestAnimationFrame(() => {
      const rect = canvas.getBoundingClientRect();
      camera.focusArea(INITIAL_GRID_SIZE / 2, INITIAL_GRID_SIZE / 2, 96, rect);
      renderScene();
      controls.renderOverlay();
    });
  }

  const controls = createControls({
    canvas,
    overlayCanvas,
    camera,
    getGridSize: () => engine.gridSize,
    getWrapMode: () => engine.wrapMode,
    getVisualOptions: () => visualOptions,
    isModalOpen: () => theoryModal.isOpen(),
    callbacks: {
      onTogglePlay: () => {
        isRunning = !isRunning;
        stepAccumulator = 0;
        controls.setRunningUI(isRunning);
        if (!isRunning) {
          refreshAliveCount(true);
        }
      },
      onStep: () => {
        if (isRunning) {
          isRunning = false;
          stepAccumulator = 0;
          controls.setRunningUI(false);
        }
        engine.step(1);
        updateGenerationHud();
        refreshAliveCount(true);
        renderScene();
      },
      onClear: () => {
        engine.clear();
        stepAccumulator = 0;
        updateGenerationHud();
        refreshAliveCount(true);
        renderScene();
      },
      onRandomize: () => {
        engine.randomize(0.25);
        stepAccumulator = 0;
        updateGenerationHud();
        refreshAliveCount(true);
        renderScene();
      },
      onSpeedChange: (newSpeed) => {
        speedGenPerSec = Math.max(1, Math.min(60, newSpeed));
      },
      onApplyRule: (ruleStr) => {
        const result = engine.setRule(ruleStr);
        if (result.valid) {
          updateMetadataHud();
        }
        return result;
      },
      onGridSizeChange: (newSize) => {
        engine.resizeGrid(newSize);
        stepAccumulator = 0;
        camera.fitGrid(newSize, canvas.getBoundingClientRect());
        updateMetadataHud();
        updateGenerationHud();
        refreshAliveCount(true);
        renderScene();
      },
      onWrapModeChange: (mode) => {
        engine.setWrapMode(mode);
      },
      onSetCells: (cells, alive) => {
        engine.setCells(cells, alive);
        refreshAliveCount(true);
        renderScene();
      },
      onStampPreset: (preset, centerX, centerY) => {
        engine.stampPreset(preset, centerX, centerY);
        refreshAliveCount(true);
        renderScene();
      },
      onVisualOptionChange: (partial) => {
        Object.assign(visualOptions, partial);
        renderScene();
      },
      onResetCamera: () => {
        camera.fitGrid(engine.gridSize, canvas.getBoundingClientRect());
        renderScene();
      },
    },
  });

  controls.setRunningUI(isRunning);
  updateMetadataHud();
  updateGenerationHud();
  refreshAliveCount(true);
  renderScene();
  controls.renderOverlay();

  if (typeof ResizeObserver === 'function' && canvasStage) {
    const observer = new ResizeObserver(() => {
      renderScene();
      controls.renderOverlay();
    });
    observer.observe(canvasStage);
  }

  let rafId = 0;
  function frameLoop(now) {
    const dtSeconds = Math.min(0.25, Math.max(0, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (isRunning) {
      stepAccumulator += dtSeconds;
      const stepInterval = 1 / speedGenPerSec;
      const pendingSteps = Math.floor(stepAccumulator / stepInterval);
      if (pendingSteps > 0) {
        const stepsToRun = Math.min(pendingSteps, 10);
        engine.step(stepsToRun);
        stepAccumulator -= pendingSteps * stepInterval;
        updateGenerationHud();
      }
      refreshAliveCount(false, now);
    }

    renderScene();

    fpsFrameCount++;
    const fpsElapsed = now - fpsLastSampleTime;
    if (fpsElapsed >= FPS_SAMPLE_INTERVAL_MS) {
      const fps = Math.round((fpsFrameCount * 1000) / fpsElapsed);
      hud.fps.textContent = String(fps);
      fpsFrameCount = 0;
      fpsLastSampleTime = now;
    }

    rafId = requestAnimationFrame(frameLoop);
  }

  rafId = requestAnimationFrame(frameLoop);

  window.addEventListener('beforeunload', () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
    }
    controls.destroy();
    theoryModal.destroy();
    engine.dispose();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
