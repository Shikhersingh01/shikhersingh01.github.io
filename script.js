'use strict';

const $ = selector => document.querySelector(selector);
const root = document.documentElement;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const menu = $('#navigation');
const toggle = $('#toggle');
const theme = $('#theme');
const links = [...menu.querySelectorAll('a')];

function applyTheme(dark) {
  root.dataset.theme = dark ? 'dark' : 'light';
  theme.setAttribute('aria-pressed', String(dark));
  $('meta[name="theme-color"]').content = dark ? '#111b2c' : '#ffffff';
}
applyTheme(root.dataset.theme === 'dark');
theme.onclick = () => {
  applyTheme(root.dataset.theme !== 'dark');
  try { localStorage.setItem('theme', root.dataset.theme); } catch {}
};
function setMenu(open) {
  toggle.setAttribute('aria-expanded', String(open));
  menu.classList.toggle('open', open);
  toggle.querySelector('use').setAttribute('href', open ? '#close' : '#menu');
}
toggle.onclick = () => {
  const open = !menu.classList.contains('open');
  setMenu(open);
  if (open) links[0].focus({ preventScroll: true });
};
document.addEventListener('click', e => {
  if (!toggle.contains(e.target) && menu.classList.contains('open')) setMenu(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && menu.classList.contains('open')) {
    setMenu(false);
    toggle.focus();
  }
});
$('header').addEventListener('focusout', e => {
  if (e.relatedTarget && !$('header').contains(e.relatedTarget)) setMenu(false);
});
matchMedia('(max-width: 900px)').onchange = () => setMenu(false);

const sections = links.map(link => $(link.hash));
function syncNavigation() {
  const bottom = innerHeight + scrollY >= root.scrollHeight - 3;
  const active = bottom ? sections.at(-1) : sections.filter(s => s.getBoundingClientRect().top <= innerHeight * .35).at(-1);
  const link = links[sections.indexOf(active)] || links[0];
  if (!link.hasAttribute('aria-current')) {
    menu.querySelector('[aria-current]')?.removeAttribute('aria-current');
    link.setAttribute('aria-current', 'location');
  }
}
addEventListener('scroll', syncNavigation, { passive: true });
addEventListener('resize', syncNavigation);
addEventListener('load', syncNavigation);

if ('IntersectionObserver' in window && !motion.matches) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('entered');
      observer.unobserve(entry.target);
    }
  });
  document.querySelectorAll('.reveal').forEach(section => observer.observe(section));
}

$('#year').textContent = new Date().getFullYear();
let feedbackTimer;
$('#copy').onclick = async () => {
  const email = $('#email');
  try {
    await navigator.clipboard.writeText(email.textContent.trim());
    $('#feedback').textContent = 'Email copied';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(email);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    $('#feedback').textContent = 'Email selected. Use your device’s Copy command.';
  }
  clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => { $('#feedback').textContent = ''; }, 3500);
};

const portrait = $('#studio img');
portrait.onerror = () => portrait.remove();
if (portrait.complete && !portrait.naturalWidth) portrait.remove();

