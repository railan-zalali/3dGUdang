import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Stage, Layer, Rect, Line, Text, Group, Transformer } from 'react-konva';
import type Konva from 'konva';
import { Plus, Minus, Maximize2, Grid3X3, RotateCw, Trash2, Copy, Pencil, Sparkles, Lock, Unlock, List } from 'lucide-react';
import type { MapObject, MapObjectType, Product, Warehouse } from '../types';
import { OBJECT_TYPE_META } from '../lib/categories';

const PX_PER_METER = 48;
const GRID_SNAP_M = 0.5;

function snap(val: number, step = GRID_SNAP_M) {
  return Math.round(val / step) * step;
}

interface WarehouseCanvas2DProps {
  warehouse: Warehouse;
  objects: MapObject[];
  products: Product[];
  selectedObjectId: string | null;
  highlightedObjectId: string | null;
  isEditMode: boolean;
  movingProduct: Product | null;
  onSelectObject: (obj: MapObject | null) => void;
  onUpdateObject: (id: string, patch: Partial<MapObject>) => void;
  onAddObject: (type: MapObjectType) => void;
  onDuplicateObject: (obj: MapObject) => void;
  onDeleteObject: (id: string) => void;
  onClearLayout: () => void;
  onEnterEditMode?: () => void;
  onRestoreStarter?: () => void;
}

