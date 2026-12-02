import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CameraPreset, StudioParams } from '../types/studio';
import { buildReliefPreviewGeometry } from '../engine/geometryBuilder';
import { renderHeightToRGBA } from '../engine/postProcess';

interface Viewport3DProps {
  heightMap: Float32Array;
  materialMix: Float32Array;
  mapSize: number;
  isInteracting: boolean;
  params: StudioParams;
  onPresetLighting: (azimuth: number, elevation: number) => void;
  onCameraZoomSync: (zoom: number) => void;
}

// Reusable math vectors outside render loop (zero GC)
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _dirVec = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 36, 128, 128, 124);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
    grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.28)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

const BASE_CAM_DIST = 3.55;

export const Viewport3D: React.FC<Viewport3DProps> = ({
  heightMap,
  materialMix,
  mapSize,
  isInteracting,
  params,
  onPresetLighting,
  onCameraZoomSync,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [activePreset, setActivePreset] = useState<CameraPreset>('threeQuarter');

  // Imperative scene refs so React state updates never recreate WebGLRenderer
  const engineRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    keyLight: THREE.DirectionalLight;
    rimLight: THREE.DirectionalLight;
    reliefMesh: THREE.Mesh;
    reliefMat: THREE.MeshStandardMaterial;
    albedoTex: THREE.CanvasTexture | null;
    normalTex: THREE.CanvasTexture | null;
    requestRender: () => void;
    animateCameraTo: (pos: THREE.Vector3, lookAt: THREE.Vector3) => void;
    cancelCameraTransition: () => void;
    setZoomDistance: (zoom: number) => void;
    isSoftwareGl: boolean;
  } | null>(null);

  const onZoomSyncRef = useRef(onCameraZoomSync);
  onZoomSyncRef.current = onCameraZoomSync;

  const suppressZoomSyncRef = useRef(false);

  // Initialize Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initW = Math.max(100, container.clientWidth);
    const initH = Math.max(100, container.clientHeight);
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c0e13');
    scene.fog = new THREE.FogExp2('#0c0e13', 0.065);

    // Studio PBR environment reflections via RoomEnvironment
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(36, initW / initH, 0.05, 60);
    const initDist = BASE_CAM_DIST / params.cameraZoom;
    camera.position.set(initDist * 0.62, initDist * 0.68, initDist * 0.62);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.075;
    controls.minDistance = BASE_CAM_DIST / 2.9;
    controls.maxDistance = BASE_CAM_DIST / 0.55;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.target.set(0, 0.05, 0);
    controls.update();

    // 3-Point Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xcfe0ff, 0x26211c, 0.65);
    hemiLight.position.set(0, 10, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e2, 2.35);
    keyLight.position.set(4, 5, 4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -2.2;
    keyLight.shadow.camera.right = 2.2;
    keyLight.shadow.camera.top = 2.2;
    keyLight.shadow.camera.bottom = -2.2;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa9c8f5, 0.85);
    rimLight.position.set(-4, 3.2, -3.5);
    scene.add(rimLight);

    // Grounded precision CNC inspection bench (subtle plinth + contact shadow + fine reference grid)
    const benchGroup = new THREE.Group();
    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(2.65, 2.65);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.004;
    benchGroup.add(shadowPlane);

    const gridHelper = new THREE.GridHelper(6.4, 24, 0x2d3544, 0x1a1f29);
    gridHelper.position.y = -0.012;
    const gridMat = gridHelper.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.55;
    benchGroup.add(gridHelper);
    scene.add(benchGroup);

    // Relief workpiece mesh
    const reliefMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.14,
      envMapIntensity: 0.85,
    });
    const placeholderGeo = new THREE.BoxGeometry(2, 0.08, 2);
    const reliefMesh = new THREE.Mesh(placeholderGeo, reliefMat);
    reliefMesh.castShadow = !isSoftwareGl;
    reliefMesh.receiveShadow = !isSoftwareGl;
    scene.add(reliefMesh);

    // On-demand render loop + smooth exponential camera transitions
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let camAnimating = false;
    let lastTime = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        let needsMore = false;
        if (camAnimating) {
          if (isSoftwareGl) {
            camera.position.copy(_targetCamPos);
            controls.target.copy(_targetLookAt);
            camAnimating = false;
          } else {
            const lambda = 9.5;
            camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, lambda, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, lambda, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, lambda, dt);
            controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLookAt.x, lambda, dt);
            controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLookAt.y, lambda, dt);
            controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLookAt.z, lambda, dt);

            if (
              camera.position.distanceTo(_targetCamPos) < 0.004 &&
              controls.target.distanceTo(_targetLookAt) < 0.004
            ) {
              camera.position.copy(_targetCamPos);
              controls.target.copy(_targetLookAt);
              camAnimating = false;
            } else {
              needsMore = true;
            }
          }
        }

        const damped = controls.update();
        if (damped && !isSoftwareGl) {
          // OrbitControls returns true while damping velocity settles
          needsMore = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || needsMore)) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const cancelCameraTransition = () => {
      camAnimating = false;
    };

    const animateCameraTo = (pos: THREE.Vector3, lookAt: THREE.Vector3) => {
      _targetCamPos.copy(pos);
      _targetLookAt.copy(lookAt);
      camAnimating = true;
      lastTime = performance.now();
      requestRender();
    };

    const setZoomDistance = (zoom: number) => {
      const desiredDist = BASE_CAM_DIST / Math.max(0.5, zoom);
      _dirVec.subVectors(camera.position, controls.target);
      if (_dirVec.lengthSq() < 1e-6) {
        _dirVec.set(0.6, 0.7, 0.6);
      }
      _dirVec.normalize().multiplyScalar(desiredDist);
      suppressZoomSyncRef.current = true;
      camera.position.copy(controls.target).add(_dirVec);
      controls.update();
      suppressZoomSyncRef.current = false;
      requestRender();
    };

    const handleControlStart = () => {
      cancelCameraTransition();
    };

    const handleControlChange = () => {
      requestRender();
      if (!suppressZoomSyncRef.current && !camAnimating) {
        const dist = camera.position.distanceTo(controls.target);
        const derivedZoom = Math.max(0.65, Math.min(2.8, BASE_CAM_DIST / Math.max(0.5, dist)));
        onZoomSyncRef.current(Number(derivedZoom.toFixed(2)));
      }
    };

    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    // WebGL context loss safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Responsive ResizeObserver
    const ro = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = Math.max(100, container.clientWidth);
      const h = Math.max(100, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    engineRef.current = {
      renderer,
      scene,
      camera,
      controls,
      keyLight,
      rimLight,
      reliefMesh,
      reliefMat,
      albedoTex: null,
      normalTex: null,
      requestRender,
      animateCameraTo,
      cancelCameraTransition,
      setZoomDistance,
      isSoftwareGl,
    };

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      engineRef.current?.albedoTex?.dispose();
      engineRef.current?.normalTex?.dispose();
      reliefMesh.geometry.dispose();
      reliefMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      gridHelper.geometry.dispose();
      if (Array.isArray(gridHelper.material)) {
        gridHelper.material.forEach((m) => m.dispose());
      } else {
        gridHelper.material.dispose();
      }
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
  }, []);

  // Update 3D displaced relief mesh & procedural PBR textures when pattern/specs change
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    // Responsive preview mesh density: fast while dragging sliders, crisp on settle
    const previewGrid = isInteracting ? 96 : 180;
    const scaleToUnit = 2.0 / Math.max(1, params.sizeMm);

    const newGeo = buildReliefPreviewGeometry({
      height: heightMap,
      mapSize,
      gridN: previewGrid,
      sizeMm: params.sizeMm,
      reliefHeightMm: params.reliefHeightMm,
      baseThicknessMm: params.baseThicknessMm,
      watertight: params.watertightBase,
      scaleToUnit,
    });

    const oldGeo = eng.reliefMesh.geometry;
    eng.reliefMesh.geometry = newGeo;
    oldGeo.dispose();

    // Update Albedo & Normal textures (CanvasTexture for crisp micro-detail)
    const maxAniso = eng.renderer.capabilities.getMaxAnisotropy();

    const makeCanvasTex = (rgba: Uint8ClampedArray, isColor: boolean) => {
      const c = document.createElement('canvas');
      c.width = mapSize;
      c.height = mapSize;
      const ctx = c.getContext('2d');
      if (ctx) {
        const img = ctx.createImageData(mapSize, mapSize);
        img.data.set(rgba);
        ctx.putImageData(img, 0, 0);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = Math.min(8, maxAniso);
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      return tex;
    };

    const albedoRgba = renderHeightToRGBA(heightMap, materialMix, mapSize, 'albedo', params);
    const normalRgba = renderHeightToRGBA(heightMap, materialMix, mapSize, 'normal', params);

    const nextAlbedo = makeCanvasTex(albedoRgba, true);
    const nextNormal = makeCanvasTex(normalRgba, false);

    eng.albedoTex?.dispose();
    eng.normalTex?.dispose();
    eng.albedoTex = nextAlbedo;
    eng.normalTex = nextNormal;

    eng.reliefMat.map = nextAlbedo;
    eng.reliefMat.normalMap = nextNormal;
    // Blend subtle normal map micro-detail on top of actual vertex displacement
    eng.reliefMat.normalScale.set(0.45, 0.45);
    eng.reliefMat.needsUpdate = true;

    eng.requestRender();
  }, [
    heightMap,
    materialMix,
    mapSize,
    isInteracting,
    params.sizeMm,
    params.reliefHeightMm,
    params.baseThicknessMm,
    params.watertightBase,
    params.colorA,
    params.colorB,
    params.maskEnabled,
  ]);

  // Update Lighting & Material Specular in real time (zero geometry rebuild)
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    const azRad = (params.lightAzimuth * Math.PI) / 180;
    const elRad = (params.lightElevation * Math.PI) / 180;
    const r = 6.5;

    const x = r * Math.cos(elRad) * Math.sin(azRad);
    const y = Math.max(0.35, r * Math.sin(elRad));
    const z = r * Math.cos(elRad) * Math.cos(azRad);
    eng.keyLight.position.set(x, y, z);

    // Opposite subtle rim light
    eng.rimLight.position.set(-x * 0.75, Math.max(1.8, y * 0.65), -z * 0.75);

    eng.reliefMat.roughness = Math.max(0.1, 0.92 - params.specular * 0.78);
    eng.reliefMat.metalness = params.specular * 0.42;
    eng.reliefMat.envMapIntensity = 0.65 + params.specular * 0.7;

    eng.requestRender();
  }, [params.lightAzimuth, params.lightElevation, params.specular]);

  // Sync Zoom slider to camera distance smoothly
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    const currDist = eng.camera.position.distanceTo(eng.controls.target);
    const desiredDist = BASE_CAM_DIST / Math.max(0.5, params.cameraZoom);
    if (Math.abs(currDist - desiredDist) > 0.06) {
      eng.setZoomDistance(params.cameraZoom);
    }
  }, [params.cameraZoom]);

  const applyCameraPreset = (preset: CameraPreset) => {
    const eng = engineRef.current;
    if (!eng) return;
    setActivePreset(preset);

    const dist = BASE_CAM_DIST / Math.max(0.65, params.cameraZoom);
    const look = new THREE.Vector3(0, 0.05, 0);

    if (preset === 'top') {
      eng.animateCameraTo(new THREE.Vector3(0, dist * 1.05, 0.001), look);
    } else if (preset === 'threeQuarter') {
      eng.animateCameraTo(
        new THREE.Vector3(dist * 0.62, dist * 0.68, dist * 0.62),
        look
      );
      onPresetLighting(42, 40);
    } else if (preset === 'raking') {
      // Dramatic low grazing light to inspect relief depth and smoothness
      eng.animateCameraTo(
        new THREE.Vector3(dist * 0.52, dist * 0.56, dist * 0.74),
        look
      );
      onPresetLighting(68, 14);
    }
  };

  const totalThicknessMm = params.baseThicknessMm + params.reliefHeightMm;

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0c0e13]">
      {/* 3D Viewport Header Bar */}
      <div className="shrink-0 h-10 px-3.5 bg-[#141820] border-b border-white/8 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xs font-semibold text-[#eef1f6] whitespace-nowrap">
            โมเดลนูนต่ำ 3D
          </span>
          <span className="text-[11px] font-mono-tabular text-[#828c9e] whitespace-nowrap truncate">
            {params.sizeMm} × {params.sizeMm} × {totalThicknessMm.toFixed(1)} mm · ลากหมุน / เลื่อนซูม
          </span>
        </div>

        {/* Camera Preset Buttons */}
        <div className="flex items-center gap-1 p-0.5 bg-[#0f1218] border border-white/8 rounded-md shrink-0">
          {(
            [
              { id: 'top', label: 'มองบน' },
              { id: 'threeQuarter', label: 'เอียง 3/4' },
              { id: 'raking', label: 'แสงเฉียง' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => applyCameraPreset(btn.id)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                activePreset === btn.id
                  ? 'bg-[#e59a3c] text-[#111318] font-semibold'
                  : 'text-[#aeb8c7] hover:text-white hover:bg-white/5'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Dedicated Isolated WebGL Canvas Container */}
      <div className="flex-1 min-h-0 relative overflow-hidden">
        <div ref={mountRef} className="w-full h-full" />
        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0c0e13]/95 text-center p-4">
            <div className="space-y-1">
              <p className="text-sm font-medium text-[#eef1f6]">
                กำลังกู้คืนระบบแสดงผล 3D WebGL
              </p>
              <p className="text-xs text-[#8c96a6]">
                กรุณารอสักครู่หรือรีเฟรชหน้าเว็บหากไม่แสดงผล
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