async function initAvatar() {
  if (location.protocol === 'file:' || !window.WebGL2RenderingContext || !HTMLScriptElement.supports?.('importmap')) return;
  const file = await fetch('assets/my_avatar.glb');
  if (!file.ok) return;
  const data = await file.arrayBuffer();
  if (new DataView(data).getUint32(0, true) !== 0x46546c67) return;
  const [THREE, { GLTFLoader }, { OrbitControls }] = await Promise.all([
    import('three'), import('three/addons/loaders/GLTFLoader.js'), import('three/addons/controls/OrbitControls.js')
  ]);
  const { scene: model } = await new GLTFLoader().parseAsync(data, new URL('./assets/', location.href).href);
  const studio = $('#studio'), view = $('#view');
  // Lower straight arms on T-pose exports without changing an already posed rig.
  model.traverse(bone => {
    if (!bone.isBone || !/(left|right)(upper)?arm$/i.test(bone.name)) return;
    const elbow = bone.children.find(child => child.isBone && /forearm|lowerarm/i.test(child.name));
    if (!elbow) return;
    const arm = elbow.getWorldPosition(new THREE.Vector3()).sub(bone.getWorldPosition(new THREE.Vector3())).normalize();
    if (Math.abs(arm.x) < .94) return;
    const target = new THREE.Vector3(Math.sign(arm.x) * .17, -.98, .05).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(arm, target);
    const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
  });
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model, true);
  const size = bounds.getSize(new THREE.Vector3());
  if (!(size.y > 0 && Number.isFinite(size.y))) return;
  const center = bounds.getCenter(new THREE.Vector3());
  let head;
  model.traverse(node => {
    if (node.isBone && /head$/i.test(node.name)) head = node.getWorldPosition(new THREE.Vector3());
  });
  // Crop a full-body rig to head and shoulders. Keep bust exports in frame.
  const headRatio = head ? (bounds.max.y - head.y) / size.y : 0;
  const crop = headRatio > .05 ? THREE.MathUtils.clamp(headRatio * 2.45, .29, 1.15)
    : size.y > size.z * 3 ? .34 : 1.12;
  const frame = size.y * crop;
  const subject = new THREE.Group();
  subject.scale.setScalar(1/frame);
  model.position.sub(new THREE.Vector3(head?.x ?? center.x, bounds.max.y - frame * .42, head?.z ?? center.z));
  subject.add(model);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, .01, 60);
  camera.position.set(0, 0, 1.95);
  scene.add(subject, new THREE.HemisphereLight(0xffffff, 0xc6d2ed, 1.25));
  function studioLight(color, intensity, x, y, z) {
    const light = new THREE.DirectionalLight(color, intensity);
    light.position.set(x,y,z);
    scene.add(light);
  }
  studioLight(0xfff4ea, 2.05, -3, 4, 5);
  studioLight(0xe5efff, 1.05, 4, 1, 3);
  studioLight(0xf0f5ff, 2.1, 1, 3, -4);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '3D portrait of Shikher Singh. Drag or use left and right arrow keys to rotate. Press Home to reset.');
  const controls = new OrbitControls(camera, canvas);
  canvas.style.touchAction = 'pan-y';
  controls.enableZoom = controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = .085;
  controls.rotateSpeed = .38;
  controls.minPolarAngle = Math.PI * .45;
  controls.maxPolarAngle = Math.PI * .55;
  controls.minAzimuthAngle = -1.2;
  controls.maxAzimuthAngle = 1.2;
  let x = 0, y = 0, angle = 0, dragging = false, visible = true, active = true, raf = 0;
  const reset = () => { x = y = 0; };
  controls.addEventListener('start', () => { dragging = true; reset(); });
  controls.addEventListener('end', () => { dragging = false; });
  canvas.onpointermove = e => {
    if (dragging || motion.matches || e.pointerType !== 'mouse') return;
    const rect = canvas.getBoundingClientRect();
    x = ((e.clientX - rect.left) / rect.width - .5) * .34;
    y = ((e.clientY - rect.top) / rect.height - .5) * .13;
  };
  canvas.onpointerleave = reset;
  canvas.onkeydown = e => {
    if (!['ArrowLeft','ArrowRight','Home'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'Home') { controls.reset(); angle = 0; reset(); }
    else angle = THREE.MathUtils.clamp(angle + (e.key === 'ArrowRight' ? .14 : -.14), -1.1, 1.1);
  };
  const resize = new ResizeObserver(() => {
    const side = studio.clientWidth;
    renderer.setSize(side, side, false);
  });
  resize.observe(studio);
  function draw(time) {
    const still = motion.matches;
    const t = time * .001;
    subject.rotation.y += (angle + (still ? 0 : x) - subject.rotation.y) * (still ? 1 : .055);
    subject.rotation.x += ((still ? 0 : y) - subject.rotation.x) * (still ? 1 : .055);
    subject.position.y = still ? 0 : Math.sin(t * 1.4) * .005;
    controls.enableDamping = !still;
    controls.update();
    renderer.render(scene, camera);
    raf = requestAnimationFrame(draw);
  }
  function sync() {
    cancelAnimationFrame(raf);
    if (visible && active && !document.hidden) raf = requestAnimationFrame(draw);
  }
  const visibility = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
  visibility.observe(studio);
  document.addEventListener('visibilitychange', sync);
  view.onclick = () => {
    active = !active;
    canvas.hidden = !active;
    studio.classList.toggle('is-3d', active);
    view.textContent = active ? 'View photo' : 'View 3D avatar';
    sync();
  };
  canvas.addEventListener('webglcontextlost', () => {
    active = false;
    sync();
    resize.disconnect();
    visibility.disconnect();
    document.removeEventListener('visibilitychange', sync);
    controls.dispose();
    canvas.remove();
    view.hidden = true;
    studio.classList.remove('is-3d');
  });
  renderer.setSize(studio.clientWidth, studio.clientWidth, false);
  renderer.render(scene, camera);
  studio.append(canvas);
  studio.classList.add('is-3d');
  view.hidden = false;
  sync();
}
initAvatar().catch(() => { /* The portrait stays visible until a model renders successfully. */ });
