/**
 * Shaders WebGL2 (GLSL ES 3.00) para simulação ping-pong e renderização minimalista de alta precisão.
 *
 * Sistema de coordenadas:
 * - x em [0, gridSize - 1] da esquerda para a direita.
 * - y em [0, gridSize - 1] do topo para a base (sem UNPACK_FLIP_Y_WEBGL).
 */

/**
 * Vertex shader fullscreen baseado em gl_VertexID (triângulo único sem VBO).
 */
export const FULLSCREEN_VERTEX_SHADER = `#version 300 es
void main() {
  vec2 pos = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}
`;

/**
 * Fragment shader de simulação (vizinhança de Moore, bitmasks B/S, rastro em canal G).
 */
export const SIMULATION_FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D u_state;
uniform int u_gridSize;
uniform int u_wrapMode;
uniform int u_birthMask;
uniform int u_surviveMask;
uniform float u_trailDecay;

out vec4 fragColor;

void main() {
  ivec2 pos = ivec2(gl_FragCoord.xy);
  vec4 current = texelFetch(u_state, pos, 0);
  bool alive = current.r > 0.5;
  int count = 0;

  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      if (dx == 0 && dy == 0) {
        continue;
      }

      ivec2 neighborPos = pos + ivec2(dx, dy);
      if (u_wrapMode == 1) {
        neighborPos = (neighborPos + u_gridSize) % u_gridSize;
      } else if (
        neighborPos.x < 0 || neighborPos.x >= u_gridSize ||
        neighborPos.y < 0 || neighborPos.y >= u_gridSize
      ) {
        continue;
      }

      if (texelFetch(u_state, neighborPos, 0).r > 0.5) {
        count++;
      }
    }
  }

  int mask = alive ? u_surviveMask : u_birthMask;
  bool nextAlive = ((mask >> count) & 1) == 1;

  float nextState = nextAlive ? 1.0 : 0.0;
  float nextTrail = nextAlive ? 1.0 : max(0.0, current.g - u_trailDecay);

  fragColor = vec4(nextState, nextTrail, 0.0, 1.0);
}
`;

/**
 * Fragment shader de renderização (zoom/pan por câmera, alto contraste P&B, rastro e grade opcionais).
 */
export const RENDER_FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D u_state;
uniform vec2 u_resolution;
uniform int u_gridSize;
uniform vec2 u_center;
uniform float u_cellSize;
uniform int u_showTrail;
uniform int u_showGrid;
uniform int u_invertColors;

out vec4 fragColor;

void main() {
  vec2 screenPos = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y);
  vec2 cellCoord = u_center + (screenPos - 0.5 * u_resolution) / u_cellSize;
  ivec2 cell = ivec2(floor(cellCoord));

  bool inverted = u_invertColors == 1;

  if (cell.x < 0 || cell.x >= u_gridSize || cell.y < 0 || cell.y >= u_gridSize) {
    float gridLimit = float(u_gridSize);
    vec2 clamped = clamp(cellCoord, vec2(0.0), vec2(gridLimit));
    vec2 distPx = abs(cellCoord - clamped) * u_cellSize;
    float borderDist = max(distPx.x, distPx.y);

    vec3 marginColor = inverted ? vec3(0.91) : vec3(0.025);
    vec3 borderColor = inverted ? vec3(0.72) : vec3(0.22);
    vec3 outColor = (borderDist <= 1.25) ? borderColor : marginColor;

    fragColor = vec4(outColor, 1.0);
    return;
  }

  vec4 data = texelFetch(u_state, cell, 0);
  bool alive = data.r > 0.5;
  float trail = clamp(data.g, 0.0, 1.0);

  vec3 bgColor = inverted ? vec3(0.97) : vec3(0.05);
  vec3 aliveColor = inverted ? vec3(0.06) : vec3(0.96);
  vec3 trailPeakColor = inverted ? vec3(0.55) : vec3(0.40);

  vec3 color = bgColor;
  if (alive) {
    color = aliveColor;
  } else if (u_showTrail == 1 && trail > 0.001) {
    color = mix(bgColor, trailPeakColor, trail);
  }

  if (u_showGrid == 1 && u_cellSize >= 6.0) {
    vec2 f = fract(cellCoord);
    float lineThickness = 1.0 / u_cellSize;
    if (f.x < lineThickness || f.y < lineThickness) {
      vec3 gridLineColor = inverted ? vec3(0.84) : vec3(0.14);
      color = mix(color, gridLineColor, alive ? 0.30 : 0.85);
    }
  }

  fragColor = vec4(color, 1.0);
}
`;
