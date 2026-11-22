'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Outline } from './logoShapes';
import {
  AUTO_ROTATE_AMPLITUDE,
  CROWN_PIVOT,
  OUTLINES,
  SPROUT_DEPTH,
  SPROUT_FORWARD,
  SPROUT_PIVOT,
  STREAK_DEPTH,
  STREAK_PIVOT,
  TRUNK_DEPTH,
  canopyDepth,
  clamp,
  entranceAt,
  groundDisc,
  sceneBounds,
} from './treeLayout';

/**
 * The Parasol logo cast in polished metal: the tree whose canopy shades a young
 * plant, rising out of the ground when the page opens and turning under the
 * pointer.
 *
 * Every part is the logo's own outline (traced into logoShapes.ts) extruded into
 * a solid with a rounded bevel, so the silhouette from the front is the logo
 * exactly: the rounded crown, the long sweep with its hooked tip, the fork in
 * the trunk, the amber band, the two-leaf sprout. The canopy is not a slab: it
 * is thick over the crown and thins along the sweep to a blade, so it has its
 * weight where the logo puts it and catches light differently along its length
 * as it turns.
 *
 * The metal is a matcap: a lit sphere baked into an image and looked up by the
 * view-space normal, which gives back a whole room of reflections with no lights
 * in the scene. It is painted on a canvas at start-up rather than fetched, so
 * the hero depends on no third-party image host.
 *
 * Where everything stands, and how far along its entrance it is, is decided in
 * treeLayout.ts without three.js, so the timing and the layout are under test.
 */

/** Brand colours: the tree in the logo's purple, the band and plant in its amber, the ground in earth. */
const TREE_PURPLE = '#8A4A9C';
const LOGO_AMBER = '#F6A623';
const GROUND_EARTH = '#C08A5E';

/** Radians the pointer turns the sculpture, per pixel of travel. */
const DRAG_SENSITIVITY = 0.008;

/*
 * How far the sculpture may turn from square on, either way. The logo reads
 * from the front; past this it is mostly edge.
 */
const MAX_TURN = Math.PI / 3.2;

/** Camera distance: far enough that the perspective stays gentle. */
const CAMERA_DISTANCE = 7;

/** Radians the sculpture is tipped toward the viewer, so the ground reads as a disc and not a line. */
const BASE_TILT = 0.12;

/** The rounded edge every extruded part gets. */
const BEVEL = { thickness: 0.035, size: 0.018, segments: 6 } as const;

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

  // The room: lighter above, darker below, like a studio ceiling and floor.
  const room = g.createLinearGradient(0, 0, 0, size);
  room.addColorStop(0, '#ffffff');
  room.addColorStop(0.46, '#cfcfcf');
  room.addColorStop(0.55, '#f2f2f2');
  room.addColorStop(0.75, '#9a9a9a');
  room.addColorStop(1, '#5e5e5e');
  g.fillStyle = room;
  g.fillRect(0, 0, size, size);

  // The key light, which is what makes a curved surface read as metal.
  const key = g.createRadialGradient(size * 0.34, size * 0.28, 0, size * 0.34, size * 0.28, size * 0.42);
  key.addColorStop(0, 'rgba(255,255,255,1)');
  key.addColorStop(0.35, 'rgba(255,255,255,0.5)');
  key.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = key;
  g.fillRect(0, 0, size, size);

  // The rim, where the surface turns away from the viewer.
  const rim = g.createRadialGradient(c, c, c * 0.6, c, c, c);
  rim.addColorStop(0, 'rgba(0,0,0,0)');
  rim.addColorStop(1, 'rgba(20,10,24,0.35)');
  g.fillStyle = rim;
  g.fillRect(0, 0, size, size);
  g.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The canopy's shade on the ground: a soft dark ellipse that fades to nothing. */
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
  shade.addColorStop(0, 'rgba(40,14,48,0.5)');
  shade.addColorStop(0.6, 'rgba(40,14,48,0.25)');
  shade.addColorStop(1, 'rgba(40,14,48,0)');
  g.fillStyle = shade;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * One part of the logo as a solid: its outline extruded, centred on z = 0 with
 * a depth that may vary along x, a rounded bevel all round, and moved so that
 * `pivot` is its origin (the point it grows and turns from).
 *
 * The extrusion is built one unit deep and then squeezed per vertex: the core
 * takes the depth at that x, the bevel keeps its own thickness, so a thin part
 * keeps the same rounded edge as a thick one.
 */
