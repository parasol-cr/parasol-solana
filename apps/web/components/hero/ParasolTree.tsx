'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  AUTO_ROTATE_AMPLITUDE,
  CROWN,
  MAX_ROWS,
  OUTER_LEAF_LENGTH,
  SPROUT,
  TREE_DEFAULTS,
  canopyLeaves,
  clamp,
  entranceAt,
  groundDisc,
  rowDroop,
  sceneBounds,
  settingsFor,
  sweepFactor,
  trunkPoint,
  type TreeConfig,
} from './treeLayout';

/**
 * The Parasol logo cast in polished metal: a tree whose canopy shades a young
 * plant, rising out of the ground when the page opens and turning under the
 * pointer.
 *
 * Every leaf, in the canopy and on the young plant, comes off one parametric
 * sheet: a grid of points whose width follows a sine along its length, whose
 * tip bends as the square of it, and whose cross-section is cupped. Each leaf is
 * that same sheet with a different matrix, drawn as one InstancedMesh, so the
 * whole canopy is a single draw call and Leaves and Rows are props rather than a
 * re-export of a model.
 *
 * The metal is a matcap: a lit sphere baked into an image and looked up by the
 * view-space normal, which gives back a whole room of reflections with no lights
 * in the scene. It is painted on a canvas at start-up rather than fetched, so
 * the hero depends on no third-party image host.
 *
 * Where everything stands (and how far along its entrance it is) is decided in
 * treeLayout.ts, without three.js, so the shape of the logo is under test.
 */

/** Brand colours from the logo: the cream of the tree and the amber of the young plant. */
const LOGO_CREAM = '#F6ECDB';
const LOGO_AMBER = '#F2A51F';

/** How many points a leaf is built from. Enough for a smooth silhouette. */
const LEAF_SEGMENTS_LENGTH = 14;
const LEAF_SEGMENTS_WIDTH = 7;

/** Radians the pointer turns the sculpture, per pixel of travel. */
const DRAG_SENSITIVITY = 0.008;

/*
 * How far the sculpture may turn from square on, either way. The logo reads
 * from the side; past this the trunk swings in front of the young plant.
 */
const MAX_TURN = Math.PI / 3;

/** Camera distance. Far enough that the perspective stays gentle, close enough to give the ground depth. */
const CAMERA_DISTANCE = 7;

/** Radians the sculpture is tipped toward the viewer, so the ground reads as a disc and not a line. */
const BASE_TILT = 0.05;

/** A leaf before it unfolds stands nearly upright: the canopy opens from a closed bud. */
const BUD_ANGLE = 1.2;

/**
 * A polished-metal matcap painted on a canvas: bright key light top left, a
 * soft horizon band, and a darker rim. Grey, so the material colour tints it.
 */
