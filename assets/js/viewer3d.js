// Interactive 3D viewers (ferry, pavilion) with an exploded view.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

window.__viewers = {};
document.querySelectorAll('.viewer3d').forEach(init);

function init(root) {
  const stage = root.querySelector('.v-stage');
  const status = root.querySelector('.v-status');
  const slider = root.querySelector('.v-explode');
  const tabs = root.querySelectorAll('[data-model]');

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b1d24);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 1000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.8;
  controls.addEventListener('start', () => { controls.autoRotate = false; });

  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xdfe6ff, 0x30281f, 0.6));

  const ground = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.ShadowMaterial({ opacity: 0.35 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const cache = {};
  let current = null; // { group, parts: [{obj, base, dir}], size }
  let explode = 0, target = 0, radius = 10;
  const tmpBox = new THREE.Box3(), tmpV = new THREE.Vector3(), tmpS = new THREE.Sphere();
  // Key light follows the camera (from its upper left), so the side you look at
  // is always lit and the shadows are recalculated as the model turns or explodes.
  function updateLight() {
    if (!current) return;
    tmpBox.setFromObject(current.group).getBoundingSphere(tmpS);
    const R = tmpS.radius * 1.15;
    const off = tmpV.copy(camera.position).sub(controls.target).setY(0).normalize();
    const side = new THREE.Vector3(-off.z, 0, off.x); // to the camera's left
    sun.target.position.copy(tmpS.center);
    sun.position.copy(tmpS.center).addScaledVector(off, R * 0.9).addScaledVector(side, R * 0.7).add(new THREE.Vector3(0, R * 1.8, 0));
    const c = sun.shadow.camera;
    c.left = c.bottom = -R; c.right = c.top = R; c.near = 0.1; c.far = R * 5;
    c.updateProjectionMatrix();
    ground.scale.setScalar(Math.max(radius * 2, R * 2.2));
  }

  function load(url) {
    if (cache[url]) return Promise.resolve(cache[url]);
    status.textContent = 'Loading model…';
    status.style.display = '';
    return new Promise((res, rej) => loader.load(url, gltf => {
      // The models were exported Z-up; turn them to three.js Y-up.
      const group = new THREE.Group();
      gltf.scene.rotation.x = -Math.PI / 2;
      group.add(gltf.scene);
      group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      // Centre the model on the ground and scale it to a 10-unit size.
      let box = new THREE.Box3().setFromObject(group);
      const size = box.getSize(new THREE.Vector3());
      const s = 10 / Math.max(size.x, size.y, size.z);
      group.scale.setScalar(s);
      box = new THREE.Box3().setFromObject(group);
      const c = box.getCenter(new THREE.Vector3());
      group.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
      group.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(group);
      const centre = box.getCenter(new THREE.Vector3());
      const dims = box.getSize(new THREE.Vector3());
      // Each part moves away from the centre; parts near the centre lift up.
      const parts = [];
      group.traverse(o => {
        if (!o.isMesh) return;
        const pc = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
        const d = pc.clone().sub(centre);
        d.x /= dims.x || 1; d.y /= dims.y || 1; d.z /= dims.z || 1;
        d.y = d.y * 1.6 + 0.35;
        const dir = d.multiplyScalar(4.5).applyMatrix4(new THREE.Matrix4().copy(o.parent.matrixWorld).invert().setPosition(0, 0, 0));
        parts.push({ obj: o, base: o.position.clone(), dir });
      });
      cache[url] = { group, parts, size: box.getSize(new THREE.Vector3()) };
      status.style.display = 'none';
      res(cache[url]);
    }, xhr => {
      if (xhr.total) status.textContent = `Loading model… ${Math.round(xhr.loaded / xhr.total * 100)}%`;
    }, err => { status.textContent = 'The 3D model could not be loaded.'; rej(err); }));
  }

  function show(url) {
    tabs.forEach(t => t.classList.toggle('on', t.dataset.model === url));
    load(url).then(m => {
      if (current) scene.remove(current.group);
      current = m;
      scene.add(m.group);
      const r = Math.max(m.size.x, m.size.y, m.size.z);
      ground.scale.setScalar(r * 2);
      radius = r;
      controls.target.set(0, m.size.y * 0.45, 0);
      camera.position.set(r * 1.45, r * 0.85, r * 1.7);
      controls.update();
      applyExplode(explode);
    });
  }

  function applyExplode(t) {
    if (!current) return;
    for (const p of current.parts) p.obj.position.copy(p.base).addScaledVector(p.dir, t);
  }

  slider.addEventListener('input', () => { target = slider.value / 100; });
  root.querySelector('.v-toggle').addEventListener('click', () => {
    target = target > 0.5 ? 0 : 1;
    slider.value = target * 100;
  });
  root.querySelector('.v-reset').addEventListener('click', () => {
    const active = root.querySelector('[data-model].on');
    controls.autoRotate = true;
    show(active.dataset.model);
  });
  tabs.forEach(t => t.addEventListener('click', () => show(t.dataset.model)));

  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  // Only draw while the viewer is on screen.
  let visible = false;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(root);
  renderer.setAnimationLoop(() => {
    if (!visible) return;
    if (Math.abs(target - explode) > 0.001) { explode += (target - explode) * 0.12; applyExplode(explode); }
    controls.update();
    updateLight();
    renderer.render(scene, camera);
  });

  // Load the model when the viewer gets close to the screen.
  const first = tabs[0].dataset.model;
  new IntersectionObserver(([e], obs) => {
    if (e.isIntersecting) { obs.disconnect(); show(first); }
  }, { rootMargin: '400px' }).observe(root);

  window.__viewers[root.id || 'v'] = { show, setExplode: v => { target = explode = v; slider.value = v * 100; applyExplode(v); }, camera, controls, renderer };
}