function extrudeOutline(
  outline: Outline,
  depthAt: (x: number) => number,
  pivot: { x: number; y: number },
): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    steps: 1,
    curveSegments: 1,
    bevelEnabled: true,
    bevelThickness: BEVEL.thickness,
    bevelSize: BEVEL.size,
    bevelSegments: BEVEL.segments,
  });
  const pos = raw.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const core = Math.max(0.01, depthAt(x) - 2 * BEVEL.thickness);
    let nz: number;
    if (z < 0) nz = -core / 2 + z;
    else if (z > 1) nz = core / 2 + (z - 1);
    else nz = (z - 0.5) * core;
    pos.setXYZ(i, x - pivot.x, pos.getY(i) - pivot.y, nz);
  }
  // Welded and re-shaded, so the bevel sweeps into the faces instead of breaking in steps.
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const geo = mergeVertices(raw, 1e-5);
  raw.dispose();
  geo.computeVertexNormals();
  return geo;
}

export type SceneConfig = {
  tint: string;
  accent: string;
  plant: string;
  ground: string;
  sway: number;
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

  private treeMat: THREE.MeshMatcapMaterial;
  private accentMat: THREE.MeshMatcapMaterial;
  private plantMat: THREE.MeshMatcapMaterial;
  private groundMat: THREE.MeshMatcapMaterial;
  private shadeMat: THREE.MeshBasicMaterial;
  private textures: THREE.Texture[] = [];
  private geometries: THREE.BufferGeometry[] = [];

  private ground = new THREE.Mesh();
  private trunk = new THREE.Mesh();
  private canopyGroup = new THREE.Group();
  private streakGroup = new THREE.Group();
  private sproutGroup = new THREE.Group();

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

    this.treeMat = new THREE.MeshMatcapMaterial({ color: new THREE.Color(cfg.tint), matcap });
    this.accentMat = new THREE.MeshMatcapMaterial({ color: new THREE.Color(cfg.accent), matcap });
    this.plantMat = new THREE.MeshMatcapMaterial({ color: new THREE.Color(cfg.plant), matcap });
    this.groundMat = new THREE.MeshMatcapMaterial({ color: new THREE.Color(cfg.ground), matcap });
    this.shadeMat = new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false, opacity: 0 });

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

  /** Everything that owns a buffer. Built once: the shape is the logo and does not change. */
  private build() {
    const bounds = sceneBounds();
    const disc = groundDisc();

    // Ground: a low earth disc, its top face at y = 0.
    this.ground = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(disc.radius, disc.radius * 0.96, 0.05, 96)),
      this.groundMat,
    );
    this.ground.position.set(disc.x, -0.025, 0);
    this.model.add(this.ground);

    // The canopy's shade, under the sweep, where the young plant stands.
    const shade = new THREE.Mesh(this.track(new THREE.PlaneGeometry(1, 1)), this.shadeMat);
    shade.rotation.x = -Math.PI / 2;
    shade.scale.set(disc.radius * 1.5, disc.radius * 0.9, 1);
    shade.position.set(SPROUT_PIVOT.x, 0.003, 0.05);
    shade.renderOrder = 1;
    this.model.add(shade);

    // Trunk with its fork, grown from the ground up.
    this.trunk = new THREE.Mesh(this.track(extrudeOutline(OUTLINES.trunk, () => TRUNK_DEPTH, { x: 0, y: 0 })), this.treeMat);
    this.model.add(this.trunk);

    // Canopy, opening from where the trunk meets it.
    const canopy = new THREE.Mesh(this.track(extrudeOutline(OUTLINES.canopy, canopyDepth, CROWN_PIVOT)), this.treeMat);
    this.canopyGroup.position.set(CROWN_PIVOT.x, CROWN_PIVOT.y, 0);
    this.canopyGroup.add(canopy);
    this.model.add(this.canopyGroup);

    // The amber band rides with the canopy and sweeps out along it from its root.
    const streak = new THREE.Mesh(
      this.track(extrudeOutline(OUTLINES.streak, () => STREAK_DEPTH, STREAK_PIVOT)),
      this.accentMat,
    );
    this.streakGroup.position.set(STREAK_PIVOT.x - CROWN_PIVOT.x, STREAK_PIVOT.y - CROWN_PIVOT.y, 0);
    this.streakGroup.add(streak);
    this.canopyGroup.add(this.streakGroup);

    // The young plant, a little in front of the trunk so it stays under the canopy as the tree turns.
    const sprout = new THREE.Mesh(
      this.track(extrudeOutline(OUTLINES.sprout, () => SPROUT_DEPTH, SPROUT_PIVOT)),
      this.plantMat,
    );
    this.sproutGroup.position.set(SPROUT_PIVOT.x, SPROUT_PIVOT.y, SPROUT_FORWARD);
    this.sproutGroup.add(sprout);
    this.model.add(this.sproutGroup);

    // The pivot turns about the middle of what the camera frames.
    this.model.position.set(-(bounds.minX + bounds.maxX) / 2, -(bounds.minY + bounds.maxY) / 2, 0);

    this.place();
    this.updateCamera();
  }

  /** Where every part stands this frame: its entrance, then its sway. */
  private place() {
    const e = entranceAt(this.elapsed, this.reducedMotion);
    const tiny = (v: number) => Math.max(0.001, v);
    const sway = clamp(this.cfg.sway, 0, 20, 4) * 0.004;

    this.ground.scale.set(tiny(e.ground), 1, tiny(e.ground));
    this.trunk.scale.set(1, tiny(e.trunk), 1);

    // The canopy unfolds sideways from a closed bud, and dips back to level.
    this.canopyGroup.scale.set(tiny(0.15 + 0.85 * e.canopy), tiny(e.canopy), 1);
    this.canopyGroup.rotation.z = (1 - Math.min(1, e.canopy)) * 0.45 + Math.sin(this.swayTime) * sway;

    this.streakGroup.scale.set(tiny(e.streak), tiny(0.4 + 0.6 * e.streak), 1);

    // The young plant sprouts last and sways less: it is sheltered.
    this.sproutGroup.scale.setScalar(tiny(e.sprout));
    this.sproutGroup.rotation.z = Math.sin(this.swayTime * 1.3 + 1) * sway * 0.6;

    // The shade arrives with the canopy that casts it.
    this.shadeMat.opacity = Math.min(1, e.canopy);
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
    const b = sceneBounds();
    const size = clamp(this.cfg.sizePercent, 40, 160, 100) / 100;
    const spanX = (b.width * 1.12) / size;
    const spanY = (b.height * 1.5) / size;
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
    this.cfg = cfg;
    this.treeMat.color.set(cfg.tint);
    this.accentMat.color.set(cfg.accent);
    this.plantMat.color.set(cfg.plant);
    this.groundMat.color.set(cfg.ground);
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
    const arrived = entranceAt(this.elapsed, this.reducedMotion).done;

    if (!this.isDragging) {
      const decay = Math.exp(-dt * 3);
      this.dragY += this.velY;
      this.dragX += this.velX;
      this.velX *= decay;
      this.velY *= decay;
    }

    if (!this.reducedMotion) {
      this.swayTime += dt * 1.1;
      if (arrived) this.idleTime += dt;
    }
    this.place();

    this.pivot.rotation.y = clamp(this.dragY + this.idleYaw(), -MAX_TURN, MAX_TURN, 0);
    this.pivot.rotation.x = BASE_TILT + clamp(this.dragX * 0.5, -0.25, 0.35, 0);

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
    for (const g of this.geometries) g.dispose();
    for (const m of [this.treeMat, this.accentMat, this.plantMat, this.groundMat, this.shadeMat]) m.dispose();
    for (const t of this.textures) t.dispose();
    this.renderer.dispose();
    if (el.parentNode === this.container) this.container.removeChild(el);
  }
}

