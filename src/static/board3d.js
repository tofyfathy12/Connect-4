import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const EMPTY = 0;
const COMPUTER = 1;
const HUMAN = 2;

const CELL_PITCH = 1.22;
const HOLE_RADIUS = 0.46;
const DISC_RADIUS = 0.44;
const DISC_THICKNESS = 0.22;
const PLATE_THICKNESS = 0.11;
const PLATE_GAP = 0.28;
const GRAVITY = 42;

const COLORS = {
  red: { base: 0xef4444, rim: 0xb91c1c, emissive: 0x7f1d1d, roughness: 0.34 },
  yellow: { base: 0xfacc15, rim: 0xa16207, emissive: 0x713f12, roughness: 0.42 },
  board: 0x1e3a5f,
  boardDark: 0x0f2744,
  ground: 0x0c1824,
};

export class Connect4Board3D {
  constructor({ canvas, container, rows, cols, onColumnSelect, onColumnHover, onDiscLand }) {
    this.canvas = canvas;
    this.container = container;
    this.rows = rows;
    this.cols = cols;
    this.onColumnSelect = onColumnSelect;
    this.onColumnHover = onColumnHover;
    this.onDiscLand = onDiscLand;

    this.humanColor = "red";
    this.canPlay = true;
    this.heights = new Array(cols).fill(0);
    this.hoveredCol = null;
    this.discMeshes = new Map();
    this.fallingDiscs = [];
    this.columnHitboxes = [];

    this.pointerDownPos = null;
    this.pointerNdc = new THREE.Vector2(-99, -99);
    this.raycaster = new THREE.Raycaster();
    this.lastTime = performance.now();

    this._initScene();
    this._buildBoardMesh();
    this._buildPreviewDisc();
    this._bindEvents();
    this._animate();
  }

  _boardWidth() {
    return this.cols * CELL_PITCH + 0.6;
  }

  _boardHeight() {
    return this.rows * CELL_PITCH + 0.55;
  }

  _colToX(col) {
    return (col - (this.cols - 1) / 2) * CELL_PITCH;
  }

  _rowToY(row) {
    return (row + 0.5) * CELL_PITCH + 0.38;
  }

  _initScene() {
    const width = this.container.clientWidth || 720;
    const height = this.container.clientHeight || 440;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(COLORS.ground);
    this.scene.fog = new THREE.FogExp2(0x0c1824, 0.018);

    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 120);
    this.defaultCamPos = new THREE.Vector3(0, this._boardHeight() * 0.62, 19.5);
    this.defaultTarget = new THREE.Vector3(0, this._boardHeight() * 0.46, 0);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.copy(this.defaultTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 13;
    this.controls.maxDistance = 28;
    this.controls.minPolarAngle = Math.PI * 0.18;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minAzimuthAngle = -Math.PI * 0.38;
    this.controls.maxAzimuthAngle = Math.PI * 0.38;
    this.controls.update();

    const hemiLight = new THREE.HemisphereLight(0x4a6fa5, 0x0a1628, 0.6);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xdce8ff, 1.6);
    keyLight.position.set(5.5, 11.5, 8.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 30;
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -2;
    keyLight.shadow.bias = -0.0008;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x6a9fd8, 0.5);
    rimLight.position.set(-6, 5, -6);
    this.scene.add(rimLight);

    const fillLight = new THREE.PointLight(0x4488cc, 0.45, 22);
    fillLight.position.set(0, 1.5, 6);
    this.scene.add(fillLight);

    const warmAccent = new THREE.PointLight(0xff9e5e, 0.55, 24);
    warmAccent.position.set(7.5, 3.5, -5);
    this.scene.add(warmAccent);

    this._buildEnvironment();

