import { useEffect, useRef } from "react";

/**
 * MilliMesh brand artwork — the WebGL wireframe "silk" surface from the
 * MilliMesh website, reused unchanged apart from portrait framing. One
 * sculptural ribbon, gently undulating; travelling silver/ice light; a
 * shimmering point cloud. All motion is periodic, so it loops seamlessly.
 */

const VERT = `
attribute vec2 aUV;
attribute float aSeed;
uniform float uT;
uniform float uAspect;
uniform vec2 uOffset;
uniform float uScale;
uniform float uPoint;
uniform float uDpr;
varying float vLight;
varying float vAlpha;
varying float vIce;

vec3 surf(vec2 uv, float t){
  float u = uv.x; float v = uv.y;
  float x = mix(-2.4, 2.6, u);
  float y = -1.15 + 2.0*smoothstep(0.0,1.0,u) + 0.22*sin(u*4.0 + t*0.13);
  float z = 0.45*sin(u*2.6 + t*0.09) - 0.3;
  float a = 0.8 + u*2.6 + 0.22*sin(t*0.11 + u*3.0);
  float w = 1.05 + 0.4*sin(u*3.14159);
  vec3 dir = normalize(vec3(-0.25*sin(a), cos(a), sin(a)));
  vec3 p = vec3(x,y,z) + v*w*dir;
  p.z += 0.10*sin(v*3.2 + u*5.0 + t*0.17);
  p.y += 0.05*sin(v*4.0 - u*3.0 + t*0.21);
  return p;
}

void main(){
  float t = uT;
  vec3 p = surf(aUV, t);
  vec3 px = surf(aUV + vec2(0.004,0.0), t);
  vec3 pv = surf(aUV + vec2(0.0,0.01), t);
  vec3 n = normalize(cross(px - p, pv - p));
  float f = 3.6;
  float persp = f / (f - p.z);
  vec2 s = p.xy * persp * uScale + uOffset;
  s.x /= uAspect;
  gl_Position = vec4(s, 0.0, 1.0);

  float band = pow(0.5 + 0.5*sin(aUV.x*6.2832 - t*0.22 + aUV.y*0.8), 10.0);
  float band2 = pow(0.5 + 0.5*sin(aUV.x*9.4248 + aUV.y*2.0 - t*0.15 + 1.7), 14.0);
  vec3 L = normalize(vec3(0.4, 0.7, 0.6));
  float diff = abs(dot(n, L));
  float rim = pow(1.0 - abs(n.z), 2.0);
  float sweep = pow(0.5 + 0.5*sin((aUV.x*0.8 + aUV.y*0.25)*6.2832 - t*0.12), 22.0);
  float shade = 0.7 + 0.3*smoothstep(0.1, 0.9, diff);
  vLight = (0.35 + 0.7*diff + 0.6*rim + 1.4*band + 0.8*band2) * shade + 0.9*sweep;
  vIce = clamp(band2*1.4 + rim*0.5 + sweep*0.8, 0.0, 1.0);

  float edge = 1.0 - smoothstep(0.55, 1.0, abs(aUV.y));
  float ends = smoothstep(0.0, 0.12, aUV.x) * (1.0 - smoothstep(0.9, 1.0, aUV.x));
  float depth = clamp(0.75 + 0.4*p.z, 0.35, 1.0);
  vAlpha = edge * ends * depth;

  if (uPoint > 0.5) {
    float tw = 0.5 + 0.5*sin(t*(0.5 + aSeed*0.9) + aSeed*61.0);
    float sh = pow(tw, 7.0);
    vLight *= 0.55 + 1.6*sh;
    vAlpha *= 0.45 + 0.55*sh;
    gl_PointSize = (1.1 + 1.6*sh) * uDpr * persp;
  }
}`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform float uPoint;
uniform float uLineAlpha;
varying float vLight;
varying float vAlpha;
varying float vIce;
void main(){
  vec3 silver = vec3(0.80, 0.85, 0.89);
  vec3 ice = vec3(0.47, 0.80, 0.94);
  vec3 c = mix(silver, ice, vIce*0.75) * vLight;
  float a = vAlpha;
  if (uPoint > 0.5) {
    vec2 d = gl_PointCoord - 0.5;
    a *= smoothstep(0.5, 0.15, length(d));
  } else {
    a *= uLineAlpha;
  }
  gl_FragColor = vec4(c * a, a);
}`;

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

export function MeshHero({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!canvas || !gl) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const program = gl.createProgram();
    const vert = compile(gl, gl.VERTEX_SHADER, VERT);
    const frag = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!program || !vert || !frag) return;
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    gl.useProgram(program);

    const NU = 100;
    const NV = 38;
    const uv = new Float32Array(NU * NV * 2);
    const seed = new Float32Array(NU * NV);
    const lines: number[] = [];
    for (let j = 0; j < NV; j++)
      for (let i = 0; i < NU; i++) {
        const k = j * NU + i;
        uv[k * 2] = i / (NU - 1);
        uv[k * 2 + 1] = (j / (NV - 1)) * 2 - 1;
        seed[k] = Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1;
        if (i < NU - 1) lines.push(k, k + 1);
        if (j < NV - 1) lines.push(k, k + NU);
      }
    const indices = new Uint16Array(lines);
    const attribute = (name: string, data: Float32Array, size: number) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const location = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    };
    attribute("aUV", uv, 2);
    attribute("aSeed", seed, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const uT = uniform("uT");
    const uAspect = uniform("uAspect");
    const uOffset = uniform("uOffset");
    const uScale = uniform("uScale");
    const uPoint = uniform("uPoint");
    gl.uniform1f(uniform("uDpr"), dpr);
    gl.uniform1f(uniform("uLineAlpha"), 0.6);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    let aspect = 1;
    let t = 40;
    const draw = () => {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uT, t);
      gl.uniform1f(uAspect, aspect);
      gl.uniform2f(uOffset, 0.06 * aspect, -0.02);
      gl.uniform1f(uScale, aspect < 0.9 ? 0.5 : 0.7);
      gl.uniform1f(uPoint, 0);
      gl.drawElements(gl.LINES, indices.length, gl.UNSIGNED_SHORT, 0);
      gl.uniform1f(uPoint, 1);
      gl.drawArrays(gl.POINTS, 0, NU * NV);
    };
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      aspect = rect.width / Math.max(1, rect.height);
      gl.viewport(0, 0, canvas.width, canvas.height);
      draw();
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    canvas.dataset["sceneReady"] = "1";

    let visible = true;
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
    });
    visibility.observe(canvas);
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (visible && !document.hidden) {
        t += dt;
        draw();
      }
      raf = requestAnimationFrame(loop);
    };
    if (!reduced) raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      visibility.disconnect();
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={className} />;
}
