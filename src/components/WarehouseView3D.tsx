import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Grid, Html, ContactShadows } from '@react-three/drei';
import { Plane, Raycaster, Vector2, Vector3, type Ray } from 'three';
import type * as THREE from 'three';
import { RotateCcw, RotateCw, Copy, Trash2, Plus } from 'lucide-react';
import type { MapObject, MapObjectType, Product, Warehouse } from '../types';
import { OBJECT_TYPE_META } from '../lib/categories';

interface WarehouseView3DProps {
  warehouse: Warehouse;
  objects: MapObject[];
  products: Product[];
  selectedObjectId: string | null;
  highlightedObjectId: string | null;
  highlightedLevel: number | null;
  highlightedProductName?: string | null;
  onSelectObject: (obj: MapObject) => void;
  isEditMode?: boolean;
  onUpdateObject?: (id: string, patch: Partial<MapObject>) => void;
  onAddObject?: (type: MapObjectType) => void;
  onDuplicateObject?: (obj: MapObject) => void;
  onDeleteObject?: (id: string) => void;
}

const LEVEL_HEIGHT_RACK = 0.72;
const LEVEL_HEIGHT_PALLET = 0.52;

// HP / perangkat lemah: matikan bayangan, turunkan resolusi
const LOW_POWER =
  typeof window !== 'undefined' &&
  (!!window.matchMedia?.('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4);

// Geser kamera halus ke objek yang dicari
const CameraFocus: React.FC<{ target: [number, number, number] | null }> = ({ target }) => {
  const controls = useThree((s) => s.controls) as any;
  const invalidate = useThree((s) => s.invalidate);
  const goal = useRef<Vector3 | null>(null);
  const key = target ? target.join(',') : '';

  useEffect(() => {
    if (key) {
      goal.current = new Vector3(...(target as [number, number, number]));
      invalidate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useFrame(({ camera }) => {
    if (!goal.current || !controls) return;
    const d = goal.current.clone().sub(controls.target);
    if (d.length() < 0.03) {
      goal.current = null;
      return;
    }
    d.multiplyScalar(0.14);
    controls.target.add(d);
    camera.position.add(d);
    controls.update();
    invalidate();
  });
  return null;
};

const GlowingShelfHighlight: React.FC<{
  width: number;
  depth: number;
  y: number;
  height: number;
  label?: string;
}> = ({ width, depth, y, height, label }) => {
  const matRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame(({ clock }) => {
    if (!matRef.current) return;
    const t = (Math.sin(clock.getElapsedTime() * 5) + 1) / 2;
    matRef.current.emissiveIntensity = 0.7 + t * 1.1;
    matRef.current.opacity = 0.45 + t * 0.35;
  });

  return (
    <group position={[0, y, 0]}>
      <mesh>
        <boxGeometry args={[width + 0.14, height, depth + 0.14]} />
        <meshStandardMaterial
          ref={matRef}
          color="#fb923c"
          emissive="#ea580c"
          emissiveIntensity={1.2}
          transparent
          opacity={0.6}
          roughness={0.2}
        />
      </mesh>
      {label && (
        <Html position={[0, height / 2 + 0.55, 0]} center distanceFactor={16}>
          <div className="whitespace-nowrap rounded-full border-2 border-white bg-orange-600 px-3 py-1 text-xs font-bold text-white shadow-lg">
            {label}
          </div>
        </Html>
      )}
    </group>
  );
};

const ObjectMesh3D: React.FC<{
  obj: MapObject;
  warehouse: Warehouse;
  isSelected: boolean;
  isHighlighted: boolean;
  highlightedLevel: number | null;
  highlightedProductName?: string | null;
  productCountByLevel: Map<number, number>;
  onSelect: () => void;
}> = ({
  obj,
  warehouse,
  isSelected,
  isHighlighted,
  highlightedLevel,
  highlightedProductName,
  productCountByLevel,
  onSelect,
}) => {
  // Unified coordinate mapping matching 2D Konva exactly:
  // Center of footprint relative to warehouse center
  const cx = obj.x + obj.width / 2 - warehouse.width_m / 2;
  const cz = obj.y + obj.height / 2 - warehouse.length_m / 2;
  const w = obj.width;
  const d = obj.height;

  const baseColor = isHighlighted ? '#ea580c' : isSelected ? '#0f172a' : obj.color;

  if (obj.type === 'rack') {
    const levels = Math.max(1, obj.levels_count);
    const totalH = levels * LEVEL_HEIGHT_RACK + 0.25;
    const postW = 0.08;

    return (
      <group
        position={[cx, 0, cz]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        {/* 4 Upright steel posts */}
        {[
          [-w / 2 + postW / 2, -d / 2 + postW / 2],
          [w / 2 - postW / 2, -d / 2 + postW / 2],
          [-w / 2 + postW / 2, d / 2 - postW / 2],
          [w / 2 - postW / 2, d / 2 - postW / 2],
        ].map(([px, pz], idx) => (
          <mesh key={idx} position={[px, totalH / 2, pz]} castShadow receiveShadow>
            <boxGeometry args={[postW, totalH, postW]} />
            <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.4} />
          </mesh>
        ))}

        {/* Shelves for each level */}
        {Array.from({ length: levels }).map((_, i) => {
          const lvl = i + 1;
          const sy = i * LEVEL_HEIGHT_RACK + 0.14;
          const isTargetLevel = isHighlighted && highlightedLevel === lvl;
          const count = productCountByLevel.get(lvl) || 0;

          return (
            <group key={lvl}>
              {/* Shelf deck */}
              <mesh position={[0, sy, 0]} castShadow receiveShadow>
                <boxGeometry args={[w - 0.02, 0.07, d - 0.02]} />
                <meshStandardMaterial color={isTargetLevel ? '#ea580c' : baseColor} roughness={0.45} metalness={0.15} />
              </mesh>

              {/* Stylized cargo boxes if level has products */}
              {count > 0 && !isTargetLevel && (
                <group position={[0, sy + 0.22, 0]}>
                  {Array.from({ length: Math.min(4, count) }).map((__, bi) => {
                    const span = Math.max(w, d);
                    const alongX = w >= d;
                    const slotCount = Math.min(4, count);
                    const offset = (bi - (slotCount - 1) / 2) * (span / Math.max(slotCount + 0.5, 2.5));
                    return (
                      <mesh
                        key={bi}
                        position={[alongX ? offset : 0, 0, alongX ? 0 : offset]}
                        castShadow
                      >
                        <boxGeometry
                          args={[
                            alongX ? Math.min(0.65, (w - 0.3) / slotCount) : d * 0.65,
                            0.36,
                            alongX ? d * 0.65 : Math.min(0.65, (d - 0.3) / slotCount),
                          ]}
                        />
                        <meshStandardMaterial color={bi % 2 === 0 ? '#e2e8f0' : '#cbd5e1'} roughness={0.65} />
                      </mesh>
                    );
                  })}
                </group>
              )}

              {/* Glowing target highlight on exact level */}
              {isTargetLevel && (
                <GlowingShelfHighlight
                  width={w}
                  depth={d}
                  y={sy + LEVEL_HEIGHT_RACK / 2}
                  height={LEVEL_HEIGHT_RACK - 0.08}
                  label={
                    highlightedProductName
                      ? `T${lvl} • ${highlightedProductName}`
                      : `Tingkat ${lvl}`
                  }
                />
              )}
            </group>
          );
        })}

        {/* If object highlighted without specific level */}
        {isHighlighted && !highlightedLevel && (
          <GlowingShelfHighlight width={w} depth={d} y={totalH / 2} height={totalH} label={obj.name} />
        )}

        {/* Top rack name tag */}
        <Html position={[0, totalH + 0.35, 0]} center distanceFactor={18}>
          <div
            onClick={(e) => {
              e.stopPropagation();
              onSelect();
            }}
            className={`cursor-pointer whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold shadow-sm transition ${
              isHighlighted
                ? 'bg-orange-600 text-white'
                : isSelected
                ? 'bg-slate-900 text-white'
                : 'bg-white/95 text-slate-800 border border-slate-300'
            }`}
          >
            {obj.name}
          </div>
        </Html>
      </group>
    );
  }

  if (obj.type === 'pallet') {
    const levels = Math.max(1, obj.levels_count);
    const totalH = 0.16 + levels * LEVEL_HEIGHT_PALLET;

    return (
      <group
        position={[cx, 0, cz]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        {/* Wooden pallet base */}
        <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, 0.16, d]} />
          <meshStandardMaterial color="#b45309" roughness={0.85} />
        </mesh>

        {/* Stacked sack layers */}
        {Array.from({ length: levels }).map((_, i) => {
          const lvl = i + 1;
          const ly = 0.16 + i * LEVEL_HEIGHT_PALLET + LEVEL_HEIGHT_PALLET / 2;
          const isTargetLevel = isHighlighted && highlightedLevel === lvl;

          return (
            <group key={lvl}>
              <mesh position={[0, ly, 0]} castShadow receiveShadow>
                <boxGeometry args={[w - 0.18, LEVEL_HEIGHT_PALLET - 0.06, d - 0.18]} />
                <meshStandardMaterial
                  color={isTargetLevel ? '#fb923c' : i % 2 === 0 ? '#fef3c7' : '#fde68a'}
                  emissive={isTargetLevel ? '#ea580c' : '#000000'}
                  emissiveIntensity={isTargetLevel ? 0.6 : 0}
                  roughness={0.75}
                />
              </mesh>
              {isTargetLevel && (
                <GlowingShelfHighlight
                  width={w}
                  depth={d}
                  y={ly}
                  height={LEVEL_HEIGHT_PALLET}
                  label={
                    highlightedProductName
                      ? `T${lvl} • ${highlightedProductName}`
                      : `Tingkat ${lvl}`
                  }
                />
              )}
            </group>
          );
        })}

        <Html position={[0, totalH + 0.4, 0]} center distanceFactor={18}>
          <div
            onClick={(e) => {
              e.stopPropagation();
              onSelect();
            }}
            className={`cursor-pointer whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold shadow-sm ${
              isHighlighted
                ? 'bg-orange-600 text-white'
                : 'bg-amber-50 text-amber-900 border border-amber-300'
            }`}
          >
            {obj.name}
          </div>
        </Html>
      </group>
    );
  }

  if (obj.type === 'floor_zone') {
    return (
      <group
        position={[cx, 0, cz]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <mesh position={[0, 0.03, 0]} receiveShadow>
          <boxGeometry args={[w, 0.06, d]} />
          <meshStandardMaterial
            color={isHighlighted ? '#ea580c' : obj.color}
            transparent
            opacity={isHighlighted ? 0.55 : 0.28}
            roughness={0.6}
          />
        </mesh>
        {isHighlighted && (
          <GlowingShelfHighlight
            width={w}
            depth={d}
            y={0.45}
            height={0.85}
            label={highlightedProductName || obj.name}
          />
        )}
        <Html position={[0, 0.3, 0]} center distanceFactor={20}>
          <div className="cursor-pointer whitespace-nowrap rounded border border-cyan-600/30 bg-white/90 px-2 py-0.5 text-[10px] font-bold text-slate-800 shadow-sm">
            {obj.name}
          </div>
        </Html>
      </group>
    );
  }

  // Landmark (Pintu Masuk, Meja Admin, Tiang)
  const isPillar = obj.width <= 1.0 && obj.height <= 1.0;
  const isDoor = obj.name.toLowerCase().includes('pintu');
  const lh = isPillar ? 3.2 : isDoor ? 2.4 : 0.9;

  return (
    <group
      position={[cx, 0, cz]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      <mesh position={[0, lh / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, lh, d]} />
        <meshStandardMaterial
          color={isDoor ? '#15803d' : obj.color}
          opacity={isDoor ? 0.78 : 1}
          transparent={isDoor}
          roughness={0.55}
        />
      </mesh>
      <Html position={[0, lh + 0.35, 0]} center distanceFactor={20}>
        <div className="whitespace-nowrap rounded bg-slate-800/85 px-2 py-0.5 text-[10px] font-semibold text-white shadow">
          {obj.name}
        </div>
      </Html>
    </group>
  );
};

interface DragInfo {
  id: string;
  grabX: number;
  grabZ: number;
}

// Pembungkus objek: menangkap pointer-down di mode edit & menggeser objek secara visual saat diseret
const DraggableObject: React.FC<
  React.ComponentProps<typeof ObjectMesh3D> & {
    isEditMode: boolean;
    onDragStart: (obj: MapObject, ray: Ray) => void;
    registerRef: (id: string, g: THREE.Group | null) => void;
  }
> = ({ isEditMode, onDragStart, registerRef, ...meshProps }) => {
  const ref = useRef<THREE.Group>(null);
  const { obj, warehouse, isSelected } = meshProps;

  useEffect(() => {
    registerRef(obj.id, ref.current);
    return () => registerRef(obj.id, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obj.id]);

  // Posisi baru sudah masuk ke props -> hapus offset sementara dalam commit yang sama (tanpa kedip)
  useLayoutEffect(() => {
    ref.current?.position.set(0, 0, 0);
  }, [obj.x, obj.y]);

  const cx = obj.x + obj.width / 2 - warehouse.width_m / 2;
  const cz = obj.y + obj.height / 2 - warehouse.length_m / 2;

  return (
    <group
      ref={ref}
      onPointerDown={(e: ThreeEvent<PointerEvent>) => {
        if (!isEditMode || e.button !== 0) return;
        e.stopPropagation();
        meshProps.onSelect();
        onDragStart(obj, e.ray);
      }}
    >
      {isEditMode && isSelected && (
        <mesh position={[cx, 0.025, cz]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[obj.width + 0.3, obj.height + 0.3]} />
          <meshBasicMaterial color="#f59e0b" transparent opacity={0.4} depthWrite={false} />
        </mesh>
      )}
      <ObjectMesh3D {...meshProps} />
    </group>
  );
};

// Mengurus seret di lantai: raycast ke bidang y=0, snap 0,5 m, batas dalam gudang
const EditDragController: React.FC<{
  drag: DragInfo | null;
  objectsRef: React.MutableRefObject<MapObject[]>;
  warehouse: Warehouse;
  groupRefs: React.MutableRefObject<Map<string, THREE.Group>>;
  controlsRef: React.MutableRefObject<any>;
  onCommit: (id: string, patch: Partial<MapObject>) => void;
  onEnd: () => void;
}> = ({ drag, objectsRef, warehouse, groupRefs, controlsRef, onCommit, onEnd }) => {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    if (!drag) return;
    const obj = objectsRef.current.find((o) => o.id === drag.id);
    if (!obj) {
      onEnd();
      return;
    }
    const group = groupRefs.current.get(drag.id);
    const plane = new Plane(new Vector3(0, 1, 0), 0);
    const raycaster = new Raycaster();
    const ndc = new Vector2();
    const hit = new Vector3();
    const W = warehouse.width_m;
    const L = warehouse.length_m;
    const snap = (v: number) => Math.round(v * 2) / 2;
    let cur = { x: obj.x, y: obj.y };
    let done = false;
    if (controlsRef.current) controlsRef.current.enabled = false;

    const onMove = (ev: PointerEvent) => {
      if (ev.buttons === 0) return finish(true);
      const rect = gl.domElement.getBoundingClientRect();
      ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      if (!raycaster.ray.intersectPlane(plane, hit)) return;
      const nx = Math.min(Math.max(0, snap(hit.x - drag.grabX - obj.width / 2 + W / 2)), Math.max(0, W - obj.width));
      const ny = Math.min(Math.max(0, snap(hit.z - drag.grabZ - obj.height / 2 + L / 2)), Math.max(0, L - obj.height));
      cur = { x: nx, y: ny };
      group?.position.set(nx - obj.x, 0, ny - obj.y);
      invalidate();
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') finish(false);
    };

    function finish(commit: boolean) {
      if (done) return;
      done = true;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
      if (controlsRef.current) controlsRef.current.enabled = true;
      const moved = cur.x !== obj!.x || cur.y !== obj!.y;
      if (commit && moved) {
        // offset sementara dihapus oleh useLayoutEffect saat posisi baru masuk
        onCommit(obj!.id, cur);
      } else {
        group?.position.set(0, 0, 0);
      }
      invalidate();
      onEnd();
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    return () => finish(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag]);

  return null;
};

export const WarehouseView3D: React.FC<WarehouseView3DProps> = ({
  warehouse,
  objects,
  products,
  selectedObjectId,
  highlightedObjectId,
  highlightedLevel,
  highlightedProductName,
  onSelectObject,
  isEditMode = false,
  onUpdateObject,
  onAddObject,
  onDuplicateObject,
  onDeleteObject,
}) => {
  const controlsRef = useRef<any>(null);
  const objectsRef = useRef(objects);
  objectsRef.current = objects;
  const groupRefs = useRef(new Map<string, THREE.Group>());
  const [drag, setDrag] = useState<DragInfo | null>(null);
  const selected = objects.find((o) => o.id === selectedObjectId) || null;

  const registerRef = (id: string, g: THREE.Group | null) => {
    if (g) groupRefs.current.set(id, g);
    else groupRefs.current.delete(id);
  };

  const startDrag = (obj: MapObject, ray: Ray) => {
    const hit = new Vector3();
    if (!ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), hit)) return;
    if (controlsRef.current) controlsRef.current.enabled = false;
    setDrag({
      id: obj.id,
      grabX: hit.x - (obj.x + obj.width / 2 - warehouse.width_m / 2),
      grabZ: hit.z - (obj.y + obj.height / 2 - warehouse.length_m / 2),
    });
  };

  const rotateSelected = () => {
    if (!selected || !onUpdateObject) return;
    const nw = selected.height;
    const nh = selected.width;
    onUpdateObject(selected.id, {
      width: nw,
      height: nh,
      rotation: selected.rotation === 0 ? 90 : 0,
      x: Math.max(0, Math.min(selected.x, warehouse.width_m - nw)),
      y: Math.max(0, Math.min(selected.y, warehouse.length_m - nh)),
    });
  };

  const productsByObjLevel = useMemo(() => {
    const outer = new Map<string, Map<number, number>>();
    for (const p of products) {
      if (!p.object_id) continue;
      let inner = outer.get(p.object_id);
      if (!inner) {
        inner = new Map<number, number>();
        outer.set(p.object_id, inner);
      }
      const lvl = p.level_number || 1;
      inner.set(lvl, (inner.get(lvl) || 0) + 1);
    }
    return outer;
  }, [products]);

  const focusTarget = useMemo<[number, number, number] | null>(() => {
    const o = objects.find((x) => x.id === highlightedObjectId);
    if (!o) return null;
    return [o.x + o.width / 2 - warehouse.width_m / 2, 0.6, o.y + o.height / 2 - warehouse.length_m / 2];
  }, [objects, highlightedObjectId, warehouse.width_m, warehouse.length_m]);

  const resetCamera = () => {
    if (!controlsRef.current) return;
    controlsRef.current.object.position.set(19, 18, 24);
    controlsRef.current.target.set(0, 0.8, 0);
    controlsRef.current.update();
  };

  return (
    <div className="relative h-full w-full bg-gradient-to-b from-[#e2e8f0] to-[#f4f6f8]">
      <Canvas
        shadows={!LOW_POWER}
        dpr={LOW_POWER ? 1 : [1, 1.75]}
        frameloop={highlightedObjectId ? 'always' : 'demand'}
        gl={{ antialias: !LOW_POWER, powerPreference: 'high-performance' }}
        camera={{ position: [19, 18, 24], fov: 42 }}
      >
        <ambientLight intensity={0.75} />
        <directionalLight
          position={[14, 24, 16]}
          intensity={1.1}
          castShadow={!LOW_POWER}
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-18}
          shadow-camera-right={18}
          shadow-camera-top={18}
          shadow-camera-bottom={-18}
        />

        {/* Warehouse Floor */}
        <mesh position={[0, -0.05, 0]} receiveShadow>
          <boxGeometry args={[warehouse.width_m, 0.1, warehouse.length_m]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.9} />
        </mesh>
        <Grid
          position={[0, 0.005, 0]}
          args={[warehouse.width_m, warehouse.length_m]}
          cellSize={1}
          cellThickness={0.5}
          cellColor="#cbd5e1"
          sectionSize={5}
          sectionThickness={1}
          sectionColor="#94a3b8"
          fadeDistance={55}
        />

        {/* Subtle Perimeter Walls (Back & Left low architectural cutaway) */}
        <mesh position={[0, 0.6, -warehouse.length_m / 2 - 0.08]} receiveShadow>
          <boxGeometry args={[warehouse.width_m + 0.3, 1.2, 0.16]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.85} />
        </mesh>
        <mesh position={[-warehouse.width_m / 2 - 0.08, 0.6, 0]} receiveShadow>
          <boxGeometry args={[0.16, 1.2, warehouse.length_m + 0.16]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.85} />
        </mesh>

        {/* Map Objects */}
        {objects.map((obj) => (
          <DraggableObject
            key={obj.id}
            isEditMode={isEditMode}
            onDragStart={startDrag}
            registerRef={registerRef}
            obj={obj}
            warehouse={warehouse}
            isSelected={selectedObjectId === obj.id}
            isHighlighted={highlightedObjectId === obj.id}
            highlightedLevel={highlightedLevel}
            highlightedProductName={highlightedProductName}
            productCountByLevel={productsByObjLevel.get(obj.id) || new Map()}
            onSelect={() => onSelectObject(obj)}
          />
        ))}

        {!LOW_POWER && (
          <ContactShadows position={[0, 0.01, 0]} opacity={0.22} scale={40} blur={2.4} far={12} />
        )}
        <CameraFocus target={focusTarget} />
        {isEditMode && onUpdateObject && (
          <EditDragController
            drag={drag}
            objectsRef={objectsRef}
            warehouse={warehouse}
            groupRefs={groupRefs}
            controlsRef={controlsRef}
            onCommit={onUpdateObject}
            onEnd={() => setDrag(null)}
          />
        )}
        <OrbitControls
          ref={controlsRef}
          makeDefault
          enableDamping
          dampingFactor={0.08}
          maxPolarAngle={Math.PI / 2 - 0.06}
          minDistance={5}
          maxDistance={42}
        />
      </Canvas>

      {/* Edit toolbar (mode edit 3D) */}
      {isEditMode && (
        <div className="absolute left-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50/95 p-1.5 shadow-md backdrop-blur">
          <span className="px-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-800">Edit 3D</span>
          {(['rack', 'pallet', 'floor_zone', 'landmark'] as MapObjectType[]).map((t) => (
            <button
              key={t}
              onClick={() => onAddObject?.(t)}
              className="flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 active:scale-95"
            >
              <Plus className="h-3 w-3" />
              {OBJECT_TYPE_META[t].shortLabel}
            </button>
          ))}
          {selected && (
            <>
              <span className="mx-0.5 h-5 w-px bg-amber-300" />
              <button
                onClick={rotateSelected}
                className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 active:scale-95"
                title="Putar 90\u00b0 (R)"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Putar
              </button>
              <button
                onClick={() => onDuplicateObject?.(selected)}
                className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 active:scale-95"
              >
                <Copy className="h-3.5 w-3.5" />
                Duplikat
              </button>
              <button
                onClick={() => onDeleteObject?.(selected.id)}
                className="flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 active:scale-95"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus
              </button>
            </>
          )}
        </div>
      )}

      {/* Camera Reset Control */}
      <div className="absolute bottom-4 right-4 z-10 flex items-center gap-2">
        <button
          onClick={resetCamera}
          className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow-md backdrop-blur hover:bg-slate-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Kamera
        </button>
      </div>

      {/* Controls Hint */}
      <div className="pointer-events-none absolute bottom-4 left-4 hidden rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1 text-[11px] font-medium text-slate-600 shadow-sm sm:block">
        {isEditMode
          ? 'Seret objek untuk memindahkan \u2022 Seret area kosong untuk memutar kamera \u2022 Esc batalkan seret'
          : 'Seret untuk putar \u2022 Scroll untuk zoom \u2022 Klik rak untuk inspeksi'}
      </div>
    </div>
  );
};
