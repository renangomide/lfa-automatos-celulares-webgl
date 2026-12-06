import { parseRule } from './rules.js';
import {
  FULLSCREEN_VERTEX_SHADER,
  RENDER_FRAGMENT_SHADER,
  SIMULATION_FRAGMENT_SHADER,
} from './shaders.js';

const ALIVE_PIXEL = new Uint8Array([255, 255, 0, 255]);
const DEAD_PIXEL = new Uint8Array([0, 0, 0, 255]);

/**
 * Compila um shader WebGL2 e lança erro descritivo caso ocorra falha.
 * @param {WebGL2RenderingContext} gl
 * @param {number} type
 * @param {string} source
 * @param {string} label
 * @returns {WebGLShader}
 */
function compileShader(gl, type, source, label) {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error(`Não foi possível alocar o shader WebGL2 (${label}).`);
  }

  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'erro desconhecido de compilação';
    gl.deleteShader(shader);
    throw new Error(`Falha ao compilar shader (${label}): ${info}`);
  }

  return shader;
}

/**
 * Cria e vincula um programa WebGL2 a partir dos códigos-fonte vertex e fragment.
 * @param {WebGL2RenderingContext} gl
 * @param {string} vertexSource
 * @param {string} fragmentSource
 * @param {string} label
 * @returns {WebGLProgram}
 */
function createProgram(gl, vertexSource, fragmentSource, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertexSource, `${label}:vertex`);
  let fs = null;
  let program = null;

  try {
    fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource, `${label}:fragment`);
    program = gl.createProgram();
    if (!program) {
      throw new Error(`Não foi possível criar o programa WebGL2 (${label}).`);
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(program) || 'erro desconhecido de vinculação';
      gl.deleteProgram(program);
      throw new Error(`Falha ao vincular programa WebGL2 (${label}): ${info}`);
    }

    return program;
  } finally {
    gl.deleteShader(vs);
    if (fs) {
      gl.deleteShader(fs);
    }
  }
}

/**
 * Motor de simulação e renderização de autômatos celulares 2D em WebGL2 com ping-pong FBO.
 */
export class WebGLAutomatonEngine {
  #canvas;
  #gl;
  #simProgram;
  #renderProgram;
  #simUniforms;
  #renderUniforms;
  #vao;
  #textures = [null, null];
  #fbos = [null, null];
  #activeIndex = 0;
  #gridSize = 0;
  #generation = 0;
  #rule = '';
  #birthMask = 0;
  #surviveMask = 0;
  #wrapMode = 'toroidal';
  #trailDecay = 0.08;
  #readBuffer = null;
  #pixelBuffer = new Uint8Array(4);
  #disposed = false;

