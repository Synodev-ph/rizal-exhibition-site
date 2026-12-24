// WebGL 2.5D viewer for the "Step inside" mode of Eye Spy. The cell photograph
// is drawn on a subdivided plane displaced by a depth map, viewed through a
// perspective camera. Dragging nudges the camera and look target so the wall,
// Rizal, table and floor slide against each other with real parallax.

const WORLD_W = 1.5;
const WORLD_H = 1.0;
const DEPTH_SCALE = 0.2;
const FOV = (38 * Math.PI) / 180;
const VISIBLE_H = 1.0;
const BASE_ZOOM = 1.2;
// In tall portrait canvases (mobile fullscreen) cover the full viewport height
// with the photo (0.9 world units of a 1.0-tall photo adds a small overscan for
// vertical look) and rely on horizontal look-around to pan across the room.
const PORTRAIT_VISIBLE_HEIGHT = 0.9;
const MARGIN = 0.1;
const FRAME_X = -0.04;
const COLS = 150;
const ROWS = 100;
const SCENE_W = 1440;
const SCENE_H = 960;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smoothstep = (edge0, edge1, value) => {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
const mirrorUv = (value) => (value < 0 ? -value : value > 1 ? 2 - value : value);

// Lift the foreground off the back wall while keeping distant surfaces flat.
function shapeDepth(value) {
  const d = clamp((value - 0.06) / 0.9, 0, 1);
  return d * d * (3 - 2 * d);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

function mat4Perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len;
  zy /= len;
  zz /= len;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len;
  xy /= len;
  xz /= len;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      out[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

export class WalkScene {
  constructor({ canvas, photoUrl, depthUrl, reducedMotion = false, onFrame = null }) {
    this.canvas = canvas;
    this.photoUrl = photoUrl;
    this.depthUrl = depthUrl;
    this.reducedMotion = reducedMotion;
    this.onFrame = onFrame;

    this.gl = null;
    this.program = null;
    this.vp = null;
    this.width = 1;
    this.height = 1;
    this.fitScale = 1;
    this.look = { x: 0, y: 0 };
    this.targetLook = { x: 0, y: 0 };
    this.raf = null;
    this.destroyed = false;
    this.tick = this.tick.bind(this);
  }

  async load() {
    const attrs = { antialias: true, alpha: false, powerPreference: "high-performance" };
    const gl = this.canvas.getContext("webgl", attrs) || this.canvas.getContext("experimental-webgl", attrs);
    if (!gl) throw new Error("WebGL is unavailable");
    this.gl = gl;

    const [photo, depthImage] = await Promise.all([loadImage(this.photoUrl), loadImage(this.depthUrl)]);
    this.readDepth(depthImage);
    this.initGL(photo);
    this.resize();
    this.resetView(true);
  }

  readDepth(image) {
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth || image.width;
    canvas.height = image.naturalHeight || image.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("2D canvas is unavailable");
    ctx.drawImage(image, 0, 0);
    this.depthWidth = canvas.width;
    this.depthHeight = canvas.height;
    this.depthData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  }

  depthAt(u, v) {
    const cu = clamp(u, 0, 1);
    const cv = clamp(v, 0, 1);
    const x = cu * (this.depthWidth - 1);
    const y = cv * (this.depthHeight - 1);
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(this.depthWidth - 1, x0 + 1);
    const y1 = Math.min(this.depthHeight - 1, y0 + 1);
    const fx = x - x0;
    const fy = y - y0;
    const data = this.depthData;
    const w = this.depthWidth;
    const at = (px, py) => data[(py * w + px) * 4] / 255;
    const top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx;
    const bottom = at(x0, y1) * (1 - fx) + at(x1, y1) * fx;
    return shapeDepth(top * (1 - fy) + bottom * fy);
  }

  buildMesh() {
    const vertices = [];
    const uvs = [];
    const indices = [];
    const span = 1 + MARGIN * 2;
    for (let j = 0; j <= ROWS; j += 1) {
      const v = -MARGIN + (j / ROWS) * span;
      for (let i = 0; i <= COLS; i += 1) {
        const u = -MARGIN + (i / COLS) * span;
        const x = (u - 0.5) * WORLD_W;
        const y = (0.5 - v) * WORLD_H;
        // In the overscan margin mirror the photo/depth and taper the
        // displacement back to the background plane so the edge never draws
        // as a stretched or protruding slab.
        const outside = Math.max(
          Math.max(-u, u - 1),
          Math.max(-v, v - 1),
          0,
        );
        const taper = 1 - smoothstep(0, MARGIN, outside);
        const z = this.depthAt(mirrorUv(u), mirrorUv(v)) * taper * DEPTH_SCALE;
        vertices.push(x, y, z);
        uvs.push(u, v);
      }
    }
    for (let j = 0; j < ROWS; j += 1) {
      for (let i = 0; i < COLS; i += 1) {
        const a = j * (COLS + 1) + i;
        const b = a + 1;
        const c = a + COLS + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    return {
      vertices: new Float32Array(vertices),
      uvs: new Float32Array(uvs),
      indices: new Uint16Array(indices),
    };
  }

  initGL(photo) {
    const gl = this.gl;
    const vertexSource = `
      attribute vec3 aPos;
      attribute vec2 aUV;
      uniform mat4 uVP;
      uniform float uFit;
      varying vec2 vUV;
      void main() {
        vUV = aUV;
        gl_Position = uVP * vec4(aPos.x, aPos.y, aPos.z * uFit, 1.0);
      }
    `;
    const fragmentSource = `
      precision mediump float;
      uniform sampler2D uTex;
      uniform float uMargin;
      varying vec2 vUV;
      vec2 mirrorUv(vec2 uv) {
        return vec2(
          uv.x < 0.0 ? -uv.x : (uv.x > 1.0 ? 2.0 - uv.x : uv.x),
          uv.y < 0.0 ? -uv.y : (uv.y > 1.0 ? 2.0 - uv.y : uv.y)
        );
      }
      void main() {
        vec2 uv = mirrorUv(vUV);
        vec3 color = texture2D(uTex, uv).rgb;
        vec2 outside = max(vec2(0.0) - vUV, vUV - vec2(1.0));
        float edge = max(outside.x, outside.y);
        float fade = 1.0 - smoothstep(0.0, uMargin, edge);
        vec3 shadow = vec3(0.06, 0.057, 0.052);
        gl_FragColor = vec4(mix(shadow, color, fade), 1.0);
      }
    `;
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("Could not create shader");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(shader) || "shader compile error";
        gl.deleteShader(shader);
        throw new Error(log);
      }
      return shader;
    };
    const program = gl.createProgram();
    if (!program) throw new Error("Could not create program");
    const vs = compile(gl.VERTEX_SHADER, vertexSource);
    const fs = compile(gl.FRAGMENT_SHADER, fragmentSource);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "program link error");
    }
    this.program = program;
    this.aPos = gl.getAttribLocation(program, "aPos");
    this.aUV = gl.getAttribLocation(program, "aUV");
    this.uVP = gl.getUniformLocation(program, "uVP");
    this.uTex = gl.getUniformLocation(program, "uTex");
    this.uMargin = gl.getUniformLocation(program, "uMargin");
    this.uFit = gl.getUniformLocation(program, "uFit");

    const mesh = this.buildMesh();
    this.indexCount = mesh.indices.length;
    this.posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
    this.uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.uvs, gl.STATIC_DRAW);
    this.idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.texture = texture;
  }

  // ---------- camera ----------

  updateCamera() {
    const aspect = this.width / Math.max(1, this.height);
    const designHeight = VISIBLE_H / BASE_ZOOM;
    const designWidth = designHeight * (WORLD_W / WORLD_H);
    // Fit the whole photo width in landscape; in tall portrait canvases
    // (mobile fullscreen) zoom in so the photo covers the full viewport height
    // (with a little overscan) and let look-around pan horizontally.
    const fitHeight = designWidth / aspect;
    const visibleHeight = aspect < 1
      ? Math.min(fitHeight, PORTRAIT_VISIBLE_HEIGHT)
      : fitHeight;
    const visibleWidth = visibleHeight * aspect;
    const fitScale = visibleHeight / designHeight;
    // Portrait fullscreen frames the table and Rizal a little right of centre.
    const baseX = aspect < 1 ? 0.03 : FRAME_X;
    const maxTargetX = Math.max(
      0.18,
      WORLD_W / 2 + 0.04 - visibleWidth / 2 + (aspect < 1 ? Math.abs(baseX) : 0),
    );
    const targetYRange = 0.1 * fitScale;
    this.fitScale = fitScale;
    this.frameX = baseX;
    this.maxTargetX = maxTargetX;
    this.targetYRange = targetYRange;
    const dist = (visibleHeight / 2) / Math.tan(FOV / 2);
    const lx = this.look.x;
    const ly = this.look.y;
    // Small standing-point shift plus a bounded look target: enough parallax
    // to feel inside the room while the framing and faded margin keep the
    // photo edges out of the way.
    const eye = [baseX + lx * 0.065 * fitScale, -ly * 0.045 * fitScale, dist];
    const target = [baseX + lx * maxTargetX, -ly * targetYRange, 0];
    this.eye = eye;
    const view = mat4LookAt(eye, target, [0, 1, 0]);
    const projection = mat4Perspective(FOV, aspect, 0.05, 20);
    this.vp = mat4Multiply(projection, view);
  }

  // Look offset that brings a scene coordinate to the middle of the view.
  lookForScene(sx, sy) {
    if (!this.vp) return { x: 0, y: 0 };
    const u = clamp(sx / SCENE_W, 0, 1);
    const v = clamp(sy / SCENE_H, 0, 1);
    const wx = (u - 0.5) * WORLD_W;
    const wy = (0.5 - v) * WORLD_H;
    const maxX = this.maxTargetX || 0.18;
    const rangeY = this.targetYRange || 0.1;
    return {
      x: clamp((wx - (this.frameX ?? FRAME_X)) / maxX, -1, 1),
      y: clamp(-wy / rangeY, -1, 1),
    };
  }

  setLookTarget(x, y) {
    const nx = clamp(x, -1, 1);
    const ny = clamp(y, -1, 1);
    if (nx === this.targetLook.x && ny === this.targetLook.y) return;
    this.targetLook.x = nx;
    this.targetLook.y = ny;
    if (this.reducedMotion) {
      this.look.x = nx;
      this.look.y = ny;
      this.updateCamera();
      this.render();
      this.onFrame?.();
      return;
    }
    this.ensureLoop();
  }

  getLookTarget() {
    return { x: this.targetLook.x, y: this.targetLook.y };
  }

  resetView(immediate = false) {
    this.targetLook.x = 0;
    this.targetLook.y = 0;
    if (immediate || this.reducedMotion) {
      this.look.x = 0;
      this.look.y = 0;
      this.updateCamera();
      this.render();
      this.onFrame?.();
      return;
    }
    this.ensureLoop();
  }

  ensureLoop() {
    if (this.raf !== null || this.destroyed) return;
    this.raf = requestAnimationFrame(this.tick);
  }

  tick() {
    this.raf = null;
    if (this.destroyed) return;
    const ease = 0.16;
    const dx = this.targetLook.x - this.look.x;
    const dy = this.targetLook.y - this.look.y;
    this.look.x += dx * ease;
    this.look.y += dy * ease;
    if (Math.abs(this.targetLook.x - this.look.x) < 0.0006) this.look.x = this.targetLook.x;
    if (Math.abs(this.targetLook.y - this.look.y) < 0.0006) this.look.y = this.targetLook.y;
    this.updateCamera();
    this.render();
    this.onFrame?.();
    if (this.look.x !== this.targetLook.x || this.look.y !== this.targetLook.y) {
      this.ensureLoop();
    }
  }

  // ---------- sizing and drawing ----------

  resize() {
    if (!this.gl) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    const cssW = Math.round(rect.width);
    const cssH = Math.round(rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    this.width = cssW;
    this.height = cssH;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
    this.updateCamera();
    this.render();
    this.onFrame?.();
  }

  render() {
    const gl = this.gl;
    if (!gl || !this.vp || !this.program) return;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.082, 0.086, 0.086, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.uVP, false, this.vp);
    gl.uniform1f(this.uMargin, MARGIN);
    gl.uniform1f(this.uFit, this.fitScale || 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(this.uTex, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.enableVertexAttribArray(this.aPos);
    gl.vertexAttribPointer(this.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
    gl.enableVertexAttribArray(this.aUV);
    gl.vertexAttribPointer(this.aUV, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  // ---------- scene-coordinate projection ----------

  sceneToWorld(sx, sy) {
    const u = clamp(sx / SCENE_W, 0, 1);
    const v = clamp(sy / SCENE_H, 0, 1);
    return {
      x: (u - 0.5) * WORLD_W,
      y: (0.5 - v) * WORLD_H,
      z: this.depthAt(u, v) * DEPTH_SCALE * (this.fitScale || 1),
    };
  }

  projectWorld(x, y, z) {
    const m = this.vp;
    if (!m) return { x: 0, y: 0, visible: false };
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.0001) return { x: 0, y: 0, visible: false };
    const nx = cx / cw;
    const ny = cy / cw;
    return {
      x: (nx * 0.5 + 0.5) * this.width,
      y: (0.5 - ny * 0.5) * this.height,
      visible: true,
    };
  }

  projectScene(sx, sy) {
    const w = this.sceneToWorld(sx, sy);
    return this.projectWorld(w.x, w.y, w.z);
  }

  radiusPx(sx, sy, sceneRadius) {
    const w = this.sceneToWorld(sx, sy);
    const center = this.projectWorld(w.x, w.y, w.z);
    const offset = this.projectWorld(w.x + (sceneRadius / SCENE_W) * WORLD_W, w.y, w.z);
    if (!center.visible || !offset.visible) return 0;
    const r = Math.hypot(offset.x - center.x, offset.y - center.y);
    return Number.isFinite(r) ? r : 0;
  }

  destroy() {
    this.destroyed = true;
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    this.raf = null;
    const gl = this.gl;
    if (!gl) return;
    gl.deleteBuffer(this.posBuf);
    gl.deleteBuffer(this.uvBuf);
    gl.deleteBuffer(this.idxBuf);
    gl.deleteTexture(this.texture);
    gl.deleteProgram(this.program);
  }
}
