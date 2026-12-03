import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { INITIAL_PIECES } from "../game/setup";
import { isMobileChessDevice } from "../ui/deviceLayout";
import type { GamePieceState, MoveSummary, PieceColor, PieceRole, SquareId } from "../game/types";
import { ALL_SQUARES, BOARD_SURFACE_Y, SQUARE_SIZE, getSquarePosition } from "./boardLayout";
import { boardEdgeLabels } from "./boardCoordinates";
import { buildModelRegistry, getTemplateKey, type ModelRegistry, type PieceView } from "./modelRegistry";

const ASSET_PATH = "/wooden_chess_set.glb";
export type CameraPreset = "perspective" | "top-down";

interface PieceAnimation {
  pieceId: string;
  object: THREE.Object3D;
  start: THREE.Vector3;
  end: THREE.Vector3;
  elapsed: number;
  duration: number;
}

export class ChessScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly clock = new THREE.Clock();
  private readonly loader = new GLTFLoader();
  private readonly squareMeshes = new Map<SquareId, THREE.Mesh>();
  private readonly squareIndicators = new Map<SquareId, THREE.Mesh>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly animations = new Map<string, PieceAnimation>();
  private frameHandle = 0;
  private disposed = false;
  private registry: ModelRegistry | null = null;
  private onSquareSelect: ((square: SquareId) => void) | null = null;
  private activeCameraPreset: CameraPreset = "perspective";
  private playerPerspective: PieceColor = "white";
  private coordinateOverlay: HTMLDivElement | null = null;
  private coordinateNodes: HTMLSpanElement[] = [];

  constructor(private readonly mount: HTMLElement, private readonly options: { preview?: boolean } = {}) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#100d0a");
    this.scene.fog = new THREE.Fog("#100d0a", 1.2, 3.6);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
    this.camera.position.set(-0.34, 0.37, 0.14);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.mount.appendChild(this.renderer.domElement);
    if (!this.options.preview) {
      this.coordinateOverlay=document.createElement("div");
      this.coordinateOverlay.className="cedar-3d-coordinates";
      this.coordinateOverlay.setAttribute("aria-hidden","true");
      this.coordinateNodes=Array.from({length:16},()=>{
        const node=document.createElement("span");
        node.className="cedar-3d-coordinate";
        this.coordinateOverlay!.append(node);
        return node;
      });
      this.mount.append(this.coordinateOverlay);
    }

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    // Chess clocks keep ticking. Do not allow mouse/touch drags or scroll
    // gestures to rotate, pan, or wobble the camera during a match.
    this.controls.enabled = false;
    this.controls.enableRotate = false;
    this.controls.enableZoom = false;
    this.controls.enablePan = false;
    this.controls.enableDamping = false;
    this.controls.minDistance = 0.38;
    this.controls.maxDistance = 0.88;
    this.controls.target.set(0, 0.02, 0);

    this.addLights();
    this.addSquareTargets();
    this.handleResize();
    if (!this.options.preview) {
      this.renderer.domElement.addEventListener("pointerdown", this.handlePointerDown);
    }
    window.addEventListener("resize", this.handleResize);
  }

  async loadScene() {
    const gltf = await this.loader.loadAsync(ASSET_PATH);
    if (this.disposed) {
      return { pieceCount: 0, squareCount: 0 };
    }
    gltf.scene.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        this.tuneMeshMaterial(child);
      }
    });

    this.scene.add(gltf.scene);
    this.registry = buildModelRegistry(gltf.scene, INITIAL_PIECES);
    this.start();

    return {
      pieceCount: this.registry.pieceViews.size,
      squareCount: this.squareMeshes.size
    };
  }

  setSquareSelectHandler(handler: (square: SquareId) => void) {
    this.onSquareSelect = handler;
  }

  setPlayerColor(color: PieceColor) {
    this.playerPerspective = color;
    this.applyCameraPreset(this.activeCameraPreset);
  }

  flipBoard() {
    this.playerPerspective = this.playerPerspective === "white" ? "black" : "white";
    this.applyCameraPreset(this.activeCameraPreset);
  }

  // Only these two intentional viewpoints are possible. Neither view
  // ever follows a move or changes unexpectedly on resize.
  setCameraPreset(preset: CameraPreset) {
    this.activeCameraPreset = preset;
    this.applyCameraPreset(preset);
  }

  cycleCameraPreset(_lastMove: MoveSummary | null) {
    this.setCameraPreset(this.activeCameraPreset === "perspective" ? "top-down" : "perspective");
  }

  setPremoveHighlights(from: SquareId | null, to: SquareId | null) {
    for (const square of [from, to]) {
      if (!square) continue;
      const mesh = this.squareMeshes.get(square);
      const indicator = this.squareIndicators.get(square);
      if (!mesh) continue;
      const material = mesh.material as THREE.MeshBasicMaterial;
      material.color.set("#d35456");
      material.opacity = 0.35;
      if (indicator) {
        indicator.visible = true;
        const indicatorMat = indicator.material as THREE.MeshBasicMaterial;
        indicatorMat.color.set("#ff7878");
        indicatorMat.opacity = 0.8;
        indicator.scale.setScalar(0.95);
      }
    }
  }

  zoomIn() {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const nextLength = Math.max(this.controls.minDistance, offset.length() - 0.08);
    offset.setLength(nextLength);
    this.camera.position.copy(this.controls.target.clone().add(offset));
    this.controls.update();
    this.positionCoordinates();
  }

  zoomOut() {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const nextLength = Math.min(this.controls.maxDistance, offset.length() + 0.08);
    offset.setLength(nextLength);
    this.camera.position.copy(this.controls.target.clone().add(offset));
    this.controls.update();
    this.positionCoordinates();
  }

  highlightSquares(
    selected: SquareId | null,
    legalTargets: SquareId[],
    captureTargets: SquareId[],
    lastMove: MoveSummary | null,
    checkedKingSquare: SquareId | null = null
  ) {
    const legalSet = new Set(legalTargets);
    const captureSet = new Set(captureTargets);

    for (const [square, mesh] of this.squareMeshes) {
      const material = mesh.material as THREE.MeshBasicMaterial;
      const indicator = this.squareIndicators.get(square);

      if (selected === square) {
        material.color.set("#f3d67d");
        material.opacity = 0.26;
        if (indicator) {
          indicator.visible = true;
          (indicator.material as THREE.MeshBasicMaterial).color.set("#f6d978");
          (indicator.material as THREE.MeshBasicMaterial).opacity = 0.92;
          indicator.scale.setScalar(1.08);
        }
      } else if (captureSet.has(square)) {
        material.color.set("#c84747");
        material.opacity = 0.24;
        if (indicator) {
          indicator.visible = true;
          (indicator.material as THREE.MeshBasicMaterial).color.set("#ff5b5b");
          (indicator.material as THREE.MeshBasicMaterial).opacity = 0.98;
          indicator.scale.setScalar(0.88);
        }
      } else if (legalSet.has(square)) {
        material.color.set("#6ebb7b");
        material.opacity = 0.18;
        if (indicator) {
          indicator.visible = true;
          (indicator.material as THREE.MeshBasicMaterial).color.set("#63d879");
          (indicator.material as THREE.MeshBasicMaterial).opacity = 0.95;
          indicator.scale.setScalar(0.74);
        }
      } else if (checkedKingSquare === square) {
        material.color.set("#d96464");
        material.opacity = 0.28;
        if (indicator) {
          indicator.visible = true;
          (indicator.material as THREE.MeshBasicMaterial).color.set("#ff6868");
          (indicator.material as THREE.MeshBasicMaterial).opacity = 0.98;
          indicator.scale.setScalar(0.92);
        }
      } else if (lastMove && (lastMove.from === square || lastMove.to === square)) {
        material.color.set("#d6a05c");
        material.opacity = 0.24;
        if (indicator) {
          indicator.visible = true;
          (indicator.material as THREE.MeshBasicMaterial).color.set("#e4a95b");
          (indicator.material as THREE.MeshBasicMaterial).opacity = 0.42;
          indicator.scale.setScalar(0.58);
        }
      } else if (this.isLightSquare(square)) {
        material.color.set("#efd9b2");
        material.opacity = 0.08;
        if (indicator) {
          indicator.visible = false;
        }
      } else {
        material.color.set("#7a5736");
        material.opacity = 0.08;
        if (indicator) {
          indicator.visible = false;
        }
      }
    }
  }

  syncBoardState(pieces: GamePieceState[], animateMove: MoveSummary | null) {
    if (!this.registry) {
      return;
    }
    const capturedCounts: Record<GamePieceState["color"], number> = {
      white: 0,
      black: 0
    };

    for (const piece of pieces) {
      const view = this.registry.pieceViews.get(piece.id);

      if (!view) {
        continue;
      }

      this.ensureRoleMesh(view, piece.role, piece.color);

      if (piece.captured || !piece.square) {
        const captureIndex = capturedCounts[piece.color];
        capturedCounts[piece.color] += 1;
        const capturedPosition = this.getCapturedPiecePosition(piece.color, captureIndex, view.baseY);
        view.activeObject.visible = true;

        const shouldAnimateCapture = !view.isCaptured && !this.animations.has(piece.id);

        if (shouldAnimateCapture) {
          this.animations.set(piece.id, {
            pieceId: piece.id,
            object: view.activeObject,
            start: view.activeObject.position.clone(),
            end: capturedPosition,
            elapsed: 0,
            duration: 0.32
          });
        } else if (!this.animations.has(piece.id)) {
          view.activeObject.position.copy(capturedPosition);
        }

        view.activeObject.quaternion.copy(view.baseQuaternion);
        view.currentSquare = null;
        view.isCaptured = true;
        continue;
      }

      const targetPosition = getSquarePosition(piece.square);
      const next = new THREE.Vector3(targetPosition.x, view.baseY, targetPosition.z);
      view.activeObject.visible = true;

      const shouldAnimate =
        animateMove !== null &&
        piece.square === animateMove.to &&
        view.currentSquare === animateMove.from &&
        !this.animations.has(piece.id);

      if (shouldAnimate) {
        this.animations.set(piece.id, {
          pieceId: piece.id,
          object: view.activeObject,
          start: view.activeObject.position.clone(),
          end: next,
          elapsed: 0,
          duration: 0.22
        });
      } else if (!this.animations.has(piece.id)) {
        view.activeObject.position.copy(next);
      }

      view.activeObject.quaternion.copy(view.baseQuaternion);
      view.currentSquare = piece.square;
      view.isCaptured = false;
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameHandle);
    this.controls.dispose();
    this.renderer.domElement.removeEventListener("pointerdown", this.handlePointerDown);
    this.renderer.dispose();
    this.coordinateOverlay?.remove();
    this.coordinateNodes=[];
    window.removeEventListener("resize", this.handleResize);
    if (this.renderer.domElement.parentElement === this.mount) {
      this.mount.removeChild(this.renderer.domElement);
    }
  }

  private addLights() {
    const ambient = new THREE.HemisphereLight("#f8ebcf", "#24160a", 1.2);
    this.scene.add(ambient);

    const key = new THREE.DirectionalLight("#ffe6b8", 2.15);
    key.position.set(-0.22, 0.72, 0.22);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 0.1;
    key.shadow.camera.far = 2;
    key.shadow.camera.left = -0.5;
    key.shadow.camera.right = 0.5;
    key.shadow.camera.top = 0.5;
    key.shadow.camera.bottom = -0.5;
    this.scene.add(key);

    const fill = new THREE.PointLight("#f7c78c", 0.85, 2.2);
    fill.position.set(0.15, 0.26, 0.24);
    this.scene.add(fill);

    const rim = new THREE.PointLight("#d8904f", 1.25, 2.8);
    rim.position.set(0.36, 0.2, -0.24);
    this.scene.add(rim);
  }

  private addSquareTargets() {
    const geometry = new THREE.PlaneGeometry(SQUARE_SIZE, SQUARE_SIZE);
    const markerGeometry = new THREE.CircleGeometry(SQUARE_SIZE * 0.22, 32);

    for (const square of ALL_SQUARES) {
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({
          color: this.isLightSquare(square) ? "#efd9b2" : "#7a5736",
          opacity: 0.08,
          transparent: true
        })
      );
      const position = getSquarePosition(square);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(position.x, BOARD_SURFACE_Y, position.z);
      mesh.userData.square = square;
      this.squareMeshes.set(square, mesh);
      this.scene.add(mesh);

      const indicator = new THREE.Mesh(
        markerGeometry,
        new THREE.MeshBasicMaterial({
          color: "#63d879",
          transparent: true,
          opacity: 0.92
        })
      );
      indicator.rotation.x = -Math.PI / 2;
      indicator.position.set(position.x, BOARD_SURFACE_Y + 0.0016, position.z);
      indicator.visible = false;
      this.squareIndicators.set(square, indicator);
      this.scene.add(indicator);
    }
  }

  private ensureRoleMesh(view: PieceView, role: PieceRole, color: GamePieceState["color"]) {
    if (!this.registry || view.currentRole === role) {
      return;
    }

    if (role === view.descriptor.role) {
      if (view.promotionClone) {
        this.scene.remove(view.promotionClone);
        view.promotionClone = null;
      }
      view.baseObject.visible = true;
      view.activeObject = view.baseObject;
      view.currentRole = role;
      return;
    }

    if (!view.promotionClone) {
      const template = this.registry.templates.get(getTemplateKey(color, role));
      if (!template) {
        return;
      }

      view.promotionClone = template.clone(true);
      view.promotionClone.name = `${view.descriptor.nodeName}:${role}:promotion`;
      view.promotionClone.visible = true;
      this.scene.add(view.promotionClone);
    }

    view.baseObject.visible = false;
    view.activeObject = view.promotionClone;
    view.currentRole = role;
  }

  private isLightSquare(square: SquareId) {
    const fileCode = square.charCodeAt(0) - 97;
    const rank = Number(square[1]) - 1;
    return (fileCode + rank) % 2 === 0;
  }

  private handleResize = () => {
    const width = Math.max(1, this.mount.clientWidth);
    const height = Math.max(1, this.mount.clientHeight);

    this.camera.fov = this.options.preview ? 42 : isMobileChessDevice() ? 48 : 45;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.applyCameraPreset(this.activeCameraPreset);
  };

  private handlePointerDown = (event: PointerEvent) => {
    const bounds = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    this.pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const hits = this.raycaster.intersectObjects([...this.squareMeshes.values()], false);
    const square = hits[0]?.object.userData.square as SquareId | undefined;

    if (square) {
      this.onSquareSelect?.(square);
    }
  };

  private start() {
    const render = () => {
      if (this.disposed) return;
      const delta = this.clock.getDelta();
      this.controls.update();
      this.updateAnimations(delta);
      this.renderer.render(this.scene, this.camera);
      this.frameHandle = requestAnimationFrame(render);
    };

    render();
  }

  private updateAnimations(delta: number) {
    for (const [pieceId, animation] of this.animations) {
      animation.elapsed += delta;
      const progress = Math.min(animation.elapsed / animation.duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      animation.object.position.lerpVectors(animation.start, animation.end, eased);
      animation.object.position.y += Math.sin(progress * Math.PI) * 0.01;

      if (progress >= 1) {
        animation.object.position.copy(animation.end);
        this.animations.delete(pieceId);
      }
    }
  }

  private tuneMeshMaterial(mesh: THREE.Mesh) {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    for (const material of materials) {
      if (!(material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshPhysicalMaterial)) {
        continue;
      }

      material.roughness = Math.max(0.22, material.roughness * 0.88);
      material.metalness = Math.min(0.08, material.metalness);
      material.envMapIntensity = 0.95;

      const textures = [
        material.map,
        material.normalMap,
        material.roughnessMap,
        material.metalnessMap,
        material.aoMap
      ];

      for (const texture of textures) {
        if (!texture) {
          continue;
        }

        texture.colorSpace = texture === material.map ? THREE.SRGBColorSpace : texture.colorSpace;
        texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        texture.needsUpdate = true;
      }

      material.needsUpdate = true;
    }
  }

  private getCapturedPiecePosition(
    color: GamePieceState["color"],
    index: number,
    baseY: number
  ) {
    const columns = 3;
    const spacingX = 0.056;
    const spacingZ = 0.05;
    const row = Math.floor(index / columns);
    const column = index % columns;
    const x = color === "white" ? 0.31 + row * spacingX : -0.31 - row * spacingX;
    const zStart = -0.08;
    const zDirection = 1;
    const z = zStart + column * spacingZ * zDirection;

    return new THREE.Vector3(x, baseY, z);
  }

  /** Project board-edge anchors, not the screen rectangle, so labels track
   * both camera presets, zoom, resize and the player's selected side. */
  private positionCoordinates() {
    if (!this.coordinateOverlay) return;
    this.camera.updateMatrixWorld(true);
    const width=this.mount.clientWidth, height=this.mount.clientHeight;
    if(!width||!height)return;
    const direction=this.playerPerspective==="white"?1:-1;
    const anchor=new THREE.Vector3();
    boardEdgeLabels(this.playerPerspective).forEach((label,index)=>{
      const pos=getSquarePosition(label.square);
      // White's near edge is -X; White's left edge is +Z.
      anchor.set(pos.x-(label.axis==="file"?direction*SQUARE_SIZE*.72:0),
        BOARD_SURFACE_Y+.001,
        pos.z+(label.axis==="rank"?direction*SQUARE_SIZE*.72:0));
      anchor.project(this.camera);
      const x=(anchor.x+1)*width/2, y=(1-anchor.y)*height/2;
      const node=this.coordinateNodes[index];
      node.textContent=label.text;
      node.style.left=x+"px";
      node.style.top=y+"px";
      node.hidden=anchor.z<-1||anchor.z>1||x<9||x>width-9||y<9||y>height-9;
    });
  }

  private applyCameraPreset(preset: CameraPreset) {
    this.controls.target.set(0, 0.02, 0);

    if (preset === "top-down") {
      // Camera forward points almost straight down. Explicit +X as screen-up
      // prevents the near-vertical lookAt() roll singularity and puts Black at
      // the top, White at the bottom.
      this.camera.up.set(this.playerPerspective === "white" ? 1 : -1, 0, 0);
      this.camera.position.set(0, 0.63, 0.001);
    } else {
      this.camera.up.set(0, 1, 0);
      // White is on the near edge. A medium-high 3/4 viewpoint keeps
      // every file and both back ranks visible without constant orbiting.
      this.camera.position.set(this.playerPerspective === "white" ? -0.34 : 0.34, 0.37, this.playerPerspective === "white" ? 0.14 : -0.14);
    }

    this.camera.lookAt(this.controls.target);
    this.camera.updateProjectionMatrix();
    this.positionCoordinates();
  }
}