  /**
   * Inicializa o motor WebGL2 no canvas informado.
   *
   * @param {HTMLCanvasElement} canvas
   * @param {{ gridSize?: number, rule?: string, wrapMode?: 'toroidal' | 'fixed', trailDecay?: number }} [options]
   */
  constructor(canvas, options = {}) {
    const {
      gridSize = 256,
      rule = 'B3/S23',
      wrapMode = 'toroidal',
      trailDecay = 0.08,
    } = options;

    if (!canvas || typeof canvas.getContext !== 'function') {
      throw new Error('Elemento canvas inválido fornecido para o motor WebGL2.');
    }

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    });

    if (!gl) {
      throw new Error('WebGL2 não está disponível neste navegador ou dispositivo.');
    }

    const parsedRule = parseRule(rule);
    if (!parsedRule.valid) {
      throw new Error(parsedRule.error);
    }

    this.#canvas = canvas;
    this.#gl = gl;
    this.#rule = parsedRule.normalized;
    this.#birthMask = parsedRule.birthMask;
    this.#surviveMask = parsedRule.surviveMask;
    this.setWrapMode(wrapMode);
    this.#trailDecay = Number.isFinite(trailDecay) ? Math.max(0, trailDecay) : 0.08;

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    try {
      this.#simProgram = createProgram(
        gl,
        FULLSCREEN_VERTEX_SHADER,
        SIMULATION_FRAGMENT_SHADER,
        'simulation',
      );
      this.#renderProgram = createProgram(
        gl,
        FULLSCREEN_VERTEX_SHADER,
        RENDER_FRAGMENT_SHADER,
        'render',
      );
      this.#vao = gl.createVertexArray();
      if (!this.#vao) {
        throw new Error('Não foi possível criar o VertexArrayObject WebGL2.');
      }

      this.#simUniforms = {
        u_state: gl.getUniformLocation(this.#simProgram, 'u_state'),
        u_gridSize: gl.getUniformLocation(this.#simProgram, 'u_gridSize'),
        u_wrapMode: gl.getUniformLocation(this.#simProgram, 'u_wrapMode'),
        u_birthMask: gl.getUniformLocation(this.#simProgram, 'u_birthMask'),
        u_surviveMask: gl.getUniformLocation(this.#simProgram, 'u_surviveMask'),
        u_trailDecay: gl.getUniformLocation(this.#simProgram, 'u_trailDecay'),
      };

      this.#renderUniforms = {
        u_state: gl.getUniformLocation(this.#renderProgram, 'u_state'),
        u_resolution: gl.getUniformLocation(this.#renderProgram, 'u_resolution'),
        u_gridSize: gl.getUniformLocation(this.#renderProgram, 'u_gridSize'),
        u_center: gl.getUniformLocation(this.#renderProgram, 'u_center'),
        u_cellSize: gl.getUniformLocation(this.#renderProgram, 'u_cellSize'),
        u_showTrail: gl.getUniformLocation(this.#renderProgram, 'u_showTrail'),
        u_showGrid: gl.getUniformLocation(this.#renderProgram, 'u_showGrid'),
        u_invertColors: gl.getUniformLocation(this.#renderProgram, 'u_invertColors'),
      };

      this.resizeGrid(gridSize);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  /** @returns {number} */
  get gridSize() {
    return this.#gridSize;
  }

  /** @returns {number} */
  get generation() {
    return this.#generation;
  }

  /** @returns {string} */
  get rule() {
    return this.#rule;
  }

  /** @returns {'toroidal' | 'fixed'} */
  get wrapMode() {
    return this.#wrapMode;
  }

  /** @returns {number} */
  get birthMask() {
    return this.#birthMask;
  }

  /** @returns {number} */
  get surviveMask() {
    return this.#surviveMask;
  }

  /** @returns {number} */
  get trailDecay() {
    return this.#trailDecay;
  }

  /**
   * Recria as texturas RGBA8 e FBOs ping-pong para o novo tamanho e zera o estado.
   * @param {number} newSize
   */
  resizeGrid(newSize) {
    this.#assertNotDisposed();

    if (!Number.isInteger(newSize) || newSize <= 0) {
      throw new Error(`Tamanho de grade inválido: ${newSize}. Informe um inteiro positivo.`);
    }

    const gl = this.#gl;
    const maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if (typeof maxTexSize === 'number' && maxTexSize > 0 && newSize > maxTexSize) {
      throw new Error(`Tamanho de grade (${newSize}) excede o limite de textura WebGL2 (${maxTexSize}).`);
    }

    this.#destroyPingPongBuffers();

    const newTextures = [null, null];
    const newFbos = [null, null];

    try {
      for (let i = 0; i < 2; i++) {
        const tex = gl.createTexture();
        if (!tex) {
          throw new Error('Falha ao criar textura de estado WebGL2.');
        }
        newTextures[i] = tex;

        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA8,
          newSize,
          newSize,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          null,
        );

        const fbo = gl.createFramebuffer();
        if (!fbo) {
          throw new Error('Falha ao criar framebuffer WebGL2.');
        }
        newFbos[i] = fbo;

        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

        const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
        if (status !== gl.FRAMEBUFFER_COMPLETE) {
          throw new Error(`Framebuffer WebGL2 incompleto (status 0x${status.toString(16)}).`);
        }
      }
    } catch (error) {
      for (let i = 0; i < 2; i++) {
        if (newFbos[i]) gl.deleteFramebuffer(newFbos[i]);
        if (newTextures[i]) gl.deleteTexture(newTextures[i]);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      throw error;
    }

    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.#textures = newTextures;
    this.#fbos = newFbos;
    this.#gridSize = newSize;
    this.#activeIndex = 0;
    this.#readBuffer = new Uint8Array(newSize * newSize * 4);
    this.clear();
  }

  /**
   * Atualiza a regra Life-like. Em caso de erro, mantém a regra anterior intacta.
   * @param {string} ruleStr
   * @returns {{ valid: true, normalized: string, birthMask: number, surviveMask: number } | { valid: false, error: string }}
   */
  setRule(ruleStr) {
    const parsed = parseRule(ruleStr);
    if (parsed.valid) {
      this.#rule = parsed.normalized;
      this.#birthMask = parsed.birthMask;
      this.#surviveMask = parsed.surviveMask;
    }
    return parsed;
  }

  /**
   * Define o modo de contorno da simulação.
   * @param {'toroidal' | 'fixed'} mode
   */
  setWrapMode(mode) {
    if (mode !== 'toroidal' && mode !== 'fixed') {
      throw new Error(`Modo de contorno inválido: "${mode}". Use "toroidal" ou "fixed".`);
    }
    this.#wrapMode = mode;
  }

  /**
   * Zera ambas as texturas ping-pong e reinicia a geração para 0.
   */
  clear() {
    this.#assertNotDisposed();
    const gl = this.#gl;
    this.#clearFbo(0);
    this.#clearFbo(1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.#generation = 0;
  }

  /**
   * Preenche a grade aleatoriamente conforme a densidade [0..1], limpa o buffer auxiliar e zera a geração.
   * @param {number} [density=0.25]
   */
  randomize(density = 0.25) {
    this.#assertNotDisposed();
    const clampedDensity = Math.max(0, Math.min(1, Number(density) || 0));
    const size = this.#gridSize;
    const totalPixels = size * size;
    const data = new Uint8Array(totalPixels * 4);

    for (let i = 0; i < totalPixels; i++) {
      const offset = i * 4;
      const alive = Math.random() < clampedDensity ? 255 : 0;
      data[offset] = alive;
      data[offset + 1] = alive;
      data[offset + 2] = 0;
      data[offset + 3] = 255;
    }

    const gl = this.#gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#textures[this.#activeIndex]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.bindTexture(gl.TEXTURE_2D, null);

    this.#clearFbo(1 - this.#activeIndex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.#generation = 0;
  }

  /**
   * Atualiza células específicas `[x, y]` na textura ativa via texSubImage2D.
   * Coordenadas fora de `[0, gridSize - 1]` são ignoradas.
   *
   * @param {Iterable<[number, number]>} cells
   * @param {boolean} [alive=true]
   */
  setCells(cells, alive = true) {
    this.#assertNotDisposed();
    const gl = this.#gl;
    const size = this.#gridSize;
    const pixel = alive ? ALIVE_PIXEL : DEAD_PIXEL;

    gl.bindTexture(gl.TEXTURE_2D, this.#textures[this.#activeIndex]);
    for (const pair of cells) {
      if (!pair || pair.length < 2) continue;
      const x = Math.floor(pair[0]);
      const y = Math.floor(pair[1]);
      if (Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x < size && y >= 0 && y < size) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /**
   * Carimba um preset centralizado em `(centerX, centerY)` respeitando o modo de contorno ativo.
   *
   * @param {{ width: number, height: number, cells: Array<[number, number]> }} preset
   * @param {number} centerX
   * @param {number} centerY
   */
  stampPreset(preset, centerX, centerY) {
    this.#assertNotDisposed();
    if (!preset || !Array.isArray(preset.cells)) {
      return;
    }

    const size = this.#gridSize;
    const startX = Math.floor(centerX) - Math.floor((preset.width ?? 0) / 2);
    const startY = Math.floor(centerY) - Math.floor((preset.height ?? 0) / 2);
    const toroidal = this.#wrapMode === 'toroidal';
    const mapped = [];

    for (const [cx, cy] of preset.cells) {
      let x = startX + cx;
      let y = startY + cy;

      if (toroidal) {
        x = ((x % size) + size) % size;
        y = ((y % size) + size) % size;
        mapped.push([x, y]);
      } else if (x >= 0 && x < size && y >= 0 && y < size) {
        mapped.push([x, y]);
      }
    }

    if (mapped.length > 0) {
      this.setCells(mapped, true);
    }
  }

  /**
   * Avança a simulação em `count` gerações alternando os FBOs ping-pong.
   * @param {number} [count=1]
   */
  step(count = 1) {
    this.#assertNotDisposed();
    if (!Number.isInteger(count) || count <= 0) {
      return;
    }

    const gl = this.#gl;
    const size = this.#gridSize;
    const u = this.#simUniforms;

    gl.useProgram(this.#simProgram);
    gl.bindVertexArray(this.#vao);
    gl.viewport(0, 0, size, size);

    gl.uniform1i(u.u_state, 0);
    gl.uniform1i(u.u_gridSize, size);
    gl.uniform1i(u.u_wrapMode, this.#wrapMode === 'toroidal' ? 1 : 0);
    gl.uniform1i(u.u_birthMask, this.#birthMask);
    gl.uniform1i(u.u_surviveMask, this.#surviveMask);
    gl.uniform1f(u.u_trailDecay, this.#trailDecay);

    gl.activeTexture(gl.TEXTURE0);

    for (let i = 0; i < count; i++) {
      const src = this.#activeIndex;
      const dst = 1 - src;

      gl.bindTexture(gl.TEXTURE_2D, this.#textures[src]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.#fbos[dst]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      this.#activeIndex = dst;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindVertexArray(null);

    this.#generation += count;
  }

  /**
   * Renderiza a textura de estado atual no canvas de acordo com câmera e opções visuais.
   *
   * @param {{ centerX?: number, centerY?: number, pixelsPerCell?: number }} [cameraState={}]
   * @param {{ showTrail?: boolean, showGrid?: boolean, invertColors?: boolean }} [visualOptions={}]
   */
  render(cameraState = {}, visualOptions = {}) {
    this.#assertNotDisposed();

    const gl = this.#gl;
    const dpr =
      typeof globalThis.devicePixelRatio === 'number' && globalThis.devicePixelRatio > 0
        ? globalThis.devicePixelRatio
        : 1;

    const cssWidth = this.#canvas.clientWidth;
    const cssHeight = this.#canvas.clientHeight;
    const width =
      cssWidth > 0 ? Math.max(1, Math.round(cssWidth * dpr)) : Math.max(1, this.#canvas.width || 800);
    const height =
      cssHeight > 0 ? Math.max(1, Math.round(cssHeight * dpr)) : Math.max(1, this.#canvas.height || 600);

    if (this.#canvas.width !== width) {
      this.#canvas.width = width;
    }
    if (this.#canvas.height !== height) {
      this.#canvas.height = height;
    }

    const cam = cameraState ?? {};
    const vis = visualOptions ?? {};

    const centerX = cam.centerX ?? cam.center?.[0] ?? cam.x ?? this.#gridSize * 0.5;
    const centerY = cam.centerY ?? cam.center?.[1] ?? cam.y ?? this.#gridSize * 0.5;
    const pixelsPerCell = cam.pixelsPerCell ?? cam.cellSize ?? 8;
    const cellSize = Math.max(0.001, pixelsPerCell * dpr);

    const { showTrail = false, showGrid = false, invertColors = false } = vis;
    const u = this.#renderUniforms;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.#renderProgram);
    gl.bindVertexArray(this.#vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#textures[this.#activeIndex]);

    gl.uniform1i(u.u_state, 0);
    gl.uniform2f(u.u_resolution, width, height);
    gl.uniform1i(u.u_gridSize, this.#gridSize);
    gl.uniform2f(u.u_center, centerX, centerY);
    gl.uniform1f(u.u_cellSize, cellSize);
    gl.uniform1i(u.u_showTrail, showTrail ? 1 : 0);
    gl.uniform1i(u.u_showGrid, showGrid ? 1 : 0);
    gl.uniform1i(u.u_invertColors, invertColors ? 1 : 0);

    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindVertexArray(null);
  }

  /**
   * Lê os pixels do framebuffer ativo e contabiliza as células vivas (canal R > 127).
   * @returns {number}
   */
  countAliveCells() {
    this.#assertNotDisposed();
    const gl = this.#gl;
    const size = this.#gridSize;
    const expectedLen = size * size * 4;

    if (!this.#readBuffer || this.#readBuffer.length !== expectedLen) {
      this.#readBuffer = new Uint8Array(expectedLen);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#fbos[this.#activeIndex]);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, this.#readBuffer);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    let count = 0;
    const buf = this.#readBuffer;
    for (let i = 0; i < expectedLen; i += 4) {
      if (buf[i] > 127) {
        count++;
      }
    }
    return count;
  }

  /**
   * Verifica se a célula em `(x, y)` está viva lendo o pixel correspondente no FBO ativo.
   * Retorna `false` para coordenadas fora de `[0, gridSize - 1]`.
   *
   * @param {number} x
   * @param {number} y
   * @returns {boolean}
   */
  isCellAlive(x, y) {
    this.#assertNotDisposed();
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    if (!Number.isFinite(cx) || !Number.isFinite(cy) || cx < 0 || cx >= this.#gridSize || cy < 0 || cy >= this.#gridSize) {
      return false;
    }

    const gl = this.#gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#fbos[this.#activeIndex]);
    gl.readPixels(cx, cy, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.#pixelBuffer);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    return this.#pixelBuffer[0] > 127;
  }

  /**
   * Libera todos os recursos WebGL2 alocados pelo motor.
   */
  dispose() {
    if (this.#disposed) return;

    const gl = this.#gl;
    if (gl) {
      this.#destroyPingPongBuffers();
      if (this.#simProgram) {
        gl.deleteProgram(this.#simProgram);
        this.#simProgram = null;
      }
      if (this.#renderProgram) {
        gl.deleteProgram(this.#renderProgram);
        this.#renderProgram = null;
      }
      if (this.#vao) {
        gl.deleteVertexArray(this.#vao);
        this.#vao = null;
      }
    }

    this.#readBuffer = null;
    this.#disposed = true;
  }

  /**
   * Limpa o FBO especificado para (0, 0, 0, 1).
   * @param {number} index
   */
  #clearFbo(index) {
    const gl = this.#gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#fbos[index]);
    gl.viewport(0, 0, this.#gridSize, this.#gridSize);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /**
   * Libera texturas e FBOs ping-pong atuais.
   */
  #destroyPingPongBuffers() {
    const gl = this.#gl;
    for (let i = 0; i < 2; i++) {
      if (this.#fbos[i]) {
        gl.deleteFramebuffer(this.#fbos[i]);
        this.#fbos[i] = null;
      }
      if (this.#textures[i]) {
        gl.deleteTexture(this.#textures[i]);
        this.#textures[i] = null;
      }
    }
  }

  /**
   * Garante que o motor não foi descartado antes de operar no contexto WebGL2.
   */
  #assertNotDisposed() {
    if (this.#disposed) {
      throw new Error('Operação inválida: o motor WebGLAutomatonEngine já foi descartado (dispose).');
    }
  }
}
