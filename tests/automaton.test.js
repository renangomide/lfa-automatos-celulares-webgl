import test from 'node:test';
import assert from 'node:assert/strict';

import { RULE_PRESETS, parseRule } from '../src/engine/rules.js';
import { PATTERN_PRESETS, getPresetById } from '../src/engine/presets.js';
import { createGrid, setCells, stepGrid, countAlive } from '../src/engine/referenceSim.js';
import {
  FULLSCREEN_VERTEX_SHADER,
  SIMULATION_FRAGMENT_SHADER,
  RENDER_FRAGMENT_SHADER,
} from '../src/engine/shaders.js';
import { WebGLAutomatonEngine } from '../src/engine/webglEngine.js';

/**
 * Extrai lista ordenada de coordenadas `[x, y]` das células vivas em uma grade.
 * @param {Uint8Array} grid
 * @param {number} size
 * @returns {Array<[number, number]>}
 */
function extractAliveCells(grid, size) {
  const result = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (grid[y * size + x] > 0) {
        result.push([x, y]);
      }
    }
  }
  return result;
}

/**
 * Executa `steps` gerações consecutivas usando o simulador de referência CPU.
 * @param {Uint8Array} initial
 * @param {number} size
 * @param {number} steps
 * @param {{ birthMask: number, surviveMask: number, wrapMode?: 'toroidal' | 'fixed' }} ruleOptions
 * @returns {Uint8Array}
 */
function runSteps(initial, size, steps, ruleOptions) {
  let current = initial;
  for (let i = 0; i < steps; i++) {
    current = stepGrid(current, size, ruleOptions);
  }
  return current;
}

/**
 * Cria um mock minimalista de contexto WebGL2 para validar contratos da classe WebGLAutomatonEngine.
 */
function createMockWebGL2Env() {
  let idSeq = 1;
  const subImageCalls = [];
  const fboAttachments = new Map();
  let boundFbo = null;
  let boundTex = null;
  const texturesData = new Map();

  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    MAX_TEXTURE_SIZE: 0x0d33,
    UNPACK_FLIP_Y_WEBGL: 0x9240,
    UNPACK_ALIGNMENT: 0x0cf5,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    NEAREST: 0x2600,
    CLAMP_TO_EDGE: 0x812f,
    RGBA8: 0x8058,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    FRAMEBUFFER: 0x8d40,
    COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    COLOR_BUFFER_BIT: 0x4000,
    TRIANGLES: 0x0004,

    getParameter(param) {
      if (param === this.MAX_TEXTURE_SIZE) return 4096;
      return 0;
    },
    pixelStorei() {},
    createShader(type) {
      return { id: idSeq++, type };
    },
    shaderSource() {},
    compileShader() {},
    getShaderParameter() {
      return true;
    },
    getShaderInfoLog() {
      return '';
    },
    deleteShader() {},
    createProgram() {
      return { id: idSeq++ };
    },
    attachShader() {},
    linkProgram() {},
    getProgramParameter() {
      return true;
    },
    getProgramInfoLog() {
      return '';
    },
    deleteProgram() {},
    getUniformLocation(program, name) {
      return { programId: program.id, name };
    },
    createVertexArray() {
      return { id: idSeq++ };
    },
    bindVertexArray() {},
    deleteVertexArray() {},
    createTexture() {
      const tex = { id: idSeq++ };
      texturesData.set(tex.id, { width: 0, height: 0, pixels: null });
      return tex;
    },
    bindTexture(target, tex) {
      boundTex = tex;
    },
    texParameteri() {},
    texImage2D(target, level, internalFormat, width, height) {
      if (boundTex) {
        texturesData.set(boundTex.id, {
          width,
          height,
          pixels: new Uint8Array(width * height * 4),
        });
      }
    },
    texSubImage2D(target, level, x, y, w, h, format, type, data) {
      subImageCalls.push({ x, y, w, h, r: data[0] });
      if (boundTex) {
        const entry = texturesData.get(boundTex.id);
        if (entry && entry.pixels) {
          for (let py = 0; py < h; py++) {
            for (let px = 0; px < w; px++) {
              const dstIdx = ((y + py) * entry.width + (x + px)) * 4;
              const srcIdx = (py * w + px) * 4;
              entry.pixels.set(data.subarray(srcIdx, srcIdx + 4), dstIdx);
            }
          }
        }
      }
    },
    deleteTexture(tex) {
      texturesData.delete(tex.id);
    },
    createFramebuffer() {
      return { id: idSeq++ };
    },
    bindFramebuffer(target, fbo) {
      boundFbo = fbo;
    },
    framebufferTexture2D(target, attachment, textarget, tex) {
      if (boundFbo) {
        fboAttachments.set(boundFbo.id, tex);
      }
    },
    checkFramebufferStatus() {
      return this.FRAMEBUFFER_COMPLETE;
    },
    deleteFramebuffer(fbo) {
      fboAttachments.delete(fbo.id);
    },
    viewport() {},
    clearColor() {},
    clear() {
      if (boundFbo) {
        const tex = fboAttachments.get(boundFbo.id);
        const entry = tex ? texturesData.get(tex.id) : null;
        if (entry && entry.pixels) {
          entry.pixels.fill(0);
        }
      }
    },
    useProgram() {},
    activeTexture() {},
    uniform1i() {},
    uniform1f() {},
    uniform2f() {},
    drawArrays() {},
    readPixels(x, y, width, height, format, type, out) {
      if (boundFbo) {
        const tex = fboAttachments.get(boundFbo.id);
        const entry = tex ? texturesData.get(tex.id) : null;
        if (entry && entry.pixels) {
          for (let py = 0; py < height; py++) {
            for (let px = 0; px < width; px++) {
              const srcIdx = ((y + py) * entry.width + (x + px)) * 4;
              const dstIdx = (py * width + px) * 4;
              out.set(entry.pixels.subarray(srcIdx, srcIdx + 4), dstIdx);
            }
          }
        }
      }
    },
  };

  const canvas = {
    width: 0,
    height: 0,
    clientWidth: 400,
    clientHeight: 300,
    getContext(kind) {
      return kind === 'webgl2' ? gl : null;
    },
  };

  return { canvas, gl, subImageCalls };
}