function paintMatcap(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return null;

  const c = size / 2;
  g.save();
  g.beginPath();
  g.arc(c, c, c, 0, Math.PI * 2);
  g.clip();

  // The room: lighter above, darker below, like a studio floor and ceiling.
  const room = g.createLinearGradient(0, 0, 0, size);
  room.addColorStop(0, '#ffffff');
  room.addColorStop(0.46, '#d4d4d4');
  room.addColorStop(0.55, '#f4f4f4');
  room.addColorStop(0.75, '#a2a2a2');
  room.addColorStop(1, '#6e6e6e');
  g.fillStyle = room;
  g.fillRect(0, 0, size, size);

  // The key light, which is what makes a curved sheet read as metal.
  const key = g.createRadialGradient(size * 0.34, size * 0.28, 0, size * 0.34, size * 0.28, size * 0.42);
  key.addColorStop(0, 'rgba(255,255,255,1)');
  key.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  key.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = key;
  g.fillRect(0, 0, size, size);

  // The rim, where the surface turns away from the viewer.
  const rim = g.createRadialGradient(c, c, c * 0.62, c, c, c);
  rim.addColorStop(0, 'rgba(0,0,0,0)');
  rim.addColorStop(1, 'rgba(20,20,24,0.28)');
  g.fillStyle = rim;
  g.fillRect(0, 0, size, size);
  g.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The canopy's shade on the ground, as a soft dark disc that fades to nothing. */
function paintShade(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const c = size / 2;
  const shade = g.createRadialGradient(c, c, 0, c, c, c);
  shade.addColorStop(0, 'rgba(30,18,40,0.55)');
  shade.addColorStop(0.6, 'rgba(30,18,40,0.3)');
  shade.addColorStop(1, 'rgba(30,18,40,0)');
  g.fillStyle = shade;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * One leaf, as a parametric sheet. Length runs along +X, width across Z, and
 * the sheet cups and bends in Y. A positive cup lifts the edges (a bowl, like
 * the young plant's leaves); a negative one drops them (a dome, like the
 * canopy's).
 */
function buildLeaf(length: number, width: number, curl: number, cup: number): THREE.BufferGeometry {
  const nu = LEAF_SEGMENTS_LENGTH;
  const nv = LEAF_SEGMENTS_WIDTH;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let iu = 0; iu <= nu; iu++) {
    const u = iu / nu;
    // Widest a little past the middle and closed at both ends; raised to less
    // than one so the tip comes to a point rather than a rounded stub.
    const halfWidth = width * 0.5 * Math.pow(Math.sin(Math.PI * u), 0.72);
    // Bending as the square keeps the base flat at the crown and puts the
    // curve out at the tip, where a real leaf has it.
    const bend = -curl * u * u;
    for (let iv = 0; iv <= nv; iv++) {
      const v = (iv / nv) * 2 - 1;
      positions.push(u * length, bend + cup * v * v * width, v * halfWidth);
    }
  }

  for (let iu = 0; iu < nu; iu++) {
    for (let iv = 0; iv < nv; iv++) {
      const a = iu * (nv + 1) + iv;
      const b = a + nv + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  // Smooth, not flat: faceting a curved sheet breaks every highlight into steps.
  geo.computeVertexNormals();
  return geo;
}

/**
 * A tube swept along a curve given point by point, tapering toward its top.
 * Rings are cut in the horizontal plane rather than square to the curve: the
 * trunk and the young plant's stem are near enough to upright that the
 * difference is a fraction of their width.
 */
function buildTube(
  at: (f: number) => { x: number; y: number; z: number },
  radiusAt: (f: number) => number,
  rings = 28,
  sides = 16,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const f = i / rings;
    const p = at(f);
    const r = radiusAt(f);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      positions.push(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j;
      const b = a + sides + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export type SceneConfig = TreeConfig & {
  tint: string;
  accent: string;
  sizePercent: number;
};

class TreeScene {
  private container: HTMLElement;
  private cfg: SceneConfig;
  private reducedMotion: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  /** Turned by the pointer, about the middle of the sculpture. */
  private pivot = new THREE.Group();
  /** Offset so the sculpture's middle sits on the pivot. */
  private model = new THREE.Group();

  private cream: THREE.MeshMatcapMaterial;
  private amber: THREE.MeshMatcapMaterial;
  private shadeMaterial: THREE.MeshBasicMaterial;
  private textures: THREE.Texture[] = [];
  private geometries: THREE.BufferGeometry[] = [];

  private ground: THREE.Mesh | null = null;
  private shade: THREE.Mesh | null = null;
  private trunk: THREE.Mesh | null = null;
  private crown: THREE.Mesh | null = null;
  private canopy: THREE.InstancedMesh | null = null;
  private underside: THREE.InstancedMesh | null = null;
  private sprout = new THREE.Group();

  /*
   * Scratch, held rather than made: the placement runs every frame over every
   * leaf, and allocating inside it hands the collector thousands of objects a
   * second for nothing.
   */
  private matrix = new THREE.Matrix4();
  private quat = new THREE.Quaternion();
  private tmpQuat = new THREE.Quaternion();
  private scaleVec = new THREE.Vector3();
  private posVec = new THREE.Vector3();
  private xAxis = new THREE.Vector3(1, 0, 0);
  private yAxis = new THREE.Vector3(0, 1, 0);
  private zAxis = new THREE.Vector3(0, 0, 1);

  private elapsed = 0;
  private swayTime = 0;
  private idleTime = 0;
  private userTurned = false;
  private dragX = 0;
  private dragY = 0;
  private velX = 0;
  private velY = 0;
  private isDragging = false;
  private lastX = 0;
  private lastY = 0;

  private width = 1;
  private height = 1;
  private frameId = 0;
  private lastT = 0;
  private visible = true;
  private disposed = false;

  constructor(container: HTMLElement, cfg: SceneConfig, reducedMotion: boolean) {
    this.container = container;
    this.cfg = cfg;
    this.reducedMotion = reducedMotion;

    // Throws when there is no WebGL; the caller falls back to the static logo.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    const el = this.renderer.domElement;
    el.style.position = 'absolute';
    el.style.inset = '0';
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.cursor = 'grab';
    // Vertical swipes still scroll the page on touch screens; sideways ones turn the tree.
    el.style.touchAction = 'pan-y';
    container.appendChild(el);

    const matcap = paintMatcap();
    const shade = paintShade();
    if (matcap) this.textures.push(matcap);
    if (shade) this.textures.push(shade);

    // Both faces: a leaf is a sheet with no thickness, and its back is in view as it turns.
    this.cream = new THREE.MeshMatcapMaterial({ color: new THREE.Color(cfg.tint), matcap, side: THREE.DoubleSide });
    this.amber = new THREE.MeshMatcapMaterial({ color: new THREE.Color(cfg.accent), matcap, side: THREE.DoubleSide });
    this.shadeMaterial = new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false, opacity: 0 });

    this.pivot.add(this.model);
    this.scene.add(this.pivot);
    this.build();

    el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  private track<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private clearModel() {
    this.canopy?.dispose();
    this.underside?.dispose();
    for (const g of this.geometries) g.dispose();
    this.geometries = [];
    this.model.clear();
    this.sprout = new THREE.Group();
  }

  /** Everything that owns a buffer. Called at start and when a shape prop moves. */
  private build() {
    this.clearModel();
    const S = settingsFor(this.cfg);
    const bounds = sceneBounds(this.cfg);
    const disc = groundDisc(this.cfg);

    // Ground: a thin metal disc, its top face at y = 0.
    const ground = new THREE.Mesh(this.track(new THREE.CylinderGeometry(disc.radius, disc.radius * 0.97, 0.03, 96)), this.cream);
    ground.position.set(disc.x, -0.015, 0);
    this.ground = ground;
    this.model.add(ground);

    // The canopy's shade, centred where the canopy reaches furthest over the young plant.
    const shadeSize = disc.radius * 1.9;
    const shade = new THREE.Mesh(this.track(new THREE.PlaneGeometry(shadeSize, shadeSize)), this.shadeMaterial);
    shade.rotation.x = -Math.PI / 2;
    shade.position.set(CROWN.x + 0.18, 0.003, 0);
    shade.renderOrder = 1;
    this.shade = shade;
    this.model.add(shade);

    // Trunk: a tapered, gently bowed tube with a flared foot, grown from the ground up.
    const trunk = new THREE.Mesh(
      this.track(
        buildTube(
          (f) => {
            const p = trunkPoint(f);
            return { x: p.x, y: p.y, z: 0 };
          },
          (f) => 0.1 * (1 - 0.4 * f) + 0.08 * Math.pow(1 - f, 6),
        ),
      ),
      this.cream,
    );
    this.trunk = trunk;
    this.model.add(trunk);

    // Crown: where every leaf's base meets, and what hides the trunk's open top.
    const crown = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.1, 24, 16)), this.cream);
    crown.position.set(CROWN.x, CROWN.y, 0);
    this.crown = crown;
    this.model.add(crown);

    // Canopy: every row off one leaf sheet, domed (edges down) and bending at the tip.
    const leafGeo = this.track(buildLeaf(1, S.leafWidth, 0.06, -0.16));
    const canopy = new THREE.InstancedMesh(leafGeo, this.cream, S.leaves * S.rows);
    // The matrices place every leaf, so three cannot find this mesh from its geometry.
    canopy.frustumCulled = false;
    this.canopy = canopy;
    this.model.add(canopy);

    // The amber underside of the logo's canopy: a narrower row tucked beneath the outer one.
    const underGeo = this.track(buildLeaf(1, S.leafWidth * 0.55, 0.06, -0.1));
    const underside = new THREE.InstancedMesh(underGeo, this.amber, S.leaves);
    underside.frustumCulled = false;
    this.underside = underside;
    this.model.add(underside);

    // Young plant: a short stem and two cupped leaves opening in a V, as in the logo.
    const stem = new THREE.Mesh(
      this.track(
        buildTube(
          (f) => ({ x: Math.sin(f * Math.PI) * 0.015, y: f * SPROUT.stem, z: 0 }),
          (f) => 0.022 * (1 - 0.3 * f) + 0.01 * Math.pow(1 - f, 4),
          12,
          10,
        ),
      ),
      this.amber,
    );
    this.sprout.add(stem);
    const sproutLeafGeo = this.track(buildLeaf(SPROUT.leaf, SPROUT.leaf * 0.62, -0.03, 0.18));
    for (const side of [0, Math.PI]) {
      const leaf = new THREE.Mesh(sproutLeafGeo, this.amber);
      leaf.position.set(0, SPROUT.stem * 0.92, 0);
      // Rolled about its own reach so it opens toward the viewer, then tipped up and out.
      leaf.rotation.set(1.05, side, 0.62, 'YZX');
      this.sprout.add(leaf);
    }
    this.sprout.position.set(SPROUT.x, 0, SPROUT.z);
    this.model.add(this.sprout);

    // The pivot turns about the middle of what the camera frames.
    this.model.position.set(-(bounds.minX + bounds.maxX) / 2, -(bounds.minY + bounds.maxY) / 2, 0);

    this.placeAll();
    this.updateCamera();
  }

  /**
   * Where every part stands this frame: its entrance, its sway. Written each
   * frame rather than once at build, because the sway is a thing the leaves do,
   * not a thing the tree does.
   */
  private placeAll() {
    const S = settingsFor(this.cfg);
    const e = entranceAt(this.elapsed, S.rows, this.reducedMotion);

    if (this.ground) this.ground.scale.set(Math.max(0.001, e.ground), 1, Math.max(0.001, e.ground));
    if (this.trunk) this.trunk.scale.set(1, Math.max(0.001, e.trunk), 1);
    if (this.crown) this.crown.scale.setScalar(Math.max(0.001, e.crown));

    const canopy = this.canopy;
    if (canopy) {
      const leaves = canopyLeaves(this.cfg);
      leaves.forEach((leaf, i) => {
        const open = e.rows[leaf.row] ?? 1;
        /*
         * The phase comes from where the leaf stands and nothing else, not from
         * its row: every row at one side of the tree lifts by the same amount at
         * the same moment, so the gap between rows is a constant the sway cannot
         * close and the rows never pass through each other.
         */
        const wobble = Math.sin(this.swayTime + leaf.around);
        const tip = BUD_ANGLE + (-leaf.droop - BUD_ANGLE) * open + wobble * S.sway;
        this.composeLeaf(leaf.around, tip, wobble * Math.min(S.sway * 0.35, 0.12), leaf.drop);
        this.scaleVec.setScalar(Math.max(0.001, leaf.length * (0.25 + 0.75 * open)));
        this.matrix.compose(this.posVec, this.quat, this.scaleVec);
        canopy.setMatrixAt(i, this.matrix);
      });
      canopy.instanceMatrix.needsUpdate = true;
    }

    const underside = this.underside;
    if (underside) {
      const outer = rowDroop(1) + 0.16;
      for (let p = 0; p < S.leaves; p++) {
        const around = ((p + 0.25) / S.leaves) * Math.PI * 2;
        const open = e.underside;
        const wobble = Math.sin(this.swayTime + around);
        const tip = BUD_ANGLE + (-outer - BUD_ANGLE) * open + wobble * S.sway;
        this.composeLeaf(around, tip, 0, -0.06);
        const length = OUTER_LEAF_LENGTH * 0.86 * sweepFactor(around);
        this.scaleVec.setScalar(Math.max(0.001, length * open));
        this.matrix.compose(this.posVec, this.quat, this.scaleVec);
        underside.setMatrixAt(p, this.matrix);
      }
      underside.instanceMatrix.needsUpdate = true;
    }

    // The young plant sprouts last and sways less: it is sheltered.
    this.sprout.scale.setScalar(Math.max(0.001, e.sprout));
    this.sprout.rotation.z = Math.sin(this.swayTime * 1.3 + 1) * S.sway * 0.25;

    // The shade arrives with the canopy that casts it.
    const canopyOpen = e.rows.reduce((a, b) => a + b, 0) / Math.max(1, e.rows.length);
    this.shadeMaterial.opacity = canopyOpen;
  }

  /** Spin about the trunk, tip below the horizontal, roll about the leaf's own reach. */
  private composeLeaf(around: number, tip: number, roll: number, drop: number) {
    this.quat.setFromAxisAngle(this.yAxis, around);
    this.tmpQuat.setFromAxisAngle(this.zAxis, tip);
    this.quat.multiply(this.tmpQuat);
    this.tmpQuat.setFromAxisAngle(this.xAxis, roll);
    this.quat.multiply(this.tmpQuat);
    this.posVec.set(CROWN.x, CROWN.y + drop, 0);
  }

  private onPointerDown = (e: PointerEvent) => {
    this.isDragging = true;
    if (!this.userTurned) {
      // Carry the idle turn into the drag so the tree does not jump under the pointer.
      this.dragY += this.idleYaw();
      this.userTurned = true;
    }
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.renderer.domElement.style.cursor = 'grabbing';
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.dragY += dx * DRAG_SENSITIVITY;
    this.dragX += dy * DRAG_SENSITIVITY;
    // Kept, so the tree carries on turning after the pointer lets go.
    this.velY = dx * DRAG_SENSITIVITY;
    this.velX = dy * DRAG_SENSITIVITY;
  };

  private onPointerUp = () => {
    if (!this.isDragging) return;
    this.isDragging = false;
    this.renderer.domElement.style.cursor = 'grab';
  };

  private idleYaw() {
    if (this.reducedMotion || this.userTurned) return 0;
    return AUTO_ROTATE_AMPLITUDE * Math.sin(this.idleTime * 0.45);
  }

  setVisible(visible: boolean) {
    this.visible = visible;
    // Resume without a jump: the frame clock restarts from now.
    this.lastT = performance.now();
  }

  start() {
    this.lastT = performance.now();
    const loop = () => {
      this.frameId = requestAnimationFrame(loop);
      this.step();
    };
    loop();
  }

  setSize(width: number, height: number) {
    if (this.disposed || width <= 0 || height <= 0) return;
    this.renderer.setSize(width, height, false);
    this.width = width;
    this.height = height;
    this.updateCamera();
  }

  /** Framed on the whole sculpture; the canopy's width is what has to fit. */
  private updateCamera() {
    const aspect = Math.max(1, this.width) / Math.max(1, this.height);
    const b = sceneBounds(this.cfg);
    const size = clamp(this.cfg.sizePercent, 40, 160, 100) / 100;
    // Room for the turn: at the clamp, depth swings into the frame as width.
    const spanX = (b.width * 1.04) / size;
    const spanY = ((b.maxY - b.minY) * 1.7) / size;
    const visibleHeight = Math.max(spanY, spanX / aspect);

    this.camera.aspect = aspect;
    this.camera.position.set(0, 0, CAMERA_DISTANCE);
    this.camera.lookAt(0, 0, 0);
    this.camera.fov = 2 * Math.atan(visibleHeight / 2 / CAMERA_DISTANCE) * (180 / Math.PI);
    this.camera.near = 0.1;
    this.camera.far = CAMERA_DISTANCE + 20;
    this.camera.updateProjectionMatrix();
  }

  updateConfig(cfg: SceneConfig) {
    if (this.disposed) return;
    const prev = this.cfg;
    this.cfg = cfg;
    this.cream.color.set(cfg.tint);
    this.amber.color.set(cfg.accent);
    // Only the props that own geometry rebuild it; a colour change must not reallocate the canopy.
    if (cfg.canopyLeaves !== prev.canopyLeaves || cfg.rows !== prev.rows) this.build();
    this.updateCamera();
  }

  private step() {
    if (this.disposed || !this.visible) return;
    const now = performance.now();
    let dt = (now - this.lastT) / 1000;
    this.lastT = now;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    // A returning tab must not spin the tree through a dozen turns.
    if (dt > 0.1) dt = 0.1;

    this.elapsed += dt;
    const S = settingsFor(this.cfg);
    const arrived = entranceAt(this.elapsed, S.rows, this.reducedMotion).done;

    if (!this.isDragging) {
      const decay = Math.exp(-dt * 3);
      this.dragY += this.velY;
      this.dragX += this.velX;
      this.velX *= decay;
      this.velY *= decay;
    }

    if (!this.reducedMotion) {
      if (S.sway > 0.0001) this.swayTime += dt * 1.1;
      if (arrived) this.idleTime += dt;
    }
    this.placeAll();

    this.pivot.rotation.y = clamp(this.dragY + this.idleYaw(), -MAX_TURN, MAX_TURN, 0);
    this.pivot.rotation.x = BASE_TILT + clamp(this.dragX * 0.5, -MAX_TURN / 3, MAX_TURN / 3, 0);

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.clearModel();
    this.cream.dispose();
    this.amber.dispose();
    this.shadeMaterial.dispose();
    for (const t of this.textures) t.dispose();
    this.renderer.dispose();
    if (el.parentNode === this.container) this.container.removeChild(el);
  }
}

export interface ParasolTreeProps {
  /** Metal tint of the tree and ground. Defaults to the logo's cream. */
  tint?: string;
  /** Metal tint of the young plant and the canopy's underside. Defaults to the logo's amber. */
  accent?: string;
  canopyLeaves?: number;
  rows?: number;
  sway?: number;
  /** How much of the frame the sculpture fills, 40..160. */
  sizePercent?: number;
  /** Called when WebGL is unavailable, so the caller can show the static logo. */
  onFail?: () => void;
}

export default function ParasolTree({
  tint = LOGO_CREAM,
  accent = LOGO_AMBER,
  canopyLeaves: leaves = TREE_DEFAULTS.canopyLeaves,
  rows = TREE_DEFAULTS.rows,
  sway = TREE_DEFAULTS.sway,
  sizePercent = 100,
  onFail,
}: ParasolTreeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<TreeScene | null>(null);
  const cfg: SceneConfig = {
    tint,
    accent,
    canopyLeaves: leaves,
    rows: Math.min(rows, MAX_ROWS),
    sway,
    sizePercent,
  };
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const failRef = useRef(onFail);
  failRef.current = onFail;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let scene: TreeScene;
    try {
      scene = new TreeScene(container, cfgRef.current, reduced);
    } catch {
      failRef.current?.();
      return;
    }
    sceneRef.current = scene;
    scene.setSize(container.clientWidth, container.clientHeight);
    scene.start();

    const ro = new ResizeObserver(() => scene.setSize(container.clientWidth, container.clientHeight));
    ro.observe(container);
    // Off screen, the tree stops drawing; its entrance waits until it is seen.
    const io = new IntersectionObserver(([entry]) => scene.setVisible(entry?.isIntersecting ?? true));
    io.observe(container);
    return () => {
      ro.disconnect();
      io.disconnect();
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.updateConfig(cfgRef.current);
  }, [tint, accent, leaves, rows, sway, sizePercent]);

  return <div ref={containerRef} className="hero-tree__canvas" />;
}
