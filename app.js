import * as THREE from "https://esm.sh/three@0.160.1";

const presets = [
  {
    id: "inspection",
    label: "Close inspection",
    title: "Close iceberg inspection",
    position: new THREE.Vector3(-14, 8, 18),
    yaw: -0.72,
    pitch: -0.08,
  },
  {
    id: "flyover",
    label: "Wide flyover",
    title: "Wide scenic flyover",
    position: new THREE.Vector3(0, 18, 82),
    yaw: Math.PI,
    pitch: -0.16,
  },
  {
    id: "glide",
    label: "Water glide",
    title: "Water-level glide",
    position: new THREE.Vector3(12, 4.6, 34),
    yaw: Math.PI + 0.24,
    pitch: -0.02,
  },
];

const hotspotsData = [
  {
    title: "Krill edge hotspot",
    body: "A shallow phytoplankton bloom is forming along retreating sea ice, creating an active ecological edge.",
    mode: "Ecological hotspot",
    overlay: "Bloom zone highlighted",
    position: new THREE.Vector3(-22, 2.6, -10),
    color: 0x8df7ff,
  },
  {
    title: "Ice-loss comparison",
    body: "This iceberg face shows recent melt signature zones in the satellite analysis layer, with subtle red-blue comparison glow.",
    mode: "Ice-loss comparison",
    overlay: "Melt anomaly visible",
    position: new THREE.Vector3(18, 6.2, -18),
    color: 0xffb88a,
  },
  {
    title: "Southern Ocean glow cell",
    body: "Ocean color intensity suggests elevated biological productivity in a previously ice-covered opening.",
    mode: "Ocean analysis",
    overlay: "Glowing ocean zone visible",
    position: new THREE.Vector3(6, 1.4, 10),
    color: 0x7bffcf,
  },
];

const state = {
  overlayEnabled: true,
  activePreset: "flyover",
  activeHotspot: null,
  move: { forward: 0, right: 0, up: 0 },
  velocity: new THREE.Vector3(),
  yaw: presets[1].yaw,
  pitch: presets[1].pitch,
  pointerLocked: false,
};

const els = {
  canvas: document.getElementById("scene"),
  overlayToggle: document.getElementById("overlayToggle"),
  presetRow: document.getElementById("presetRow"),
  infoTitle: document.getElementById("infoTitle"),
  infoBody: document.getElementById("infoBody"),
  infoMode: document.getElementById("infoMode"),
  infoOverlay: document.getElementById("infoOverlay"),
};

const renderer = new THREE.WebGLRenderer({ canvas: els.canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xcde8ff, 0.0085);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 900);
camera.position.copy(presets[1].position);

const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const hotspotTargets = [];
const overlayObjects = [];
const oceanZones = [];

scene.add(new THREE.AmbientLight(0xd6ecff, 0.7));
const hemi = new THREE.HemisphereLight(0xe7f5ff, 0x16344d, 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfffcf2, 2.8);
sun.position.set(-24, 28, 18);
scene.add(sun);
const rim = new THREE.DirectionalLight(0x89d9ff, 1.65);
rim.position.set(30, 12, -18);
scene.add(rim);

const sky = new THREE.Mesh(
  new THREE.SphereGeometry(520, 48, 48),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      topColor: { value: new THREE.Color(0xb8deff) },
      bottomColor: { value: new THREE.Color(0x04111d) },
      horizonColor: { value: new THREE.Color(0x6fbbff) },
    },
    vertexShader: `varying vec3 vWorld; void main(){ vec4 world = modelMatrix * vec4(position,1.0); vWorld = world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }`,
    fragmentShader: `uniform vec3 topColor; uniform vec3 bottomColor; uniform vec3 horizonColor; varying vec3 vWorld; void main(){ float h = normalize(vWorld).y * 0.5 + 0.5; vec3 col = mix(bottomColor, topColor, smoothstep(0.0, 1.0, h)); col = mix(col, horizonColor, exp(-pow(abs(h - 0.52) * 5.0, 2.0))); gl_FragColor = vec4(col, 1.0); }`,
  }),
);
scene.add(sky);