test('RULE_PRESETS inclui Game of Life e variantes requeridas válidas', () => {
  assert.equal(RULE_PRESETS[0].rule, 'B3/S23');
  const expectedRules = ['B3/S23', 'B36/S23', 'B2/S', 'B3678/S34678', 'B1357/S1357'];
  for (const rule of expectedRules) {
    assert.ok(
      RULE_PRESETS.some((preset) => preset.rule === rule),
      `Esperado preset com regra ${rule}`,
    );
  }
  for (const preset of RULE_PRESETS) {
    const parsed = parseRule(preset.rule);
    assert.equal(parsed.valid, true);
    assert.equal(parsed.normalized, preset.rule);
  }
});

test('parseRule interpreta regras válidas e rejeita entradas inválidas', () => {
  const life = parseRule('B3/S23');
  assert.deepEqual(life, {
    valid: true,
    normalized: 'B3/S23',
    birthMask: 1 << 3,
    surviveMask: (1 << 2) | (1 << 3),
  });

  const highLife = parseRule('  b36/s23  ');
  assert.deepEqual(highLife, {
    valid: true,
    normalized: 'B36/S23',
    birthMask: (1 << 3) | (1 << 6),
    surviveMask: (1 << 2) | (1 << 3),
  });

  const seeds = parseRule('b2/s');
  assert.deepEqual(seeds, {
    valid: true,
    normalized: 'B2/S',
    birthMask: 1 << 2,
    surviveMask: 0,
  });

  const deduped = parseRule('b332/s322');
  assert.deepEqual(deduped, {
    valid: true,
    normalized: 'B23/S23',
    birthMask: (1 << 2) | (1 << 3),
    surviveMask: (1 << 2) | (1 << 3),
  });

  const invalidInputs = [
    '',
    '   ',
    'invalid',
    'B9/S23',
    'B3/S9',
    '3/23',
    'B3S23',
    'B3/S23/1',
    'B 3/S23',
    null,
    undefined,
    42,
  ];
  for (const input of invalidInputs) {
    const res = parseRule(input);
    assert.equal(res.valid, false, `Entrada deveria falhar: ${String(input)}`);
    assert.equal(typeof res.error, 'string');
    assert.ok(res.error.length > 0);
  }
});