export const WarehouseCanvas2D: React.FC<WarehouseCanvas2DProps> = ({
  warehouse,
  objects,
  products,
  selectedObjectId,
  highlightedObjectId,
  isEditMode,
  movingProduct,
  onSelectObject,
  onUpdateObject,
  onAddObject,
  onDuplicateObject,
  onDeleteObject,
  onClearLayout,
  onEnterEditMode,
  onRestoreStarter,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const shapeRefs = useRef<Map<string, Konva.Group>>(new Map());

  const [size, setSize] = useState({ width: 800, height: 600 });
  const [scale, setScale] = useState(0.8);
  const [pos, setPos] = useState({ x: 40, y: 40 });
  const [pulse, setPulse] = useState(0);
  const posRef = useRef({ x: 40, y: 40 });
  const pinchRef = useRef<number | null>(null);
  // Canvas is locked (stationary) by default so editing/clicking never drags the floor plan away
  const [isPanUnlocked, setIsPanUnlocked] = useState(false);
  const [objectMenuOpen, setObjectMenuOpen] = useState(false);
  posRef.current = pos;

  // Product count per object
  const countByObj = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      if (p.object_id) map.set(p.object_id, (map.get(p.object_id) || 0) + 1);
    }
    return map;
  }, [products]);

  // Fit warehouse to viewport
  const fitView = () => {
    if (!containerRef.current) return;
    const cw = containerRef.current.clientWidth || 800;
    const ch = containerRef.current.clientHeight || 600;
    const mapW = warehouse.width_m * PX_PER_METER;
    const mapH = warehouse.length_m * PX_PER_METER;
    const pad = 48;
    const nextScale = Math.min((cw - pad * 2) / mapW, (ch - pad * 2) / mapH, 1.35);
    const clamped = Math.max(0.28, nextScale);
    setScale(clamped);
    setPos({
      x: (cw - mapW * clamped) / 2,
      y: (ch - mapH * clamped) / 2,
    });
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      setSize({ width: el.clientWidth, height: el.clientHeight });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (size.width > 0 && size.height > 0) {
      fitView();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warehouse.id, warehouse.width_m, warehouse.length_m, size.width, size.height]);

  // Geser halus ke target pencarian + denyut singkat (30fps, berhenti setelah ~4,5 dtk)
  useEffect(() => {
    if (!highlightedObjectId) {
      setPulse(0);
      return;
    }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const startPulse = () => {
      if (reduce) return setPulse(0.5);
      const s = performance.now();
      let last = 0;
      const tick = (now: number) => {
        if (now - s > 4500) return setPulse(0.5);
        if (now - last >= 33) {
          last = now;
          setPulse((Math.sin((now - s) / 260) + 1) / 2);
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    const target = objects.find((o) => o.id === highlightedObjectId);
    if (target && !isEditMode && size.width > 0 && size.height > 0) {
      const to = {
        x: size.width / 2 - (target.x + target.width / 2) * PX_PER_METER * scale,
        y: size.height / 2 - (target.y + target.height / 2) * PX_PER_METER * scale,
      };
      const from = { ...posRef.current };
      if (reduce) {
        setPos(to);
        startPulse();
      } else {
        const t0 = performance.now();
        const move = (now: number) => {
          const k = Math.min(1, (now - t0) / 300);
          const e = 1 - Math.pow(1 - k, 3);
          setPos({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e });
          if (k < 1) raf = requestAnimationFrame(move);
          else startPulse();
        };
        raf = requestAnimationFrame(move);
      }
    } else {
      startPulse();
    }
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightedObjectId]);

  // Attach transformer to selected shape in edit mode
  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    if (isEditMode && selectedObjectId) {
      const node = shapeRefs.current.get(selectedObjectId);
      if (node) {
        tr.nodes([node]);
        tr.forceUpdate();
        tr.getLayer()?.batchDraw();
        return;
      }
    }
    tr.nodes([]);
    tr.getLayer()?.batchDraw();
  }, [isEditMode, selectedObjectId, objects]);

  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const oldScale = scale;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const scaleBy = 1.1;
    const direction = e.evt.deltaY > 0 ? -1 : 1;
    const newScale = Math.min(2.6, Math.max(0.25, direction > 0 ? oldScale * scaleBy : oldScale / scaleBy));
    const mousePointTo = {
      x: (pointer.x - pos.x) / oldScale,
      y: (pointer.y - pos.y) / oldScale,
    };
    setScale(newScale);
    setPos({
      x: pointer.x - mousePointTo.x * newScale,
      y: pointer.y - mousePointTo.y * newScale,
    });
  };

  const handleTouchMove = (e: Konva.KonvaEventObject<TouchEvent>) => {
    const t = e.evt.touches;
    const stage = stageRef.current;
    if (t.length !== 2 || !stage) return;
    e.evt.preventDefault();
    if (stage.isDragging()) stage.stopDrag();
    const rect = stage.container().getBoundingClientRect();
    const c = {
      x: (t[0].clientX + t[1].clientX) / 2 - rect.left,
      y: (t[0].clientY + t[1].clientY) / 2 - rect.top,
    };
    const dist = Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const last = pinchRef.current;
    pinchRef.current = dist;
    if (!last) return;
    const next = Math.min(2.6, Math.max(0.25, scale * (dist / last)));
    const wx = (c.x - pos.x) / scale;
    const wy = (c.y - pos.y) / scale;
    setScale(next);
    setPos({ x: c.x - wx * next, y: c.y - wy * next });
  };

  const handleZoomBtn = (factor: number) => {
    const newScale = Math.min(2.6, Math.max(0.25, scale * factor));
    const cx = size.width / 2;
    const cy = size.height / 2;
    const worldX = (cx - pos.x) / scale;
    const worldY = (cy - pos.y) / scale;
    setScale(newScale);
    setPos({
      x: cx - worldX * newScale,
      y: cy - worldY * newScale,
    });
  };

  // Sort objects so big floor zones never swallow clicks on racks/pallets inside them
  const sortedObjects = useMemo(() => {
    const layerOrder: Record<MapObjectType, number> = {
      floor_zone: 0,
      pallet: 1,
      rack: 2,
      landmark: 3,
    };
    return [...objects].sort((a, b) => {
      const layerDiff = (layerOrder[a.type] ?? 2) - (layerOrder[b.type] ?? 2);
      if (layerDiff !== 0) return layerDiff;
      // Smaller area renders on top so it stays easy to click
      return b.width * b.height - a.width * a.height;
    });
  }, [objects]);

  const gridLines = useMemo(() => {
    const lines: React.ReactNode[] = [];
    const maxW = warehouse.width_m * PX_PER_METER;
    const maxH = warehouse.length_m * PX_PER_METER;
    for (let x = 0; x <= warehouse.width_m; x += 1) {
      const major = x % 5 === 0;
      lines.push(
        <Line
          key={`vx-${x}`}
          points={[x * PX_PER_METER, 0, x * PX_PER_METER, maxH]}
          stroke={major ? '#cbd5e1' : '#e8edf2'}
          strokeWidth={major ? 1.4 : 0.8}
          listening={false}
        />
      );
      if (major) {
        lines.push(
          <Text
            key={`vtx-${x}`}
            x={x * PX_PER_METER - 12}
            y={-22}
            text={`${x}m`}
            fontSize={12}
            fill="#64748b"
            fontStyle="600"
            listening={false}
          />
        );
      }
    }
    for (let y = 0; y <= warehouse.length_m; y += 1) {
      const major = y % 5 === 0;
      lines.push(
        <Line
          key={`hy-${y}`}
          points={[0, y * PX_PER_METER, maxW, y * PX_PER_METER]}
          stroke={major ? '#cbd5e1' : '#e8edf2'}
          strokeWidth={major ? 1.4 : 0.8}
          listening={false}
        />
      );
      if (major) {
        lines.push(
          <Text
            key={`hty-${y}`}
            x={-30}
            y={y * PX_PER_METER - 6}
            text={`${y}m`}
            fontSize={12}
            fill="#64748b"
            fontStyle="600"
            listening={false}
          />
        );
      }
    }
    return lines;
  }, [warehouse.width_m, warehouse.length_m]);

  const selectedObj = objects.find((o) => o.id === selectedObjectId) || null;

  return (
    <div ref={containerRef} className="relative h-full w-full touch-none overflow-hidden bg-[#eef2f6]">
      <Stage
        ref={stageRef}
        width={size.width}
        height={size.height}
        scaleX={scale}
        scaleY={scale}
        x={pos.x}
        y={pos.y}
        draggable={!isEditMode || isPanUnlocked}
        style={{ cursor: !isEditMode || isPanUnlocked ? 'grab' : 'default' }}
        onDragEnd={(e) => {
          if (e.target === e.target.getStage()) {
            setPos({ x: e.target.x(), y: e.target.y() });
          }
        }}
        onWheel={handleWheel}
        onTouchMove={handleTouchMove}
        onTouchEnd={() => {
          pinchRef.current = null;
        }}
        onClick={(e) => {
          if (e.target === e.target.getStage()) onSelectObject(null);
        }}
        onTap={(e) => {
          if (e.target === e.target.getStage()) onSelectObject(null);
        }}
      >
        {/* Lapisan latar statis: tidak ikut digambar ulang saat objek/denyut berubah */}
        <Layer listening={false}>
          {/* Warehouse floor slab */}
          <Rect
            x={0}
            y={0}
            width={warehouse.width_m * PX_PER_METER}
            height={warehouse.length_m * PX_PER_METER}
            fill="#ffffff"
            cornerRadius={8}
            shadowColor="#0f172a"
            shadowBlur={24}
            shadowOpacity={0.07}
            shadowOffsetY={4}
            listening={false}
          />
          {gridLines}

          {/* Perimeter Wall */}
          <Rect
            x={0}
            y={0}
            width={warehouse.width_m * PX_PER_METER}
            height={warehouse.length_m * PX_PER_METER}
            stroke="#334155"
            strokeWidth={4}
            cornerRadius={8}
            listening={false}
          />

          {/* Main aisle subtle guide label */}
          <Text
            x={6.2 * PX_PER_METER}
            y={9.4 * PX_PER_METER}
            text="LORONG UTAMA"
            fontSize={13}
            fontStyle="700"
            letterSpacing={3}
            fill="#cbd5e1"
            listening={false}
          />
        </Layer>

        <Layer>
          {/* Map Objects (sorted: floor zones bottom, smaller objects on top) */}
          {sortedObjects.map((obj) => {
            const w = obj.width * PX_PER_METER;
            const h = obj.height * PX_PER_METER;
            const x = obj.x * PX_PER_METER;
            const y = obj.y * PX_PER_METER;
            const isSelected = selectedObjectId === obj.id;
            const isHighlighted = highlightedObjectId === obj.id;
            const isMoveTarget = movingProduct && obj.type !== 'landmark';
            const isDimmed = movingProduct && obj.type === 'landmark';
            const prodCount = countByObj.get(obj.id) || 0;

            return (
              <Group
                key={obj.id}
                x={x}
                y={y}
                opacity={isDimmed ? 0.35 : 1}
                draggable={isEditMode}
                ref={(node) => {
                  if (node) shapeRefs.current.set(obj.id, node);
                  else shapeRefs.current.delete(obj.id);
                }}
                onMouseDown={(e) => {
                  e.cancelBubble = true;
                  onSelectObject(obj);
                }}
                onTouchStart={(e) => {
                  e.cancelBubble = true;
                  onSelectObject(obj);
                }}
                onDragStart={(e) => {
                  e.cancelBubble = true;
                  onSelectObject(obj);
                }}
                onClick={(e) => {
                  e.cancelBubble = true;
                  onSelectObject(obj);
                }}
                onTap={(e) => {
                  e.cancelBubble = true;
                  onSelectObject(obj);
                }}
                onDragEnd={(e) => {
                  if (!isEditMode) return;
                  const nx = snap(Math.max(0, Math.min(warehouse.width_m - obj.width, e.target.x() / PX_PER_METER)));
                  const ny = snap(Math.max(0, Math.min(warehouse.length_m - obj.height, e.target.y() / PX_PER_METER)));
                  e.target.x(nx * PX_PER_METER);
                  e.target.y(ny * PX_PER_METER);
                  onUpdateObject(obj.id, { x: nx, y: ny });
                }}
                onTransformEnd={(e) => {
                  if (!isEditMode) return;
                  const node = e.target;
                  const scaleX = node.scaleX();
                  const scaleY = node.scaleY();
                  node.scaleX(1);
                  node.scaleY(1);
                  const nw = Math.max(0.5, snap((w * scaleX) / PX_PER_METER));
                  const nh = Math.max(0.5, snap((h * scaleY) / PX_PER_METER));
                  const nx = snap(Math.max(0, Math.min(warehouse.width_m - nw, node.x() / PX_PER_METER)));
                  const ny = snap(Math.max(0, Math.min(warehouse.length_m - nh, node.y() / PX_PER_METER)));
                  node.x(nx * PX_PER_METER);
                  node.y(ny * PX_PER_METER);
                  onUpdateObject(obj.id, { x: nx, y: ny, width: nw, height: nh });
                }}
              >
                {/* Guaranteed solid hit area (extra padding on small objects like Tiang) */}
                <Rect
                  x={w < 48 ? -6 : 0}
                  y={h < 48 ? -6 : 0}
                  width={w < 48 ? w + 12 : w}
                  height={h < 48 ? h + 12 : h}
                  fill="rgba(0,0,0,0.001)"
                />

                {/* Animated search highlight ring */}
                {isHighlighted && (
                  <Rect
                    x={-8 - pulse * 5}
                    y={-8 - pulse * 5}
                    width={w + 16 + pulse * 10}
                    height={h + 16 + pulse * 10}
                    stroke="#ea580c"
                    strokeWidth={4}
                    cornerRadius={12}
                    fill="rgba(234, 88, 12, 0.14)"
                    listening={false}
                  />
                )}

                {/* Move-mode inviting ring */}
                {isMoveTarget && (
                  <Rect
                    x={-4}
                    y={-4}
                    width={w + 8}
                    height={h + 8}
                    stroke="#16a34a"
                    strokeWidth={2.5}
                    dash={[6, 4]}
                    cornerRadius={9}
                    fill="rgba(22, 163, 74, 0.08)"
                    listening={false}
                  />
                )}

                {/* Main Body */}
                <Rect
                  width={w}
                  height={h}
                  fill={
                    obj.type === 'floor_zone'
                      ? `${obj.color}1f`
                      : obj.type === 'landmark'
                      ? `${obj.color}28`
                      : obj.type === 'pallet'
                      ? `${obj.color}33`
                      : `${obj.color}22`
                  }
                  stroke={isHighlighted ? '#ea580c' : isSelected ? '#0f172a' : obj.color}
                  strokeWidth={isHighlighted ? 3.5 : isSelected ? 2.5 : obj.type === 'floor_zone' ? 2.2 : 2}
                  dash={obj.type === 'floor_zone' ? [8, 5] : undefined}
                  cornerRadius={obj.type === 'landmark' ? 6 : 7}
                  shadowColor="#0f172a"
                  shadowBlur={isSelected || isHighlighted ? 12 : 4}
                  shadowOpacity={isSelected || isHighlighted ? 0.18 : 0.08}
                  shadowOffsetY={2}
                />

                {/* Rack visual details: shelf dividers & front-facing stripe */}
                {obj.type === 'rack' && (
                  <>
                    <Rect
                      x={0}
                      y={obj.rotation === 0 ? h - 7 : 0}
                      width={obj.rotation === 0 ? w : 7}
                      height={obj.rotation === 0 ? 7 : h}
                      fill={obj.color}
                      cornerRadius={obj.rotation === 0 ? [0, 0, 6, 6] : [6, 0, 0, 6]}
                      listening={false}
                    />
                    {obj.rotation === 0
                      ? Array.from({ length: Math.max(1, Math.floor(obj.width) - 1) }).map((_, i) => (
                          <Line
                            key={i}
                            points={[(i + 1) * PX_PER_METER, 4, (i + 1) * PX_PER_METER, h - 10]}
                            stroke={obj.color}
                            strokeWidth={1}
                            opacity={0.35}
                            listening={false}
                          />
                        ))
                      : Array.from({ length: Math.max(1, Math.floor(obj.height) - 1) }).map((_, i) => (
                          <Line
                            key={i}
                            points={[10, (i + 1) * PX_PER_METER, w - 4, (i + 1) * PX_PER_METER]}
                            stroke={obj.color}
                            strokeWidth={1}
                            opacity={0.35}
                            listening={false}
                          />
                        ))}
                  </>
                )}

                {/* Pallet wooden slats */}
                {obj.type === 'pallet' && (
                  <>
                    <Line points={[8, h / 3, w - 8, h / 3]} stroke={obj.color} strokeWidth={1.2} opacity={0.4} listening={false} />
                    <Line points={[8, (h * 2) / 3, w - 8, (h * 2) / 3]} stroke={obj.color} strokeWidth={1.2} opacity={0.4} listening={false} />
                    <Line points={[w / 3, 8, w / 3, h - 8]} stroke={obj.color} strokeWidth={1.2} opacity={0.4} listening={false} />
                    <Line points={[(w * 2) / 3, 8, (w * 2) / 3, h - 8]} stroke={obj.color} strokeWidth={1.2} opacity={0.4} listening={false} />
                  </>
                )}

                {/* Label */}
                {obj.type === 'landmark' && w < 52 && h < 52 ? (
                  <Text
                    x={-28}
                    y={h + 4}
                    width={w + 56}
                    text={obj.name}
                    fontSize={11}
                    fontStyle="700"
                    fill="#334155"
                    align="center"
                    listening={false}
                  />
                ) : obj.type === 'rack' && h > w * 1.8 ? (
                  <Text
                    x={w / 2}
                    y={h / 2}
                    width={h - 14}
                    height={w - 8}
                    offsetX={(h - 14) / 2}
                    offsetY={(w - 8) / 2}
                    rotation={-90}
                    text={obj.name}
                    fontSize={w < 58 ? 10 : 11.5}
                    fontStyle="700"
                    fill="#0f172a"
                    align="center"
                    verticalAlign="middle"
                    wrap="word"
                    lineHeight={1.15}
                    listening={false}
                  />
                ) : (
                  <Text
                    x={6}
                    y={6}
                    width={Math.max(20, w - 12)}
                    height={Math.max(16, h - 12)}
                    text={obj.name}
                    fontSize={w < 75 || h < 55 ? 10 : 11.5}
                    fontStyle="700"
                    fill="#0f172a"
                    align="center"
                    verticalAlign="middle"
                    wrap="word"
                    lineHeight={1.2}
                    listening={false}
                  />
                )}

                {/* Top-right levels badge */}
                {obj.type !== 'landmark' && obj.levels_count > 1 && (
                  <Group x={w - 30} y={-9} listening={false}>
                    <Rect width={30} height={18} fill={obj.color} cornerRadius={9} />
                    <Text
                      width={30}
                      height={18}
                      text={`${obj.levels_count}T`}
                      fontSize={10}
                      fontStyle="700"
                      fill="#ffffff"
                      align="center"
                      verticalAlign="middle"
                    />
                  </Group>
                )}

                {/* Bottom-left product count badge */}
                {obj.type !== 'landmark' && prodCount > 0 && (
                  <Group x={-6} y={h - 12} listening={false}>
                    <Rect width={28} height={18} fill="#0f172a" cornerRadius={9} />
                    <Text
                      width={28}
                      height={18}
                      text={`${prodCount}`}
                      fontSize={10}
                      fontStyle="700"
                      fill="#ffffff"
                      align="center"
                      verticalAlign="middle"
                    />
                  </Group>
                )}
              </Group>
            );
          })}

          {isEditMode && (
            <Transformer
              ref={transformerRef}
              rotateEnabled={false}
              shouldOverdrawWholeArea={false}
              ignoreStroke={true}
              borderStroke="#0f172a"
              borderStrokeWidth={2}
              anchorFill="#ffffff"
              anchorStroke="#0f172a"
              anchorSize={10}
              anchorCornerRadius={2}
              boundBoxFunc={(oldBox, newBox) => {
                if (newBox.width < 24 || newBox.height < 24) return oldBox;
                return newBox;
              }}
            />
          )}
        </Layer>
      </Stage>

      {/* Edit Mode Quick-Add Toolbar */}
      {isEditMode && (
        <div className="absolute left-3 top-3 z-10 flex max-w-[calc(100%-24px)] flex-wrap items-center gap-1 rounded-xl border border-amber-300 bg-white/95 p-1 shadow-lg backdrop-blur">
          <span className="flex items-center gap-1 px-1.5 text-[11px] font-bold text-amber-700">
            <Grid3X3 className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Tambah:</span>
          </span>
          {(['rack', 'pallet', 'floor_zone', 'landmark'] as MapObjectType[]).map((type) => (
            <button
              key={type}
              onClick={() => onAddObject(type)}
              className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800"
            >
              <Plus className="h-3 w-3" />
              {OBJECT_TYPE_META[type].shortLabel}
            </button>
          ))}
          {selectedObj && (
            <>
              <div className="mx-0.5 h-4 w-px bg-slate-200" />
              <button
                onClick={() =>
                  onUpdateObject(selectedObj.id, {
                    width: selectedObj.height,
                    height: selectedObj.width,
                    rotation: selectedObj.rotation === 0 ? 90 : 0,
                  })
                }
                className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                title="Putar 90° (R)"
              >
                <RotateCw className="h-3 w-3" />
                Putar
              </button>
              <button
                onClick={() => onDuplicateObject(selectedObj)}
                className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                title="Duplikat objek terpilih"
              >
                <Copy className="h-3 w-3" />
              </button>
              <button
                onClick={() => onDeleteObject(selectedObj.id)}
                className="flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                title="Hapus objek terpilih (Del)"
              >
                <Trash2 className="h-3 w-3" />
                Hapus
              </button>
            </>
          )}
          {objects.length > 0 && (
            <>
              <div className="mx-0.5 h-4 w-px bg-slate-200" />
              <div className="relative">
                <button
                  onClick={() => setObjectMenuOpen((v) => !v)}
                  className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                    objectMenuOpen
                      ? 'border-slate-800 bg-slate-800 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                  title="Pilih objek dari daftar"
                >
                  <List className="h-3 w-3" />
                  <span>Daftar ({objects.length})</span>
                </button>
                {objectMenuOpen && (
                  <div className="custom-scrollbar absolute left-0 top-full z-30 mt-1.5 max-h-64 w-60 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                    {sortedObjects.map((o) => {
                      const active = selectedObjectId === o.id;
                      return (
                        <button
                          key={o.id}
                          onClick={() => {
                            onSelectObject(o);
                            setObjectMenuOpen(false);
                          }}
                          className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                            active ? 'bg-emerald-50 font-bold text-emerald-800' : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-sm"
                            style={{ backgroundColor: o.color }}
                          />
                          <span className="min-w-0 flex-1 truncate">{o.name}</span>
                          <span className="shrink-0 text-[10px] text-slate-400">
                            {OBJECT_TYPE_META[o.type].shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <button
                onClick={onClearLayout}
                className="flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                title="Kosongkan seluruh denah (hapus semua rak, palet, zona, dan patokan)"
              >
                <Trash2 className="h-3 w-3" />
                Kosongkan
              </button>
            </>
          )}
        </div>
      )}

      {/* Zoom & Canvas Lock Controls */}
      <div className="absolute bottom-4 right-4 z-10 flex flex-col gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-md backdrop-blur">
        <button
          onClick={() => setIsPanUnlocked((v) => !v)}
          className={`${isEditMode ? 'flex' : 'hidden'} h-9 w-9 items-center justify-center rounded-lg transition ${
            isPanUnlocked
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
          title={isPanUnlocked ? 'Geser peta aktif (klik untuk kunci agar rak tidak tergeser)' : 'Peta terkunci saat edit (klik untuk geser peta)'}
        >
          {isPanUnlocked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
        </button>
        <div className={`mx-1 h-px bg-slate-200 ${isEditMode ? '' : 'hidden'}`} />
        <button
          onClick={() => handleZoomBtn(1.2)}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
          title="Perbesar"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          onClick={() => handleZoomBtn(0.82)}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
          title="Perkecil"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          onClick={fitView}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
          title="Pas-kan & pusatkan ke layar"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>

      {/* Empty Canvas Onboarding State */}
      {objects.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
          <div className="pointer-events-auto max-w-sm rounded-2xl border border-slate-200 bg-white/95 p-6 text-center shadow-xl backdrop-blur">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Grid3X3 className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-extrabold text-slate-900">Denah Gudang Masih Kosong</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Mulai bangun denah sesuai posisi asli gudang Anda dengan menambah rak, palet, zona lantai, atau patokan visual.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {!isEditMode && onEnterEditMode && (
                <button
                  onClick={onEnterEditMode}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-800"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Mulai Edit Layout
                </button>
              )}
              {isEditMode && (
                <button
                  onClick={() => onAddObject('rack')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Rak Pertama
                </button>
              )}
              {onRestoreStarter && (
                <button
                  onClick={onRestoreStarter}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  Muat Denah Contoh
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Subtle scale badge + Legend */}
      <div className="pointer-events-none absolute bottom-4 left-4 hidden flex-col gap-1.5 sm:flex">
        {objects.length > 0 && (
          <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1 text-[10px] font-semibold text-slate-600 shadow-sm backdrop-blur">
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-600/80" /> Rak</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-amber-500/80" /> Palet</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-dashed border-cyan-600 bg-cyan-500/20" /> Zona</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-slate-500/70" /> Patokan</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Dicari</span>
          </div>
        )}
        <div className="w-fit rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1 text-[11px] font-medium text-slate-600 shadow-sm">
          {warehouse.width_m}m × {warehouse.length_m}m • Grid 0,5m • {Math.round(scale * 100)}%
        </div>
      </div>
    </div>
  );
};
