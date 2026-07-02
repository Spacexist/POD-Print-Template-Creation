const TEXTURE_UNITS = {
  product: 0,
  design: 1,
  displacement: 2,
  shadow: 3,
  mask: 4,
  specular: 5,
};

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const detail = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`GLSL 编译失败：${detail}`);
  }
  return shader;
}

function createProgram(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const detail = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`WebGL 程序链接失败：${detail}`);
  }
  return program;
}

function createTexture(gl, unit) {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 0]),
  );
  return texture;
}

export class DisplacementRenderer {
  static async create(canvas, urls = {}) {
    const vertexUrl = urls.vertex || "./shaders/displacement.vert";
    const fragmentUrl = urls.fragment || "./shaders/displacement.frag";
    const [vertexResponse, fragmentResponse] = await Promise.all([fetch(vertexUrl), fetch(fragmentUrl)]);
    if (!vertexResponse.ok || !fragmentResponse.ok) {
      throw new Error("无法载入 GLSL shader 文件，请通过本地 Web 服务打开项目。");
    }
    return new DisplacementRenderer(
      canvas,
      await vertexResponse.text(),
      await fragmentResponse.text(),
    );
  }

  constructor(canvas, vertexSource, fragmentSource) {
    this.canvas = canvas;
    this.gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
    if (!this.gl) throw new Error("当前浏览器不支持 WebGL 2.0。");

    const gl = this.gl;
    this.program = createProgram(gl, vertexSource, fragmentSource);
    this.uniforms = {
      resolution: gl.getUniformLocation(this.program, "u_resolution"),
      intensity: gl.getUniformLocation(this.program, "u_intensity"),
      shadowOpacity: gl.getUniformLocation(this.program, "u_shadowOpacity"),
      specularOpacity: gl.getUniformLocation(this.program, "u_specularOpacity"),
      specularShininess: gl.getUniformLocation(this.program, "u_specularShininess"),
    };
    this.sourceSize = { width: 1, height: 1 };
    this.textures = {};

    gl.useProgram(this.program);
    Object.entries(TEXTURE_UNITS).forEach(([name, unit]) => {
      this.textures[name] = createTexture(gl, unit);
      gl.uniform1i(gl.getUniformLocation(this.program, `u_${name}`), unit);
    });

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const location = gl.getAttribLocation(this.program, "a_position");
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  }

  resize(width, height) {
    this.canvas.width = Math.max(1, Math.round(width));
    this.canvas.height = Math.max(1, Math.round(height));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  setSources(sources, sourceSize) {
    const gl = this.gl;
    this.sourceSize = sourceSize || this.sourceSize;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    Object.entries(TEXTURE_UNITS).forEach(([name, unit]) => {
      const source = sources[name];
      if (!source) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[name]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    });
  }

  render(options = {}) {
    const gl = this.gl;
    gl.useProgram(this.program);
    gl.uniform2f(this.uniforms.resolution, this.sourceSize.width, this.sourceSize.height);
    gl.uniform1f(this.uniforms.intensity, Number(options.intensity ?? 20));
    gl.uniform1f(this.uniforms.shadowOpacity, Number(options.shadowOpacity ?? 0.55));
    gl.uniform1f(this.uniforms.specularOpacity, Number(options.specularOpacity ?? 0.5));
    gl.uniform1f(this.uniforms.specularShininess, Number(options.specularShininess ?? 4.0));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
}
