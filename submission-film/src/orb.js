/* The app's own orb. The cloud shader is orb-ui's (MIT), with ORACLE's palette per agent
   from agent-orb.tsx. The film adds a sphere: curvature, a moving key light and a rim. */
const Orb = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 1100;
  const gl = c.getContext("webgl", { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  const V = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
  const F = `precision highp float;
uniform vec2 u_resolution;uniform float u_time,u_activity,u_depth,u_reveal,u_px;uniform vec3 u_deep,u_upper,u_lower,u_milk,u_light;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.52;mat2 r=mat2(.80,.60,-.60,.80);for(int o=0;o<5;o++){v+=a*noise(p);p=r*p*1.92+vec2(9.7,4.3);a*=.5;}return v;}
void main(){
  vec2 q=gl_FragCoord.xy/u_resolution-.5;float R=length(q)*2.;float aa=2./u_px;float edge=1.-smoothstep(1.-aa*1.5,1.,R);if(edge<=0.)discard;
  float z=sqrt(max(0.,1.-R*R));vec3 n=vec3(q*2.,z);
  float bend=R>.001?asin(min(R,.999))/R/1.5708*1.32:.84;vec2 centered=q*mix(1.,bend,u_depth);vec2 uv=centered+.5;
  vec2 p=centered*2.;float t=u_time;
  vec2 warp=vec2(fbm(p*1.02+vec2(t*.34,-t*.24)),fbm(p*1.08+vec2(-t*.27,t*.32)+vec2(6.7,2.9)));
  vec2 curl=vec2(sin(p.y*2.4+t*.68+warp.y*3.2),cos(p.x*2.1-t*.61+warp.x*3.));
  vec2 warped=p+(warp-.5)*(1.18+u_activity*.38)+curl*(.035+u_activity*.07);
  float broad=fbm(warped*.92+vec2(t*.14,-t*.18)),folded=fbm(warped*1.66+vec2(-t*.23,t*.19)+5.2),field=mix(broad,folded,.3+u_activity*.14);
  float horizon=.46+.08*sin((uv.x+warp.x*.2)*5.4+t*.42)+.16*(broad-.5);
  float upper=smoothstep(horizon-.12,horizon+.08,uv.y);float band=exp(-pow((uv.y-horizon)*(5.2+u_activity*.8),2.));float cloud=smoothstep(.24,.79,field);
  vec3 col=mix(u_lower,u_upper,upper);col=mix(col,u_deep,upper*(.14+smoothstep(.42,.78,folded)*.5));
  col=mix(col,u_milk,clamp(band*(.42+cloud*.62),0.,.88));col=mix(col,u_milk,(1.-upper)*smoothstep(.58,.9,broad)*.18);
  float key=dot(n,normalize(u_light));float lit=smoothstep(-.35,.95,key);
  float shade=mix(1.,.09+.86*lit,u_depth);
  float fres=pow(1.-z,3.2)*smoothstep(-.25,.7,key)*.42*u_depth;
  vec3 h=normalize(normalize(u_light)+vec3(0.,0.,1.));float spec=pow(max(dot(n,h),0.),38.)*.16*u_depth;
  col=col*shade+u_milk*(fres+spec);
  col*=mix(smoothstep(-.02,.55,key)*1.0+pow(1.-z,4.)*smoothstep(-.1,.5,key),1.,u_reveal);
  col+=(noise(gl_FragCoord.xy*.64)-.5)/128.;
  gl_FragColor=vec4(col*edge,edge);
}`;
  const sh = (ty, s) => { const o = gl.createShader(ty); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, V)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, F)); gl.linkProgram(P); gl.useProgram(P);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(P, 0, "a"); gl.vertexAttribPointer(gl.getAttribLocation(P, "a"), 2, gl.FLOAT, false, 0, 0);
  const U = {}; ["resolution", "time", "activity", "depth", "reveal", "px", "deep", "upper", "lower", "milk", "light"].forEach((n) => (U[n] = gl.getUniformLocation(P, "u_" + n)));
  const m = (hex, to, q) => hexRgb(hex).map((v, i) => Math.round(v + (to[i] - v) * q) / 255), v3 = (h) => hexRgb(h).map((v) => v / 255);
  const GREY = { ORACLE: ["#2F3338", "#757A81", "#B4B9BF", "#F7F8F9"], JUDGE: ["#1D2024", "#565B62", "#8F959C", "#E3E6E9"] };
  const pal = (id) => GREY[id] ? GREY[id].map(v3) : [m(AG[id], [8, 10, 24], 0.55), v3(AG[id]), m(AG[id], [255, 255, 255], 0.35), m(AG[id], [255, 255, 255], 0.75)];
  const seed = { ORACLE: 3, STRATEGIST: 11, SKEPTIC: 23, RED_TEAM: 37, RESEARCHER: 41, ADVOCATE: 53, SIMULATOR: 67, JUDGE: 71 };
  /** x, y, radius in pixels on the film canvas. */
  return function orb(id, x, y, r, t, { a = 1, depth = 0.8, light = [-0.55, 0.7, 0.75], reveal = 1, act = 0.12, push = 0, ring = 1, halo = 1, glow = 0.2, ctx = g } = {}) {
    if (a <= 0.004 || r < 1 || x + r < -50 || x - r > W + 50 || y + r < -50 || y - r > H + 50) return;
    const n = Math.min(1100, Math.ceil(r * 2)), [d, u, lo, mi] = pal(id);
    gl.viewport(0, 0, n, n); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, n + 6, n + 6); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U.resolution, n, n); gl.uniform1f(U.px, n); gl.uniform1f(U.time, seed[id] + t * (GREY[id] ? 0.46 : 0.34) + push * 3.4); gl.uniform1f(U.activity, act); gl.uniform1f(U.depth, depth); gl.uniform1f(U.reveal, reveal);
    gl.uniform3fv(U.deep, d); gl.uniform3fv(U.upper, u); gl.uniform3fv(U.lower, lo); gl.uniform3fv(U.milk, mi); gl.uniform3fv(U.light, light); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (halo > 0) { const R = r * 1.9, h = ctx.createRadialGradient(x, y, r * 0.9, x, y, R); h.addColorStop(0, rgba(AG[id], 0.1 * a * halo)); h.addColorStop(1, rgba(AG[id], 0)); ctx.fillStyle = h; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = a; ctx.drawImage(c, 0, c.height - n, n, n, x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1;
    if (ring > 0) { ctx.strokeStyle = rgba(AG[id], 0.34 * a * ring); ctx.lineWidth = Math.max(1, r * 0.008); ctx.beginPath(); ctx.arc(x, y, r * 1.12, 0, TAU); ctx.stroke(); }
    if (glow > 0) { l.globalAlpha = a * glow * 0.55; l.drawImage(c, 0, c.height - n, n, n, x - r, y - r, r * 2, r * 2); l.globalAlpha = 1; }
  };
})();