test('PATTERN_PRESETS possui todos os presets obrigatórios com integridade de coordenadas', () => {
  const requiredSpecs = new Map([
    ['gosper_glider_gun', { width: 36, height: 9 }],
    ['glider', { width: 3, height: 3 }],
    ['pulsar', { width: 13, height: 13 }],
    ['lwss', { width: 5, height: 4 }],
    ['r_pentomino', { width: 3, height: 3, exactCount: 5 }],
    ['block', { width: 2, height: 2 }],
    ['blinker', { width: 3, height: 1 }],
    ['beehive', { width: 4, height: 3 }],
  ]);

  for (const [id, spec] of requiredSpecs) {
    const preset = getPresetById(id);
    assert.ok(preset, `Preset obrigatório ausente: ${id}`);
    assert.equal(preset.width, spec.width, `Largura incorreta em ${id}`);
    assert.equal(preset.height, spec.height, `Altura incorreta em ${id}`);
    if (spec.exactCount !== undefined) {
      assert.equal(preset.cells.length, spec.exactCount);
    }
  }

  for (const preset of PATTERN_PRESETS) {
    assert.ok(preset.width > 0);
    assert.ok(preset.height > 0);
    assert.ok(preset.cells.length > 0);

    const unique = new Set();
    for (const [x, y] of preset.cells) {
      assert.ok(Number.isInteger(x) && Number.isInteger(y));
      assert.ok(x >= 0 && x < preset.width, `x fora dos limites em ${preset.id}: ${x}`);
      assert.ok(y >= 0 && y < preset.height, `y fora dos limites em ${preset.id}: ${y}`);
      const key = `${x},${y}`;
      assert.equal(unique.has(key), false, `Coordenada duplicada em ${preset.id}: ${key}`);
      unique.add(key);
    }
  }

  assert.equal(getPresetById('inexistente'), null);
});

test('Física Game of Life: block permanece estático e beehive também', () => {
  const life = parseRule('B3/S23');
  const size = 8;

  for (const id of ['block', 'beehive']) {
    const preset = getPresetById(id);
    const grid = createGrid(size);
    const placed = preset.cells.map(([x, y]) => [x + 2, y + 2]);
    setCells(grid, size, placed, 1);

    const after1 = runSteps(grid, size, 1, life);
    const after10 = runSteps(grid, size, 10, life);
    assert.deepEqual(after1, grid, `${id} mudou após 1 geração`);
    assert.deepEqual(after10, grid, `${id} mudou após 10 gerações`);
  }
});

test('Física Game of Life: blinker oscila com período exato 2', () => {
  const life = parseRule('B3/S23');
  const size = 9;
  const blinker = getPresetById('blinker');
  const grid0 = createGrid(size);
  setCells(
    grid0,
    size,
    blinker.cells.map(([x, y]) => [x + 3, y + 4]),
    1,
  );

  const grid1 = stepGrid(grid0, size, life);
  const grid2 = stepGrid(grid1, size, life);
  const grid3 = stepGrid(grid2, size, life);

  assert.notDeepEqual(grid1, grid0);
  assert.deepEqual(extractAliveCells(grid1, size), [
    [4, 3],
    [4, 4],
    [4, 5],
  ]);
  assert.deepEqual(grid2, grid0);
  assert.deepEqual(grid3, grid1);
});