    this.discGroup = new THREE.Group();
    this.scene.add(this.discGroup);
  }

  _buildEnvironment() {
    // Gradient sky dome so the background has depth instead of a flat color
    const skyGeo = new THREE.SphereGeometry(55, 32, 24);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x070e18) },
        midColor: { value: new THREE.Color(0x132842) },
        bottomColor: { value: new THREE.Color(0x1b3452) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col = mix(bottomColor, midColor, smoothstep(-0.15, 0.25, h));
          col = mix(col, topColor, smoothstep(0.25, 0.85, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    // Matte slate tabletop surface receiving soft shadows
    const tableGeo = new THREE.CircleGeometry(28, 64);
    const tableMat = new THREE.MeshStandardMaterial({
      color: 0x0f1d2e,
      roughness: 0.82,
      metalness: 0.08,
    });
    const table = new THREE.Mesh(tableGeo, tableMat);
    table.rotation.x = -Math.PI / 2;
    table.position.y = 0;
    table.receiveShadow = true;
    this.scene.add(table);

    // Subtle tabletop ring around the board
    const ringGeo = new THREE.RingGeometry(5.6, 5.72, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    });
    const tableRing = new THREE.Mesh(ringGeo, ringMat);
    tableRing.rotation.x = -Math.PI / 2;
    tableRing.position.y = 0.005;
    this.scene.add(tableRing);

    // Gentle drifting ambient particles
    this.reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    const count = 75;
    const positions = new Float32Array(count * 3);
    this.particleSeeds = [];
    for (let i = 0; i < count; i += 1) {
      const x = (Math.random() - 0.5) * 26;
      const y = 0.6 + Math.random() * 13;
      const z = -2 - Math.random() * 16;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      this.particleSeeds.push({
        baseX: x,
        speed: 0.18 + Math.random() * 0.25,
        phase: Math.random() * Math.PI * 2,
      });
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0x93c5fd,
      size: 0.11,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.particles = new THREE.Points(particleGeo, particleMat);
    this.scene.add(this.particles);
  }

  _createPerforatedPlateGeometry(width, height) {
    const shape = new THREE.Shape();
    const hw = width / 2;
    const r = 0.24;

    shape.moveTo(-hw + r, 0);
    shape.lineTo(hw - r, 0);
    shape.quadraticCurveTo(hw, 0, hw, r);
    shape.lineTo(hw, height - r);
    shape.quadraticCurveTo(hw, height, hw - r, height);
    shape.lineTo(-hw + r, height);
    shape.quadraticCurveTo(-hw, height, -hw, height - r);
    shape.lineTo(-hw, r);
    shape.quadraticCurveTo(-hw, 0, -hw + r, 0);

    for (let row = 0; row < this.rows; row += 1) {
      for (let col = 0; col < this.cols; col += 1) {
        const hole = new THREE.Path();
        hole.absarc(this._colToX(col), this._rowToY(row), HOLE_RADIUS, 0, Math.PI * 2, true);
        shape.holes.push(hole);
      }
    }

    return new THREE.ExtrudeGeometry(shape, {
      depth: PLATE_THICKNESS,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.02,
      bevelThickness: 0.02,
      curveSegments: 28,
    });
  }

  _buildBoardMesh() {
    const width = this._boardWidth();
    const height = this._boardHeight();
    const boardGroup = new THREE.Group();

    const boardMat = new THREE.MeshStandardMaterial({
      color: COLORS.board,
      roughness: 0.38,
      metalness: 0.08,
    });

    const trimMat = new THREE.MeshStandardMaterial({
      color: COLORS.boardDark,
      roughness: 0.48,
      metalness: 0.1,
    });

    const plateGeo = this._createPerforatedPlateGeometry(width, height);
    const frontPlate = new THREE.Mesh(plateGeo, boardMat);
    frontPlate.position.z = PLATE_GAP / 2;
    frontPlate.castShadow = true;
    frontPlate.receiveShadow = true;

    const backPlate = new THREE.Mesh(plateGeo, boardMat);
    backPlate.position.z = -PLATE_GAP / 2 - PLATE_THICKNESS;
    backPlate.castShadow = true;
    backPlate.receiveShadow = true;

    const sideGeo = new THREE.BoxGeometry(0.22, height + 0.16, PLATE_GAP + PLATE_THICKNESS * 2 + 0.06);
    const leftPost = new THREE.Mesh(sideGeo, trimMat);
    leftPost.position.set(-width / 2 - 0.06, height / 2 + 0.05, 0);
    leftPost.castShadow = true;

    const rightPost = new THREE.Mesh(sideGeo, trimMat);
    rightPost.position.set(width / 2 + 0.06, height / 2 + 0.05, 0);
    rightPost.castShadow = true;

    const baseGeo = new THREE.BoxGeometry(width + 0.7, 0.24, 1.45);
    const baseMesh = new THREE.Mesh(baseGeo, trimMat);
    baseMesh.position.set(0, 0.12, 0);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;

    boardGroup.add(frontPlate, backPlate, leftPost, rightPost, baseMesh);
    this.scene.add(boardGroup);

    const hitboxGeo = new THREE.BoxGeometry(CELL_PITCH * 0.96, height + 1.1, 0.9);
    const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
    for (let col = 0; col < this.cols; col += 1) {
      const box = new THREE.Mesh(hitboxGeo, hitboxMat);
      box.position.set(this._colToX(col), height / 2 + 0.4, 0);
      box.userData.col = col;
      this.scene.add(box);
      this.columnHitboxes.push(box);
    }
  }

  _createDiscMesh(palette, { isGhost = false } = {}) {
    const group = new THREE.Group();

    const bodyGeo = new THREE.CylinderGeometry(DISC_RADIUS, DISC_RADIUS, DISC_THICKNESS, 36);
    bodyGeo.rotateX(Math.PI / 2);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: palette.base,
      roughness: palette.roughness ?? 0.35,
      metalness: 0.06,
      transparent: isGhost,
      opacity: isGhost ? 0.65 : 1,
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = !isGhost;
    body.receiveShadow = !isGhost;
    group.add(body);

    const innerGeo = new THREE.CylinderGeometry(DISC_RADIUS * 0.72, DISC_RADIUS * 0.72, DISC_THICKNESS + 0.015, 32);
    innerGeo.rotateX(Math.PI / 2);
    const innerMat = new THREE.MeshStandardMaterial({
      color: palette.rim,
      roughness: (palette.roughness ?? 0.35) + 0.1,
      metalness: 0.04,
      transparent: isGhost,
      opacity: isGhost ? 0.55 : 1,
    });
    const inner = new THREE.Mesh(innerGeo, innerMat);
    group.add(inner);

    const ringGeo = new THREE.RingGeometry(DISC_RADIUS * 0.36, DISC_RADIUS * 0.48, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const frontRing = new THREE.Mesh(ringGeo, ringMat);
    frontRing.position.z = DISC_THICKNESS / 2 + 0.012;
    frontRing.visible = false;

    const backRing = new THREE.Mesh(ringGeo, ringMat);
    backRing.position.z = -DISC_THICKNESS / 2 - 0.012;
    backRing.visible = false;

    group.add(frontRing, backRing);
    group.userData = { bodyMat, innerMat, frontRing, backRing };
    return group;
  }

  _buildPreviewDisc() {
    const palette = COLORS[this.humanColor];
    this.previewDisc = this._createDiscMesh(palette, { isGhost: true });
    this.previewDisc.visible = false;
    this.previewDisc.position.y = this._boardHeight() + 0.65;
    this.scene.add(this.previewDisc);
  }

  _paletteForPlayer(player) {
    const isHumanRed = this.humanColor === "red";
    if (player === HUMAN) {
      return isHumanRed ? COLORS.red : COLORS.yellow;
    }
    return isHumanRed ? COLORS.yellow : COLORS.red;
  }

  setHumanColor(color) {
    this.humanColor = color === "yellow" ? "yellow" : "red";
    const previewPalette = COLORS[this.humanColor];
    this.previewDisc.userData.bodyMat.color.setHex(previewPalette.base);
    this.previewDisc.userData.innerMat.color.setHex(previewPalette.rim);

    for (const mesh of this.discMeshes.values()) {
      const palette = this._paletteForPlayer(mesh.userData.player);
      mesh.userData.bodyMat.color.setHex(palette.base);
      mesh.userData.innerMat.color.setHex(palette.rim);
      if (mesh.userData.isConnectedFour) {
        mesh.userData.bodyMat.emissive.setHex(palette.emissive);
      }
    }
  }

  setPlayable(canPlay, heights) {
    this.canPlay = canPlay;
    this.heights = heights || this.heights;
    this.setHoveredColumn(this.hoveredCol);
  }

  setHoveredColumn(col) {
    const prevCol = this.hoveredCol;
    this.hoveredCol = col;
    const valid =
      col !== null &&
      this.canPlay &&
      (this.heights[col] || 0) < this.rows;

    this.container.classList.toggle("is-column-hover", valid);
    if (valid) {
      this.previewDisc.position.x = this._colToX(col);
      this.previewDisc.visible = true;
      if (prevCol !== col && this.onColumnHover) {
        this.onColumnHover(col);
      }
    } else {
      this.previewDisc.visible = false;
    }
  }

  syncBoard(grid, lastMoves = [], connectedCells = new Set()) {
    const lastMap = new Set(lastMoves.map((m) => `${m.row},${m.column}`));
    const activeKeys = new Set();

    for (let r = 0; r < this.rows; r += 1) {
      for (let c = 0; c < this.cols; c += 1) {
        const player = grid[r]?.[c] ?? EMPTY;
        if (player === EMPTY) continue;
        const key = `${r},${c}`;
        activeKeys.add(key);

        let mesh = this.discMeshes.get(key);
        const targetY = this._rowToY(r);
        const palette = this._paletteForPlayer(player);

        if (!mesh) {
          mesh = this._createDiscMesh(palette);
          mesh.userData.player = player;
          mesh.position.set(this._colToX(c), targetY, 0);

          if (lastMap.has(key)) {
            mesh.position.y = this._boardHeight() + 0.85;
            this.fallingDiscs.push({ mesh, targetY, vy: 0 });
          }

          this.discGroup.add(mesh);
          this.discMeshes.set(key, mesh);
        }

        const isLast = lastMap.has(key);
        const isConnected = connectedCells.has(key);
        mesh.userData.frontRing.visible = isLast;
        mesh.userData.backRing.visible = isLast;
        mesh.userData.isConnectedFour = isConnected;
        mesh.userData.bodyMat.emissive.setHex(isConnected ? palette.emissive : 0x000000);
        mesh.userData.bodyMat.emissiveIntensity = isConnected ? 0.55 : 0;
      }
    }

    for (const [key, mesh] of this.discMeshes.entries()) {
      if (!activeKeys.has(key)) {
        this.discGroup.remove(mesh);
        this.discMeshes.delete(key);
      }
    }
  }

  resetCamera() {
    this.camera.position.copy(this.defaultCamPos);
    this.controls.target.copy(this.defaultTarget);
    this.controls.update();
  }

  _updatePointer(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  _pickColumn() {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.columnHitboxes, false);
    return hits.length ? hits[0].object.userData.col : null;
  }

  _bindEvents() {
    this.canvas.addEventListener("pointermove", (event) => {
      this._updatePointer(event);
      this.setHoveredColumn(this._pickColumn());
    });

    this.canvas.addEventListener("pointerleave", () => {
      this.setHoveredColumn(null);
    });

    this.canvas.addEventListener("pointerdown", (event) => {
      this.pointerDownPos = { x: event.clientX, y: event.clientY };
    });

    this.canvas.addEventListener("pointerup", (event) => {
      if (!this.pointerDownPos) return;
      const dx = event.clientX - this.pointerDownPos.x;
      const dy = event.clientY - this.pointerDownPos.y;
      this.pointerDownPos = null;
      if (Math.hypot(dx, dy) > 6) return;

      this._updatePointer(event);
      const col = this._pickColumn();
      if (col !== null && this.onColumnSelect) {
        this.onColumnSelect(col);
      }
    });

    this.resizeObserver = new ResizeObserver(() => {
      const width = this.container.clientWidth;
      const height = this.container.clientHeight;
      if (!width || !height) return;
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
    });
    this.resizeObserver.observe(this.container);
  }

  _stepPhysics(dt) {
    for (let i = this.fallingDiscs.length - 1; i >= 0; i -= 1) {
      const item = this.fallingDiscs[i];
      item.vy -= GRAVITY * dt;
      item.mesh.position.y += item.vy * dt;

      if (item.mesh.position.y <= item.targetY) {
        item.mesh.position.y = item.targetY;
        const isAI = item.mesh.userData.player === COMPUTER;
        if (Math.abs(item.vy) > 2.4) {
          this.onDiscLand?.({ isBounce: Boolean(item.bounced), isAI });
          item.bounced = true;
          item.vy = -item.vy * 0.24;
        } else {
          if (!item.bounced) {
            this.onDiscLand?.({ isBounce: false, isAI });
          }
          this.fallingDiscs.splice(i, 1);
        }
      }
    }
  }

  _stepParticles(dt, elapsed) {
    if (this.reducedMotion || !this.particles) return;
    const pos = this.particles.geometry.attributes.position;
    for (let i = 0; i < this.particleSeeds.length; i += 1) {
      const seed = this.particleSeeds[i];
      let y = pos.getY(i) + seed.speed * dt;
      if (y > 14) y = 0.6;
      pos.setY(i, y);
      pos.setX(i, seed.baseX + Math.sin(elapsed * 0.45 + seed.phase) * 0.45);
    }
    pos.needsUpdate = true;
  }

  _animate() {
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    this._stepPhysics(dt);
    this._stepParticles(dt, now * 0.001);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(() => this._animate());
  }
}
