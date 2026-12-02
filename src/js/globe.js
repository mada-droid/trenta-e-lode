/* Full Mark: the 3D globe of World radio (three.js), painted from a set of illustrated views of the Earth:
   the day and night views are stitched into two maps (assets/globe); the weather uses illustrated effect sprites.
   - Real time: the Earth really turns (15° an hour) under the Sun, which stays still in the scene; dragging moves your
     point of view, not the Earth. The Sun and the Moon float over the points where they are overhead right now (the Moon
     with its real phase); the half in shadow shows the night painting with the city lights.
   - Over the capitals, the current weather (Open-Meteo): clouds, rain, snow, fog, thunderstorms with lightning, wind, heat;
     around the poles, at night, the auroras.
   - The dots are the most listened stations; scroll to zoom, click a country or a dot.
   One WebGL renderer for the whole app: its canvas moves between the Radio page, the timer background and full screen. */
'use strict';
const GLB = { r: null, tex: null, bump: null, spec: null, night: null, wx: null, wxAt: 0, wxBusy: false, sel: null, stations: [], cur: null, mode: 'page', host: null, listeners: {} };
const D2R = Math.PI / 180;
const GLOBE_NO = new Set(['IL']); // countries left out of the radio
const WX = { clear: 'Clear', partly: 'Partly cloudy', cloudy: 'Cloudy', fog: 'Fog', drizzle: 'Drizzle', rain: 'Rain', snow: 'Snow', thunder: 'Thunderstorm' };
const wxKind = c => c <= 1 ? 'clear' : c === 2 ? 'partly' : c === 3 ? 'cloudy' : c === 45 || c === 48 ? 'fog' : c >= 51 && c <= 57 ? 'drizzle' : (c >= 61 && c <= 67) || (c >= 80 && c <= 82) ? 'rain' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'snow' : c >= 95 ? 'thunder' : 'cloudy';
const WX_ICON = { clear: '☀️', partly: '⛅', cloudy: '☁️', fog: '🌫️', drizzle: '🌦️', rain: '🌧️', snow: '❄️', thunder: '⛈️' };
const wxIcon = w => w.kind === 'clear' && !w.day ? '🌙' : WX_ICON[w.kind];
function llVec(lat, lon, r = 1) {
  const p = (90 - lat) * D2R, a = (lon + 180) * D2R;
  return new THREE.Vector3(-Math.cos(a) * Math.sin(p) * r, Math.cos(p) * r, Math.sin(a) * Math.sin(p) * r);
}
function vecLL(v) {
  const n = v.clone().normalize(), lat = 90 - Math.acos(Math.max(-1, Math.min(1, n.y))) / D2R;
  let lon = Math.atan2(n.z, -n.x) / D2R - 180; if (lon < -180) lon += 360;
  return [lat, lon];
}
// ─── Countries: point in polygon (for clicks) ────────────────────────────
let GLOBE_BB = null;
function countryAt(lat, lon) {
  if (!GLOBE_BB) GLOBE_BB = GLOBE.countries.map(c => c[2].map(r => { let a = 1e9, b = -1e9, x = 1e9, y = -1e9; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); b = Math.max(b, r[i]); x = Math.min(x, r[i + 1]); y = Math.max(y, r[i + 1]); } return [a, b, x, y]; }));
  for (let k = 0; k < GLOBE.countries.length; k++) {
    const c = GLOBE.countries[k]; let inside = false;
    c[2].forEach((r, j) => {
      const bb = GLOBE_BB[k][j]; if (lon < bb[0] || lon > bb[1] || lat < bb[2] || lat > bb[3]) return;
      let hit = false;
      for (let i = 0, n = r.length / 2, q = n - 1; i < n; q = i++) { const xi = r[2 * i], yi = r[2 * i + 1], xj = r[2 * q], yj = r[2 * q + 1]; if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) hit = !hit; }
      if (hit) inside = !inside;
    });
    if (inside) return c[0];
  }
  return null;
}
// ─── Textures: the painted Earth ─────────────────────────────────────────
// assets/globe/day.jpg and night.jpg are illustrated views of the Earth, aligned on the real coastlines and stitched
// into one map each; land.png is the land/sea mask (the Sun's glint only on the sea).
function globeNightStations() {}
function globeLoadTex(renderer) {
  const L = new THREE.TextureLoader(), aniso = renderer.capabilities.getMaxAnisotropy();
  const t = (f, srgb = true) => { const x = L.load('assets/globe/' + f, () => { GLB.texReady = (GLB.texReady || 0) + 1; }); if (srgb) x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = aniso; return x; };
  return { day: t('day.jpg'), night: t('night.jpg'), land: t('land.png', false) };
}
const GLB_FX = ['partly', 'cloudy', 'fog', 'drizzle', 'rain', 'snow', 'thunder', 'bolt', 'wind', 'stars', 'aurora', 'heat', 'storm'];
function globeFxTex() {
  const L = new THREE.TextureLoader(), o = {};
  for (const k of GLB_FX) { const x = L.load('assets/globe/fx/' + k + '.png', tx => { o[k + 'Ar'] = tx.image.width / tx.image.height; (GLB.r && GLB.r.fxSprites || []).forEach(s => s.userData.k === k && globeFxAspect(s)); }); x.colorSpace = THREE.SRGBColorSpace; o[k] = x; }
  return o;
}
function globeFxAspect(s) { const ar = GLB.r.fx[s.userData.k + 'Ar'] || 1.8; s.scale.set(s.userData.size * Math.sqrt(ar), s.userData.size / Math.sqrt(ar), 1); s.userData.base = s.scale.clone(); }