test('Física Game of Life: pulsar oscila com período exato 3', () => {
  const life = parseRule('B3/S23');
  const size = 21;
  const pulsar = getPresetById('pulsar');
  const grid0 = createGrid(size);
  setCells(
    grid0,
    size,
    pulsar.cells.map(([x, y]) => [x + 4, y + 4]),
    1,
  );

  assert.equal(countAlive(grid0), 48);

  const grid1 = stepGrid(grid0, size, life);
  const grid2 = stepGrid(grid1, size, life);
  const grid3 = stepGrid(grid2, size, life);
  const grid6 = runSteps(grid3, size, 3, life);

  assert.notDeepEqual(grid1, grid0);
  assert.notDeepEqual(grid2, grid0);
  assert.notDeepEqual(grid2, grid1);
  assert.deepEqual(grid3, grid0);
  assert.deepEqual(grid6, grid0);
});

test('Física Game of Life: glider desloca (+1, +1) a cada 4 gerações e lwss desloca (+2, 0)', () => {
  const life = parseRule('B3/S23');
  const size = 20;

  const glider = getPresetById('glider');
  const g0 = createGrid(size);
  const gStart = glider.cells.map(([x, y]) => [x + 2, y + 2]);
  setCells(g0, size, gStart, 1);

  const g4 = runSteps(g0, size, 4, life);
  const g8 = runSteps(g4, size, 4, life);

  assert.deepEqual(
    extractAliveCells(g4, size).sort((a, b) => a[1] - b[1] || a[0] - b[0]),
    gStart.map(([x, y]) => [x + 1, y + 1]),
  );
  assert.deepEqual(
    extractAliveCells(g8, size).sort((a, b) => a[1] - b[1] || a[0] - b[0]),
    gStart.map(([x, y]) => [x + 2, y + 2]),
  );

  const lwss = getPresetById('lwss');
  const l0 = createGrid(size);
  const lStart = lwss.cells.map(([x, y]) => [x + 2, y + 6]);
  setCells(l0, size, lStart, 1);

  const l4 = runSteps(l0, size, 4, life);
  assert.deepEqual(
    extractAliveCells(l4, size).sort((a, b) => a[1] - b[1] || a[0] - b[0]),
    lStart.map(([x, y]) => [x + 2, y]),
  );
});

test('Física Game of Life: gosper_glider_gun em 64x64 emite glider após 30 gerações', () => {
  const life = parseRule('B3/S23');
  const size = 64;
  const gun = getPresetById('gosper_glider_gun');
  const grid0 = createGrid(size);
  setCells(
    grid0,
    size,
    gun.cells.map(([x, y]) => [x + 2, y + 2]),
    1,
  );

  const initialCount = countAlive(grid0);
  assert.equal(initialCount, 36);

  const grid30 = runSteps(grid0, size, 30, { ...life, wrapMode: 'fixed' });
  const count30 = countAlive(grid30);
  assert.ok(count30 > initialCount, `Esperado > ${initialCount} células após 30 gens, obteve ${count30}`);
  assert.equal(count30, 41);

  const grid60 = runSteps(grid30, size, 30, { ...life, wrapMode: 'fixed' });
  assert.equal(countAlive(grid60), 46);
});

test('Fronteira toroidal faz wrap do glider e fronteira fixa impede o wrap', () => {
  const life = parseRule('B3/S23');
  const size = 10;
  const glider = getPresetById('glider');

  const initial = createGrid(size);
  setCells(
    initial,
    size,
    glider.cells.map(([x, y]) => [x + 6, y + 6]),
    1,
  );

  // Após 16 gerações (+4, +4): em modo toroidal 10x10 o glider atravessa a borda e reaparece no topo/esquerda
  const toroidal16 = runSteps(initial, size, 16, { ...life, wrapMode: 'toroidal' });
  assert.equal(countAlive(toroidal16), 5);
  assert.deepEqual(extractAliveCells(toroidal16, size), [
    [1, 0],
    [2, 1],
    [0, 2],
    [1, 2],
    [2, 2],
  ]);

  // Em modo fixo, o glider colide com o canto inferior direito e estabiliza em bloco 2x2 sem atravessar para x=0 ou y=0
  const fixed16 = runSteps(initial, size, 16, { ...life, wrapMode: 'fixed' });
  assert.equal(countAlive(fixed16), 4);
  assert.deepEqual(extractAliveCells(fixed16, size), [
    [8, 8],
    [9, 8],
    [8, 9],
    [9, 9],
  ]);
});