export interface ParasolTreeProps {
  /** Metal tint of the trunk and canopy. Defaults to the logo's purple. */
  tint?: string;
  /** Metal tint of the band under the canopy. Defaults to the logo's amber. */
  accent?: string;
  /** Metal tint of the young plant. Defaults to the logo's amber. */
  plant?: string;
  /** Metal tint of the ground. Defaults to earth. */
  ground?: string;
  /** Sway strength, 0..20. 0 holds the tree still. */
  sway?: number;
  /** How much of the frame the sculpture fills, 40..160. */
  sizePercent?: number;
  /** Called when WebGL is unavailable, so the caller can show the static logo. */
  onFail?: () => void;
}

export default function ParasolTree({
  tint = TREE_PURPLE,
  accent = LOGO_AMBER,
  plant = LOGO_AMBER,
  ground = GROUND_EARTH,
  sway = 4,
  sizePercent = 100,
  onFail,
}: ParasolTreeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<TreeScene | null>(null);
  const cfgRef = useRef<SceneConfig>({ tint, accent, plant, ground, sway, sizePercent });
  cfgRef.current = { tint, accent, plant, ground, sway, sizePercent };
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
  }, [tint, accent, plant, ground, sway, sizePercent]);

  return <div ref={containerRef} className="hero-tree__canvas" />;
}