// ─── Sun and Moon now: the point of the Earth where each is overhead ─────
function sunLL(d = new Date()) {
  const day = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
  const g = 2 * Math.PI / 365 * (day - 1 + (d.getUTCHours() - 12) / 24);
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const mins = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60 + eot;
  return [decl / D2R, -(mins - 720) / 4];
}
function moonLL(d = new Date()) { // simplified formulas (about one degree of precision, plenty here)
  const n = d.getTime() / 864e5 + 2440587.5 - 2451545, r = x => x * D2R;
  const L = 218.316 + 13.176396 * n, M = 134.963 + 13.064993 * n, F = 93.272 + 13.22935 * n;
  const lon = r(L + 6.289 * Math.sin(r(M))), lat = r(5.128 * Math.sin(r(F))), e = r(23.439);
  const ra = Math.atan2(Math.sin(lon) * Math.cos(e) - Math.tan(lat) * Math.sin(e), Math.cos(lon)), dec = Math.asin(Math.sin(lat) * Math.cos(e) + Math.cos(lat) * Math.sin(e) * Math.sin(lon));
  const gmst = (280.46061837 + 360.98564736629 * n) % 360;
  let lo = ((ra / D2R - gmst) % 360 + 540) % 360 - 180;
  return [dec / D2R, lo];
}
function glowTex(stops, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), h = size / 2;
  const gr = x.createRadialGradient(h, h, 0, h, h, h); stops.forEach(([o, col]) => gr.addColorStop(o, col)); x.fillStyle = gr; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// The Moon: dark maria and craters with bright rims (painted once), lit by the Sun, so its phase is the real one.