test('Shaders exportados respeitam versão WebGL2 GLSL ES 3.00 e uniforms esperados', () => {
  assert.match(FULLSCREEN_VERTEX_SHADER, /^#version 300 es/);
  assert.match(FULLSCREEN_VERTEX_SHADER, /gl_VertexID/);

  assert.match(SIMULATION_FRAGMENT_SHADER, /^#version 300 es/);
  for (const uniform of ['u_state', 'u_gridSize', 'u_wrapMode', 'u_birthMask', 'u_surviveMask', 'u_trailDecay']) {
    assert.ok(SIMULATION_FRAGMENT_SHADER.includes(uniform), `Uniform ausente em sim shader: ${uniform}`);
  }

  assert.match(RENDER_FRAGMENT_SHADER, /^#version 300 es/);
  for (const uniform of [
    'u_state',
    'u_resolution',
    'u_gridSize',
    'u_center',
    'u_cellSize',
    'u_showTrail',
    'u_showGrid',
    'u_invertColors',
  ]) {
    assert.ok(RENDER_FRAGMENT_SHADER.includes(uniform), `Uniform ausente em render shader: ${uniform}`);
  }
});

test('WebGLAutomatonEngine valida WebGL2 ausente e gerencia estado/FBO/regras', () => {
  assert.throws(
    () => new WebGLAutomatonEngine({ getContext: () => null }),
    /WebGL2 não está disponível/,
  );

  const { canvas, subImageCalls } = createMockWebGL2Env();
  const engine = new WebGLAutomatonEngine(canvas, { gridSize: 16 });

  assert.equal(engine.gridSize, 16);
  assert.equal(engine.generation, 0);
  assert.equal(engine.rule, 'B3/S23');
  assert.equal(engine.wrapMode, 'toroidal');

  const invalidRes = engine.setRule('regra_invalida');
  assert.equal(invalidRes.valid, false);
  assert.equal(engine.rule, 'B3/S23');

  const validRes = engine.setRule('b36/s23');
  assert.equal(validRes.valid, true);
  assert.equal(engine.rule, 'B36/S23');

  const block = getPresetById('block');
  engine.stampPreset(block, 0, 0); // em toroidal 16x16: offset (1,1) -> (-1..0, -1..0) -> (15..0, 15..0)
  assert.equal(engine.countAliveCells(), 4);
  assert.equal(engine.isCellAlive(0, 0), true);
  assert.equal(engine.isCellAlive(5, 5), false);
  assert.equal(engine.isCellAlive(-1, 0), false);
  assert.equal(engine.isCellAlive(16, 0), false);
  assert.deepEqual(
    subImageCalls.map((c) => [c.x, c.y]),
    [
      [15, 15],
      [0, 15],
      [15, 0],
      [0, 0],
    ],
  );

  engine.clear();
  assert.equal(engine.countAliveCells(), 0);

  engine.setWrapMode('fixed');
  assert.equal(engine.wrapMode, 'fixed');
  subImageCalls.length = 0;
  engine.stampPreset(block, 0, 0); // em fixed: (-1,-1), (0,-1), (-1,0) são clipados; apenas (0,0) sobrevive
  assert.equal(engine.countAliveCells(), 1);
  assert.deepEqual(
    subImageCalls.map((c) => [c.x, c.y]),
    [[0, 0]],
  );

  engine.step(5);
  assert.equal(engine.generation, 5);

  engine.render({ centerX: 8, centerY: 8, pixelsPerCell: 10 }, { showGrid: true, showTrail: true });
  assert.equal(canvas.width, 400);
  assert.equal(canvas.height, 300);

  engine.resizeGrid(8);
  assert.equal(engine.gridSize, 8);
  assert.equal(engine.generation, 0);
  assert.equal(engine.countAliveCells(), 0);

  engine.dispose();
  assert.throws(() => engine.step(1), /dispose/);
});