function noise3(x, y, z) {
  return Math.sin(x * 1.17) * Math.cos(y * 1.33) + Math.sin(z * 1.91) * 0.7 + Math.cos((x + z) * 0.73 + y) * 0.5;
}

function sculptIceberg(geometry, amplitude = 1, spike = 1) {
  const pos = geometry.attributes.position;
  const normal = new THREE.Vector3();
  const vertex = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    vertex.fromBufferAttribute(pos, i);
    normal.copy(vertex).normalize();
    const n = noise3(vertex.x * 0.2, vertex.y * 0.25, vertex.z * 0.18);
    const ridge = Math.max(0, normal.y) * spike + Math.abs(normal.x) * 0.35;
    const scale = 1 + amplitude * (0.06 * n + 0.18 * ridge);
    vertex.multiplyScalar(scale);
    vertex.y *= 1.15 + Math.max(0, normal.y) * 0.35;
    pos.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
}

const waterUniforms = {
  uTime: { value: 0 },
  uOverlay: { value: 1 },
};

const water = new THREE.Mesh(
  new THREE.PlaneGeometry(900, 900, 256, 256),
  new THREE.ShaderMaterial({
    transparent: true,
    uniforms: waterUniforms,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorld;
      varying float vWave;
      void main() {
        vec3 p = position;
        float waveA = sin((p.x + uTime * 14.0) * 0.015) * 0.32;
        float waveB = cos((p.y - uTime * 10.0) * 0.018) * 0.24;
        float waveC = sin((p.x + p.y) * 0.01 + uTime * 8.0) * 0.16;
        p.z += waveA + waveB + waveC;
        vWave = p.z;
        vec4 world = modelMatrix * vec4(p, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOverlay;
      varying vec3 vWorld;
      varying float vWave;
      void main() {
        float fres = pow(1.0 - clamp(dot(normalize(vec3(0.0,1.0,0.0)), normalize(cameraPosition - vWorld)), 0.0, 1.0), 2.4);
        vec3 base = mix(vec3(0.02, 0.15, 0.24), vec3(0.05, 0.29, 0.42), fres + 0.18);
        float shimmer = sin(vWorld.x * 0.018 + uTime * 7.0) * cos(vWorld.z * 0.02 - uTime * 6.0);
        vec3 overlay = vec3(0.07, 0.34, 0.41) * max(0.0, shimmer) * 0.25 * uOverlay;
        gl_FragColor = vec4(base + overlay + vec3(vWave * 0.03), 0.94);
      }
    `,
  }),
);
water.rotation.x = -Math.PI / 2;
water.position.y = 0;
scene.add(water);

const underwaterGlow = new THREE.Mesh(
  new THREE.CylinderGeometry(280, 320, 24, 64, 1, true),
  new THREE.MeshBasicMaterial({ color: 0x1b6ea6, transparent: true, opacity: 0.12, side: THREE.BackSide }),
);
underwaterGlow.position.y = -11;
scene.add(underwaterGlow);

function createIceMaterial(tint = 0xffffff) {
  return new THREE.MeshPhysicalMaterial({
    color: tint,
    roughness: 0.18,
    metalness: 0,
    transmission: 0.08,
    thickness: 1.4,
    clearcoat: 0.18,
    clearcoatRoughness: 0.3,
    transparent: true,
    opacity: 0.98,
    envMapIntensity: 1.1,
  });
}

function makeIceberg(scale, position, rotationY = 0, tint = 0xeef8ff) {
  const geo = new THREE.IcosahedronGeometry(1, 6);
  sculptIceberg(geo, 1.2, 1.5);
  const mesh = new THREE.Mesh(geo, createIceMaterial(tint));
  mesh.scale.set(scale.x, scale.y, scale.z);
  mesh.position.copy(position);
  mesh.rotation.y = rotationY;
  scene.add(mesh);

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(scale.x * 0.55, scale.x * 0.82, scale.y * 0.7, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x94dcff, transparent: true, opacity: 0.08 }),
  );
  base.position.copy(position);
  base.position.y -= scale.y * 0.52;
  scene.add(base);
  return mesh;
}

const heroIcebergs = [
  makeIceberg(new THREE.Vector3(11, 18, 9), new THREE.Vector3(-18, 8, -14), 0.5),
  makeIceberg(new THREE.Vector3(14, 20, 11), new THREE.Vector3(14, 9, -24), -0.8, 0xf4fbff),
  makeIceberg(new THREE.Vector3(8, 12, 7), new THREE.Vector3(22, 5, 12), 0.3),
  makeIceberg(new THREE.Vector3(6, 10, 5), new THREE.Vector3(-8, 4.8, 16), -1.3),
  makeIceberg(new THREE.Vector3(5, 8, 4.5), new THREE.Vector3(3, 3.5, -6), 0.7),
];

for (let i = 0; i < 22; i += 1) {
  const angle = (i / 22) * Math.PI * 2;
  const radius = 120 + ((i % 5) - 2) * 12;
  makeIceberg(
    new THREE.Vector3(18 + (i % 4) * 4, 14 + (i % 3) * 3, 16 + (i % 4) * 4),
    new THREE.Vector3(Math.cos(angle) * radius, 8 + (i % 4), Math.sin(angle) * radius),
    angle + Math.PI * 0.5,
    i % 2 === 0 ? 0xebf6ff : 0xf7fbff,
  );
}

const floes = new THREE.Group();
scene.add(floes);
for (let i = 0; i < 170; i += 1) {
  const floe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7 + Math.random() * 2.1, 1.1 + Math.random() * 2.6, 0.22 + Math.random() * 0.18, 18),
    new THREE.MeshPhysicalMaterial({ color: 0xf2fbff, roughness: 0.28, metalness: 0, clearcoat: 0.12 }),
  );
  const radius = 20 + Math.random() * 160;
  const angle = Math.random() * Math.PI * 2;
  floe.position.set(Math.cos(angle) * radius, 0.2 + Math.random() * 0.2, Math.sin(angle) * radius);
  floe.rotation.y = Math.random() * Math.PI;
  floe.scale.z = 0.7 + Math.random() * 0.7;
  floes.add(floe);
}

const mist = new THREE.Group();
scene.add(mist);
for (let i = 0; i < 20; i += 1) {
  const cloud = new THREE.Mesh(
    new THREE.PlaneGeometry(40 + Math.random() * 70, 10 + Math.random() * 16),
    new THREE.MeshBasicMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.07, depthWrite: false }),
  );
  cloud.position.set((Math.random() - 0.5) * 220, 5 + Math.random() * 10, -120 + Math.random() * 240);
  cloud.rotation.x = -Math.PI / 2;
  mist.add(cloud);
}

function makeOverlayZone(position, radius, color, opacity = 0.18) {
  const zone = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 64),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  zone.rotation.x = -Math.PI / 2;
  zone.position.copy(position);
  scene.add(zone);
  overlayObjects.push(zone);
  oceanZones.push(zone);
}

makeOverlayZone(new THREE.Vector3(-22, 0.24, -10), 9.5, 0x74f1ff, 0.16);
makeOverlayZone(new THREE.Vector3(6, 0.24, 10), 12.5, 0x66ffd5, 0.13);
makeOverlayZone(new THREE.Vector3(18, 0.24, -18), 8.8, 0xff9e7c, 0.1);

const iceLossRing = new THREE.Mesh(
  new THREE.RingGeometry(6.5, 8.8, 64),
  new THREE.MeshBasicMaterial({ color: 0xff9a81, transparent: true, opacity: 0.36, side: THREE.DoubleSide }),
);
iceLossRing.rotation.x = -Math.PI / 2;
iceLossRing.position.set(18, 0.32, -18);
scene.add(iceLossRing);
overlayObjects.push(iceLossRing);

hotspotsData.forEach((hotspot) => {
  const group = new THREE.Group();
  const pulse = new THREE.Mesh(
    new THREE.RingGeometry(0.7, 1.08, 40),
    new THREE.MeshBasicMaterial({ color: hotspot.color, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
  );
  pulse.rotation.x = -Math.PI / 2;
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.11, 1.8, 10),
    new THREE.MeshBasicMaterial({ color: hotspot.color, transparent: true, opacity: 0.58 }),
  );
  pillar.position.y = 0.9;
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 20, 20),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );
  core.position.y = 1.82;
  group.add(pulse, pillar, core);
  group.position.copy(hotspot.position);
  scene.add(group);
  overlayObjects.push(group);
  hotspotTargets.push({ hotspot, group, pulse, core });
});

const icebergOverlayPatches = heroIcebergs.slice(0, 2).map((iceberg, index) => {
  const patch = new THREE.Mesh(
    new THREE.CircleGeometry(2.8 + index, 40),
    new THREE.MeshBasicMaterial({ color: index === 0 ? 0x79ebff : 0xff8f7a, transparent: true, opacity: 0.18 }),
  );
  patch.position.copy(iceberg.position).add(new THREE.Vector3(0, 2.2 + index, 0));
  patch.lookAt(camera.position);
  scene.add(patch);
  overlayObjects.push(patch);
  return patch;
});

function renderPresetButtons() {
  els.presetRow.innerHTML = presets
    .map((preset) => `<button class="preset-chip ${preset.id === state.activePreset ? "active" : ""}" data-preset="${preset.id}">${preset.label}</button>`)
    .join("");
  els.presetRow.querySelectorAll("button[data-preset]").forEach((button) => {
    button.addEventListener("click", () => applyPreset(button.dataset.preset));
  });
}

function updateInfo(title, body, mode, overlay) {
  els.infoTitle.textContent = title;
  els.infoBody.textContent = body;
  els.infoMode.textContent = mode;
  els.infoOverlay.textContent = overlay;
}

function applyPreset(id) {
  const preset = presets.find((item) => item.id === id) || presets[0];
  state.activePreset = preset.id;
  camera.position.copy(preset.position);
  state.yaw = preset.yaw;
  state.pitch = preset.pitch;
  state.velocity.set(0, 0, 0);
  updateCameraRotation();
  renderPresetButtons();
  if (!state.activeHotspot) {
    updateInfo(
      preset.title,
      "Smooth polar flight with large sculpted icebergs, distant icy horizons, fog banks, and gently animated sea ice.",
      preset.title,
      state.overlayEnabled ? "Scientific layer active" : "Scientific layer hidden",
    );
  }
}

function updateCameraRotation() {
  camera.rotation.order = "YXZ";
  camera.rotation.y = state.yaw;
  camera.rotation.x = state.pitch;
}

function setOverlayEnabled(enabled) {
  state.overlayEnabled = enabled;
  overlayObjects.forEach((object) => {
    object.visible = enabled;
  });
  waterUniforms.uOverlay.value = enabled ? 1 : 0;
  updateInfo(
    state.activeHotspot?.title || presets.find((item) => item.id === state.activePreset)?.title || "Southern Ocean flight corridor",
    state.activeHotspot?.body || "Click the scene to lock mouse look, then fly with WASD and use Space / Shift for vertical glide. Toggle the analysis layer to reveal glowing ocean zones, ice-loss comparisons, and ecological hotspots.",
    state.activeHotspot?.mode || presets.find((item) => item.id === state.activePreset)?.title || "Wide scenic flyover",
    enabled ? (state.activeHotspot?.overlay || "Scientific layer active") : "Scientific layer hidden",
  );
}

function setMove(code, value) {
  if (code === "KeyW") state.move.forward = value;
  if (code === "KeyS") state.move.forward = -value;
  if (code === "KeyD") state.move.right = value;
  if (code === "KeyA") state.move.right = -value;
  if (code === "Space") state.move.up = value;
  if (code === "ShiftLeft" || code === "ShiftRight") state.move.up = -value;
}

function onKeyDown(event) {
  setMove(event.code, 1);
}

function onKeyUp(event) {
  if (["KeyW", "KeyS"].includes(event.code)) state.move.forward = 0;
  if (["KeyA", "KeyD"].includes(event.code)) state.move.right = 0;
  if (["Space", "ShiftLeft", "ShiftRight"].includes(event.code)) state.move.up = 0;
}

function onMouseMove(event) {
  if (!state.pointerLocked) return;
  state.yaw -= event.movementX * 0.0022;
  state.pitch -= event.movementY * 0.0018;
  state.pitch = Math.max(-1.15, Math.min(1.15, state.pitch));
  updateCameraRotation();
}

function onPointerDown(event) {
  pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
  if (!state.pointerLocked) {
    els.canvas.requestPointerLock();
  }
  if (!state.overlayEnabled) return;
  raycaster.setFromCamera(pointer, camera);
  const intersects = raycaster.intersectObjects(hotspotTargets.map((item) => item.core));
  if (!intersects.length) return;
  const selected = hotspotTargets.find((item) => item.core === intersects[0].object);
  if (!selected) return;
  state.activeHotspot = selected.hotspot;
  updateInfo(selected.hotspot.title, selected.hotspot.body, selected.hotspot.mode, selected.hotspot.overlay);
}

function handlePointerLockChange() {
  state.pointerLocked = document.pointerLockElement === els.canvas;
}

function updateFlight(delta) {
  const damping = Math.exp(-4.6 * delta);
  state.velocity.multiplyScalar(damping);

  const input = new THREE.Vector3(state.move.right, state.move.up * 0.72, -state.move.forward);
  if (input.lengthSq() > 0) {
    input.normalize();
    const speed = 26;
    const forward = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation).setY(0).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyEuler(camera.rotation).setY(0).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const accel = new THREE.Vector3();
    accel.addScaledVector(right, input.x * speed * delta);
    accel.addScaledVector(up, input.y * speed * delta * 0.85);
    accel.addScaledVector(forward, -input.z * speed * delta);
    state.velocity.add(accel);
  }

  camera.position.addScaledVector(state.velocity, delta);
  camera.position.y = THREE.MathUtils.clamp(camera.position.y, 1.8, 42);
  camera.position.x = THREE.MathUtils.clamp(camera.position.x, -190, 190);
  camera.position.z = THREE.MathUtils.clamp(camera.position.z, -190, 190);
}

function animateEnvironment(elapsed, delta) {
  waterUniforms.uTime.value = elapsed;
  floes.children.forEach((floe, index) => {
    floe.position.x += Math.sin(elapsed * 0.05 + index) * 0.002;
    floe.position.z += Math.cos(elapsed * 0.04 + index * 0.7) * 0.002;
    floe.rotation.y += delta * 0.02;
  });
  mist.children.forEach((cloud, index) => {
    cloud.position.x += Math.sin(elapsed * 0.08 + index) * 0.01;
    cloud.material.opacity = 0.05 + (Math.sin(elapsed * 0.4 + index) + 1) * 0.015;
  });
  oceanZones.forEach((zone, index) => {
    const scale = 1 + Math.sin(elapsed * 0.8 + index) * 0.08;
    zone.scale.setScalar(scale);
    zone.material.opacity = (index === 2 ? 0.08 : 0.13) + (Math.sin(elapsed * 1.4 + index) + 1) * 0.02;
  });
  hotspotTargets.forEach((item, index) => {
    const scale = 1 + Math.sin(elapsed * 2.1 + index) * 0.18;
    item.pulse.scale.setScalar(scale);
    item.core.scale.setScalar(1 + Math.sin(elapsed * 3.1 + index) * 0.14);
  });
  icebergOverlayPatches.forEach((patch, index) => {
    patch.lookAt(camera.position);
    patch.material.opacity = 0.12 + (Math.sin(elapsed * 1.7 + index) + 1) * 0.04;
  });
}

function onResize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}

window.addEventListener("resize", onResize);
window.addEventListener("keydown", onKeyDown);
window.addEventListener("keyup", onKeyUp);
document.addEventListener("mousemove", onMouseMove);
document.addEventListener("pointerlockchange", handlePointerLockChange);
els.canvas.addEventListener("pointerdown", onPointerDown);
els.overlayToggle.addEventListener("change", (event) => setOverlayEnabled(event.target.checked));

renderPresetButtons();
applyPreset("flyover");
setOverlayEnabled(true);

function animate() {
  const elapsed = clock.getElapsedTime();
  const delta = Math.min(clock.getDelta(), 0.033);
  updateFlight(delta);
  animateEnvironment(elapsed, delta);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

animate();