function moonTex() {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#cfd2da'; x.fillRect(0, 0, W, H);
  x.filter = 'blur(10px)';
  for (let i = 0; i < 9; i++) { x.fillStyle = `rgba(${96 + rnd() * 20},${100 + rnd() * 20},${116 + rnd() * 20},.75)`; x.beginPath(); x.ellipse(rnd() * W, 50 + rnd() * 150, 30 + rnd() * 50, 18 + rnd() * 34, rnd() * 3, 0, 7); x.fill(); }
  x.filter = 'none';
  for (let i = 0; i < 120; i++) {
    const cx = rnd() * W, cy = 12 + rnd() * (H - 24), r = 1.5 + Math.pow(rnd(), 3) * 16;
    x.fillStyle = 'rgba(80,84,98,.45)'; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
    x.strokeStyle = 'rgba(245,246,252,.55)'; x.lineWidth = Math.max(1, r * 0.22); x.beginPath(); x.arc(cx - r * 0.12, cy - r * 0.12, r, 3.4, 5.9); x.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 3D simplex noise (Ashima / Stefan Gustavson, MIT) for the living surface of the Sun.
const GLSL_NOISE = `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;} vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);} vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){const vec2 C=vec2(1.0/6.0,1.0/3.0);const vec4 D=vec4(0.0,0.5,1.0,2.0);
vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.0-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;i=mod289(i);
vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
float n_=0.142857142857;vec3 ns=n_*D.wyz-D.xzx;vec4 j=p-49.0*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.0*x_);
vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.0-abs(x)-abs(y);vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
vec4 s0=floor(b0)*2.0+1.0;vec4 s1=floor(b1)*2.0+1.0;vec4 sh=-step(h,vec4(0.0));vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);m=m*m;
return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));}
float fbm(vec3 p){float f=0.0,a=0.5;for(int i=0;i<5;i++){f+=a*snoise(p);p*=2.03;a*=0.5;}return f;}`;
// The Sun: a ball of boiling plasma (granules, spots, a darker limb like the real one), a soft breathing corona and
// a warm glow. No spiky rays.
function globeSun() {
  const time = { value: 0 }, g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.07, 64, 48), new THREE.ShaderMaterial({ uniforms: { time },
    vertexShader: 'varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = position * 14.0; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: GLSL_NOISE + `uniform float time; varying vec3 vP; varying vec3 vN; varying vec3 vV;
      void main(){
        vec3 p = vP;
        float t = time * 0.12;
        float big = fbm(p * 0.9 + vec3(0.0, t, t * 0.6));
        float gran = snoise(p * 4.2 + vec3(t * 2.0, -t, t)) * 0.5 + snoise(p * 9.0 - vec3(t * 3.0)) * 0.25;
        float spots = smoothstep(0.42, 0.62, fbm(p * 0.45 - vec3(t * 0.2)));
        float h = clamp(0.55 + big * 0.45 + gran * 0.35 - spots * 0.55, 0.0, 1.2);
        vec3 deep = vec3(0.86, 0.22, 0.02), mid = vec3(1.0, 0.56, 0.08), hot = vec3(1.0, 0.86, 0.42), white = vec3(1.0, 0.98, 0.86);
        vec3 col = h < 0.45 ? mix(deep, mid, h / 0.45) : h < 0.8 ? mix(mid, hot, (h - 0.45) / 0.35) : mix(hot, white, (h - 0.8) / 0.4);
        float mu = clamp(dot(vN, vV), 0.0, 1.0);
        col *= 0.55 + 0.6 * pow(mu, 0.45);                       // darker limb (limb darkening)
        col += vec3(1.0, 0.55, 0.15) * pow(1.0 - mu, 3.0) * 0.6; // with a glowing rim
        gl_FragColor = vec4(col * 1.25, 1.0);
      }` }));
  g.add(core);
  // Corona: a disc always facing the camera, with soft moving streamers (noise on the angle, not spikes).
  const corona = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: { time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: GLSL_NOISE + `uniform float time; varying vec2 vUv;
      void main(){
        vec2 q = vUv - 0.5; float r = length(q) * 2.0; float a = atan(q.y, q.x);
        float n = fbm(vec3(cos(a) * 1.6, sin(a) * 1.6, time * 0.08 - r * 1.3));
        float rim = 0.29;                                         // radius of the Sun's disc on this plane
        float halo = exp(-max(r - rim, 0.0) * (7.5 - n * 3.2)) * smoothstep(1.0, 0.6, r);
        float inner = smoothstep(rim * 0.9, rim * 1.06, r);
        vec3 col = mix(vec3(1.0, 0.78, 0.38), vec3(1.0, 0.45, 0.12), clamp((r - rim) * 2.2, 0.0, 1.0));
        float k = halo * inner * (0.85 + n * 0.5);
        gl_FragColor = vec4(col * k, k);
      }` }));
  corona.scale.setScalar(0.48); g.add(corona);
  const bloom = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex([[0, 'rgba(255,236,190,.55)'], [.2, 'rgba(255,200,110,.32)'], [.5, 'rgba(255,150,60,.1)'], [1, 'rgba(255,140,40,0)']], 256), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  bloom.scale.setScalar(0.95); g.add(bloom);
  return { g, time, corona };
}
// The background: a couple of thousand distant stars.
function globeStars() {
  let s = 9; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const p = [], c = [];
  for (let i = 0; i < 1800; i++) { const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = 40, q = Math.sqrt(1 - u * u); p.push(r * q * Math.cos(a), r * u, r * q * Math.sin(a)); const b = 0.35 + Math.pow(rnd(), 3) * 0.65, w = rnd(); c.push(b * (w < .2 ? 1 : .85), b * .92, b * (w > .8 ? .8 : 1)); }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }));
}
// ─── The renderer (created once) ─────────────────────────────────────────
function globeInit() {
  if (GLB.r) return GLB.r;
  if (!window.THREE) return null;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = 'globe-cv';
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 0.05, 100);
  const earth = new THREE.Group(); scene.add(earth);
  const T = globeLoadTex(renderer), sunW = new THREE.Vector3(1, 0, 0);
  const sunU = { value: sunW };
  // The Earth: by day the painting lit by the Sun (with its glint on the sea), by night the night painting with the city
  // lights; the change follows the real terminator, with a thin orange twilight.
  const mat = new THREE.ShaderMaterial({
    uniforms: { dayMap: { value: T.day }, nightMap: { value: T.night }, landMap: { value: T.land }, sunDir: sunU },
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vW; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform sampler2D dayMap; uniform sampler2D nightMap; uniform sampler2D landMap; uniform vec3 sunDir; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 N = normalize(vN), V = normalize(cameraPosition - vW), L = normalize(sunDir);
        vec3 day = texture2D(dayMap, vUv).rgb, night = texture2D(nightMap, vUv).rgb;
        float land = texture2D(landMap, vUv).r, ndl = dot(N, L);
        float dayK = smoothstep(-0.16, 0.2, ndl);
        vec3 lit = day * (0.5 + 0.72 * clamp(ndl, 0.0, 1.0));
        vec3 H = normalize(L + V); float nh = max(dot(N, H), 0.0), sea = (1.0 - land) * step(0.0, ndl);
        lit += vec3(1.0, 0.96, 0.86) * (pow(nh, 260.0) * 0.38 + pow(nh, 24.0) * 0.05) * sea;
        float lights = smoothstep(0.35, 0.8, night.r - night.b * 0.6);   // the golden lights of the night painting
        vec3 nite = night * 0.92 + night * lights * 0.9;
        vec3 col = mix(nite, lit, dayK);
        col += vec3(1.0, 0.5, 0.25) * exp(-pow((ndl + 0.02) / 0.06, 2.0)) * 0.07 * (0.4 + land);   // twilight
        float fr = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
        col += vec3(0.32, 0.86, 1.0) * fr * (0.28 + 0.4 * dayK);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 160, 120), mat);
  earth.add(globe);
  // Selected country: a transparent layer just above the surface.
  const selC = document.createElement('canvas'); selC.width = 2048; selC.height = 1024;
  const selT = new THREE.CanvasTexture(selC); selT.colorSpace = THREE.SRGBColorSpace;
  earth.add(new THREE.Mesh(new THREE.SphereGeometry(1.002, 96, 72), new THREE.MeshBasicMaterial({ map: selT, transparent: true, depthWrite: false })));
  // Bright turquoise halo (behind) and a glassy rim (in front).
  const atmo = (scale, side, power, col, k) => new THREE.Mesh(new THREE.SphereGeometry(scale, 64, 48), new THREE.ShaderMaterial({ side, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    uniforms: { c: { value: new THREE.Color(col) } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: `uniform vec3 c; varying vec3 vN; varying vec3 vV; void main(){ float d = dot(vN, vV); float i = ${side === THREE.BackSide ? `pow(clamp(${k} + d, 0.0, 1.0), ${power})` : `pow(1.0 - clamp(d, 0.0, 1.0), ${power}) * ${k}`}; gl_FragColor = vec4(c * i, i); }` }));
  scene.add(atmo(1.16, THREE.BackSide, '3.0', 0x3fd6ff, '0.68'));
  scene.add(atmo(1.01, THREE.FrontSide, '2.6', 0x9eeaff, '0.85'));
  scene.add(globeStars());
  // Light for the Moon and the weather objects (the Earth has its own lighting in the shader).
  scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x1c2440, 0.5));
  const sun = new THREE.DirectionalLight(0xfff4dc, 2.6); scene.add(sun);
  const S3 = globeSun(); scene.add(S3.g);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(0.045, 48, 32), new THREE.MeshStandardMaterial({ map: moonTex(), roughness: 1, metalness: 0 }));
  scene.add(moon);
  const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex([[0, 'rgba(220,230,255,.4)'], [1, 'rgba(200,215,255,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  moonGlow.scale.setScalar(0.17); moon.add(moonGlow);
  // Stations: glowing dots; the one playing is bigger and pulses.
  const dotTex = glowTex([[0, 'rgba(255,255,255,1)'], [.25, 'rgba(255,240,220,.95)'], [.55, 'rgba(255,190,150,.35)'], [1, 'rgba(255,190,150,0)']]);
  const dots = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: dotTex, size: 0.024, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  earth.add(dots);
  const curDot = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: dotTex, size: 0.09, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffb08a }));
  earth.add(curDot);
  const wx = new THREE.Group(); earth.add(wx);
  // The searched city: a pulsing turquoise pin.
  const pin = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: dotTex, size: 0.08, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0x5fe8ff }));
  earth.add(pin);
  GLB.r = { pin, renderer, scene, camera, earth, globe, selC, selT, wx, sun, sunObj: S3.g, sunCorona: S3.corona, sunTime: S3.time, moon, sunU, dots, curDot, fx: globeFxTex(), fxSprites: [],
    az: 0, el: 0.35, vaz: 0, vel: 0, dist: 3.3, distT: 3.3, raf: 0, last: 0, target: null, sunW,
    glowSun: glowTex([[0, 'rgba(255,250,215,1)'], [.3, 'rgba(255,214,110,.8)'], [.65, 'rgba(255,170,60,.22)'], [1, 'rgba(255,160,40,0)']]) };
  globeBind(renderer.domElement);
  globeTime();
  globeStations(); globeWxBuild();
  return GLB.r;
}
// Real time: the Earth turns under a still Sun (towards +x, at its declination); the Moon is where it is now.
function globeTime() {
  const R = GLB.r; if (!R) return;
  const now = new Date(), [sl, sLon] = sunLL(now), [ml, mLon] = moonLL(now);
  const v = llVec(sl, sLon), spin = Math.atan2(v.z, v.x);
  R.earth.rotation.set(0, spin, 0);
  R.earth.updateMatrixWorld(true);
  R.sunW.set(Math.cos(sl * D2R), Math.sin(sl * D2R), 0);
  R.sun.position.copy(R.sunW).multiplyScalar(10);
  R.sunObj.position.copy(R.sunW).multiplyScalar(1.32);
  R.moon.position.copy(R.earth.localToWorld(llVec(ml, mLon)).normalize().multiplyScalar(1.24));
  R.moon.lookAt(0, 0, 0); // the Moon always shows the same face to the Earth
}
// Mounts the globe's canvas in a container. mode: 'page' (Radio, interactive) · 'bg' (behind the timer) · 'zen' (full screen).
function globeMount(host, mode = 'page') {
  const R = globeInit(); if (!R || !host) return false;
  GLB.mode = mode; GLB.host = host;
  if (R.renderer.domElement.parentNode !== host) host.appendChild(R.renderer.domElement);
  R.renderer.domElement.style.pointerEvents = mode === 'page' ? 'auto' : 'none';
  R.distT = mode === 'page' ? 3.3 : mode === 'zen' ? 2.9 : 2.75;
  if (mode !== 'page' && GLB.cur) globeFocus(GLB.cur.lat, GLB.cur.lon);
  globeResize(); globeLoop(); globeWeather();
  return true;
}
function globeResize() {
  const R = GLB.r; if (!R || !GLB.host) return;
  const w = GLB.host.clientWidth || 1, h = GLB.host.clientHeight || 1;
  R.renderer.setSize(w, h, false); R.camera.aspect = w / h;
  R.camera.fov = w >= h ? 38 : Math.min(70, 2 * Math.atan(Math.tan(19 * D2R) * h / w) / D2R); R.camera.updateProjectionMatrix();
}
new ResizeObserver(() => globeResize()).observe(document.documentElement);
function globeLoop() {
  const R = GLB.r; if (!R || R.raf) return;
  const step = t => {
    R.raf = 0;
    const cv = R.renderer.domElement; if (!cv.isConnected || document.hidden) return;
    R.raf = requestAnimationFrame(step);
    const dt = Math.min(0.05, (t - (R.last || t)) / 1000); R.last = t;
    if (GLB.host && (cv.width !== Math.round(GLB.host.clientWidth * R.renderer.getPixelRatio()) || cv.height !== Math.round(GLB.host.clientHeight * R.renderer.getPixelRatio()))) globeResize();
    if (!R.tt || t - R.tt > 1000) { R.tt = t; globeTime(); }
    // Point of view: dragging with inertia, or a smooth move towards a place. No automatic spinning.
    if (R.target) {
      const da = ((R.target[0] - R.az + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      R.az += da * Math.min(1, dt * 3); R.el += (R.target[1] - R.el) * Math.min(1, dt * 3);
      if (Math.abs(da) < 0.002 && Math.abs(R.target[1] - R.el) < 0.002) R.target = null;
    } else if (!R.drag) { R.az += R.vaz; R.el += R.vel; R.vaz *= 0.9; R.vel *= 0.9; }
    R.el = Math.max(-1.3, Math.min(1.3, R.el));
    R.dist += (R.distT - R.dist) * Math.min(1, dt * 6);
    R.camera.position.set(R.dist * Math.cos(R.el) * Math.sin(R.az), R.dist * Math.sin(R.el), R.dist * Math.cos(R.el) * Math.cos(R.az));
    R.camera.lookAt(0, 0, 0); R.camera.updateMatrixWorld();
    R.sunTime.value = t / 1000; R.sunCorona.quaternion.copy(R.camera.quaternion);
    globeWxTick(t / 1000, dt);
    if (R.curDot.geometry.attributes.position) R.curDot.material.size = 0.075 + Math.sin(t / 260) * 0.02;
    if (R.pin.geometry.attributes.position) R.pin.material.size = 0.07 + Math.sin(t / 220) * 0.025;
    R.renderer.render(R.scene, R.camera);
  };
  R.raf = requestAnimationFrame(step);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) globeLoop(); });
// Brings the point of view in front of a place (where it is now, as the Earth turns).
function globeFocus(lat, lon) {
  const R = GLB.r; if (!R) return;
  R.earth.updateMatrixWorld(true);
  const w = R.earth.localToWorld(llVec(lat, lon)).normalize();
  R.target = [Math.atan2(w.x, w.z), Math.max(-1.2, Math.min(1.2, Math.asin(w.y) * 0.9))];
}
// ─── Stations on the globe ───────────────────────────────────────────────
function globeStations(list, cur) {
  if (list) { GLB.stations = list.filter(s => s.lat != null && s.lon != null && !GLOBE_NO.has(s.cc)); globeNightStations(GLB.stations); }
  if (cur !== undefined) GLB.cur = cur ? { ...cur, ...(cur.lat == null ? globeCap(cur.cc) : {}) } : null;
  const R = GLB.r; if (!R) return;
  R.dots.geometry.dispose(); R.dots.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(GLB.stations.flatMap(s => llVec(s.lat, s.lon, 1.004).toArray()), 3));
  R.curDot.geometry.dispose(); R.curDot.geometry = new THREE.BufferGeometry();
  if (GLB.cur && GLB.cur.lat != null) R.curDot.geometry.setAttribute('position', new THREE.Float32BufferAttribute(llVec(GLB.cur.lat, GLB.cur.lon, 1.006).toArray(), 3));
}
// The pin of the searched city (null removes it).
function globePin(lat, lon) {
  GLB.pin = lat == null ? null : { lat, lon };
  const R = GLB.r; if (!R) return;
  R.pin.geometry.dispose(); R.pin.geometry = new THREE.BufferGeometry();
  if (GLB.pin) R.pin.geometry.setAttribute('position', new THREE.Float32BufferAttribute(llVec(lat, lon, 1.008).toArray(), 3));
}
const globeCap = cc => { const c = GLOBE.capitals.find(x => x[0] === cc); return c ? { lat: c[2], lon: c[3] } : {}; };
function globeSelect(cc) {
  const R = GLB.r; GLB.sel = cc; if (!R) return;
  const g = R.selC.getContext('2d'), W = R.selC.width, H = R.selC.height; g.clearRect(0, 0, W, H);
  const c = GLOBE.countries.find(x => x[0] === cc);
  if (c) {
    g.beginPath(); for (const r of c[2]) { let prev = null; for (let i = 0; i < r.length; i += 2) { const x = (r[i] + 180) / 360 * W, y = (90 - r[i + 1]) / 180 * H; if (i === 0 || (prev !== null && Math.abs(r[i] - prev) > 180)) g.moveTo(x, y); else g.lineTo(x, y); prev = r[i]; } g.closePath(); }
    g.fillStyle = 'rgba(255,176,138,.42)'; g.fill('evenodd'); g.lineWidth = 3; g.strokeStyle = 'rgba(255,240,220,.95)'; g.stroke();
    const cap = globeCap(cc); if (cap.lat != null) globeFocus(cap.lat, cap.lon);
  }
  R.selT.needsUpdate = true;
}
// ─── Weather of the capitals ─────────────────────────────────────────────
async function globeWeather(force) {
  if (GLB.wxBusy || (!force && GLB.wx && Date.now() - GLB.wxAt < 30 * 60e3)) return;
  GLB.wxBusy = true;
  try {
    const list = await window.api.weatherCapitals(GLOBE.capitals.map(c => [c[2], c[3]]));
    if (list && list.length) { GLB.wx = GLOBE.capitals.map((c, i) => list[i] ? { cc: c[0], city: c[1], lat: c[2], lon: c[3], ...list[i], kind: wxKind(list[i].code) } : null).filter(Boolean); GLB.wxAt = Date.now(); globeWxBuild(); (GLB.listeners.wx || []).forEach(f => f()); }
  } catch (e) { console.warn('[meteo]', e); }
  GLB.wxBusy = false;
}
setInterval(() => { if (GLB.r && GLB.r.renderer.domElement.isConnected) globeWeather(); }, 10 * 60e3);
const globeWxOf = cc => (GLB.wx || []).find(w => w.cc === cc) || null;
function frameAt(lat, lon) { const up = llVec(lat, lon).normalize(), e = new THREE.Vector3(0, 1, 0).cross(up).normalize(); if (e.lengthSq() < 1e-6) e.set(1, 0, 0); const n = up.clone().cross(e).normalize(); return { up, e, n }; }
// Weather over the capitals: illustrated sprites floating just above the surface, gently bobbing, dimmer in the dark.
// Clouds, rain, drizzle, snow, fog, thunderstorms (with flashing lightning), strong wind, intense heat; clear by day = a warm
// glow, clear at night = twinkling stars. Around the poles, on the night side, the auroras.
function globeWxKey(w) {
  if (w.kind === 'clear') return w.day ? (w.t >= 32 ? 'heat' : null) : 'stars';
  if (w.kind === 'partly') return null; // partly cloudy: no object, the globe stays clean
  return w.kind === 'thunder' && w.wind >= 45 ? 'storm' : w.kind;
}
function globeWxSprite(R, k, pos, size, extra = {}) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: R.fx[k], transparent: true, depthWrite: false, opacity: extra.opacity ?? 1, blending: extra.add ? THREE.AdditiveBlending : THREE.NormalBlending }));
  s.position.copy(pos); s.userData = { k, size, ph: Math.random() * 6.28, ...extra };
  globeFxAspect(s); R.wx.add(s); R.fxSprites.push(s); return s;
}
function globeWxBuild() {
  const R = GLB.r; if (!R) return;
  R.wx.clear(); R.fxSprites = []; R.suns = null;
  const suns = [];
  for (const w of GLB.wx || []) {
    const k = globeWxKey(w), up = llVec(w.lat, w.lon, 1);
    if (w.kind === 'clear' && w.day) suns.push(up.clone().multiplyScalar(1.012));
    if (k) {
      const size = k === 'stars' ? 0.036 : k === 'heat' ? 0.034 : k === 'fog' ? 0.048 : k === 'cloudy' ? 0.042 : 0.05;
      globeWxSprite(R, k, up.clone().multiplyScalar(k === 'fog' || k === 'heat' ? 1.016 : 1.03), size, { opacity: k === 'stars' ? 0.8 : k === 'fog' ? 0.85 : 0.97, add: k === 'stars' });
      if (k === 'thunder' || k === 'storm') globeWxSprite(R, 'bolt', up.clone().multiplyScalar(1.022), 0.04, { add: true, opacity: 0, bolt: 1, next: Math.random() * 4 });
    }
    if (w.wind >= 40 && w.kind !== 'thunder') globeWxSprite(R, 'wind', up.clone().multiplyScalar(1.04).add(new THREE.Vector3().randomDirection().multiplyScalar(0.012)), 0.045, { opacity: 0.8 });
  }
  // Northern and southern lights: along the auroral ovals, visible only where it is night.
  for (const lat of [67, -67]) for (let lon = -180; lon < 180; lon += 30) globeWxSprite(R, 'aurora', llVec(lat + (Math.random() - .5) * 4, lon + Math.random() * 12, 1.045), 0.11, { add: true, opacity: 0, aurora: 1 });
  if (suns.length) { R.suns = new THREE.Points(new THREE.BufferGeometry().setFromPoints(suns), new THREE.PointsMaterial({ map: R.glowSun, size: 0.045, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 })); R.wx.add(R.suns); }
}
function globeWxTick(t, dt) {
  const R = GLB.r; if (!R || !R.fxSprites) return;
  const wp = R._wp || (R._wp = new THREE.Vector3()), sunLocal = R._sl || (R._sl = new THREE.Vector3()), camL = R._cl || (R._cl = new THREE.Vector3());
  const inv = R.earth.quaternion.clone().invert();
  sunLocal.copy(R.sunW).applyQuaternion(inv); // the Sun as seen from the turning Earth
  camL.copy(R.camera.position).applyQuaternion(inv).normalize();
  const hor = 1 / R.camera.position.length() + 0.06; // the horizon as seen from the camera (perspective)
  for (const s of R.fxSprites) {
    wp.copy(s.position).normalize();
    const u = s.userData, d = wp.dot(sunLocal), c = wp.dot(camL); // d: >0 day, <0 night · c: facing me
    s.visible = c > hor; if (!s.visible) continue;
    const edge = Math.min(1, (c - hor) / 0.22); // fade out towards the edge
    if (u.aurora) { const n = Math.max(0, Math.min(1, (-d - 0.05) / 0.3)); s.material.opacity = edge * n * (0.55 + 0.35 * Math.sin(t * 0.9 + u.ph)); s.scale.set(u.base.x * (1 + 0.08 * Math.sin(t * 0.5 + u.ph)), u.base.y, 1); continue; }
    if (u.bolt) { u.next -= dt; if (u.next < 0) { s.material.opacity = edge; u.next = 1.5 + Math.random() * 4; } else s.material.opacity *= 0.86; continue; }
    const b = 1 + Math.sin(t * 1.3 + u.ph) * 0.04;
    s.scale.set(u.base.x * b, u.base.y * b, 1);
    s.material.opacity = (u.op ?? (u.op = s.material.opacity)) * edge * (u.add ? 1 : 0.62 + 0.38 * Math.max(0, Math.min(1, (d + 0.15) / 0.35)));
    if (!u.add) { const l = Math.max(0, Math.min(1, (d + 0.15) / 0.35)); s.material.color.setRGB(0.72 + 0.5 * l, 0.76 + 0.46 * l, 0.92 + 0.32 * l); }
  }
  if (R.suns) R.suns.material.size = 0.042 + Math.sin(t * 1.6) * 0.005;
}
// ─── Mouse: drag (moves the point of view), wheel, hover and click ───
let RAY = null;
function globePick(e) {
  const R = GLB.r, cv = R.renderer.domElement, b = cv.getBoundingClientRect();
  const m = new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1);
  // The Sun and the Moon (for the tooltip).
  for (const [o, what] of [[R.sunObj, 'sun'], [R.moon, 'moon']]) { const p = o.position.clone().project(R.camera), x = (p.x + 1) / 2 * b.width, y = (1 - p.y) / 2 * b.height; if (p.z < 1 && (x - (e.clientX - b.left)) ** 2 + (y - (e.clientY - b.top)) ** 2 < 400 && o.position.clone().normalize().dot(R.camera.position.clone().normalize()) > -0.2) return { body: what }; }
  let best = null, bd = 81;
  const wp = new THREE.Vector3(), cam = R.camera.position.clone();
  GLB.stations.forEach((s, i) => {
    wp.copy(llVec(s.lat, s.lon, 1.004)).applyMatrix4(R.earth.matrixWorld);
    if (wp.clone().normalize().dot(cam.clone().sub(wp).normalize()) < 0.05) return;
    const p = wp.clone().project(R.camera), x = (p.x + 1) / 2 * b.width, y = (1 - p.y) / 2 * b.height;
    const d = (x - (e.clientX - b.left)) ** 2 + (y - (e.clientY - b.top)) ** 2; if (d < bd) { bd = d; best = i; }
  });
  if (best != null) return { station: GLB.stations[best] };
  RAY ||= new THREE.Raycaster(); RAY.setFromCamera(m, R.camera);
  const hit = RAY.intersectObject(R.globe)[0]; if (!hit) return null;
  const [lat, lon] = vecLL(R.earth.worldToLocal(hit.point.clone()));
  const cc = countryAt(lat, lon);
  return { lat, lon, cc: cc && !GLOBE_NO.has(cc) ? cc : null };
}
const globeOn = (ev, f) => (GLB.listeners[ev] ||= []).push(f);
function globeBind(cv) {
  let drag = null;
  cv.addEventListener('pointerdown', e => { const R = GLB.r; drag = { x: e.clientX, y: e.clientY, moved: false }; R.drag = true; R.target = null; R.vaz = R.vel = 0; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => {
    const R = GLB.r;
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 3) drag.moved = true;
      const k = 0.0042 * R.dist / 3.3; R.az -= dx * k; R.el += dy * k; R.vaz = -dx * k * 0.6; R.vel = dy * k * 0.6; drag.x = e.clientX; drag.y = e.clientY;
      (GLB.listeners.hover || []).forEach(f => f(null, e)); return;
    }
    clearTimeout(globeBind.ht); globeBind.ht = setTimeout(() => (GLB.listeners.hover || []).forEach(f => f(globePick(e), e)), 40);
  });
  const end = e => { const R = GLB.r; R.drag = false; const d = drag; drag = null; if (d && !d.moved) { const p = globePick(e); if (p) (GLB.listeners.pick || []).forEach(f => f(p, e)); } };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointerleave', () => (GLB.listeners.hover || []).forEach(f => f(null)));
  cv.addEventListener('wheel', e => { e.preventDefault(); const R = GLB.r; R.distT = Math.max(1.45, Math.min(5, R.distT * (e.deltaY > 0 ? 1.12 : 0.89))); }, { passive: false });
  cv.addEventListener('dblclick', e => { const p = globePick(e); if (p && p.lat != null) { globeFocus(p.lat, p.lon); GLB.r.distT = Math.max(1.6, GLB.r.distT * 0.7); } });
}
function globeZoom(f) { const R = GLB.r; if (!R) return; if (!f) { R.distT = 3.3; return; } R.distT = Math.max(1.45, Math.min(5, R.distT / f)); }
