"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DndContext, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { Badge } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/lib/errors";

export type KCard = { id: string; col: string; title: string; subtitle?: string; meta?: string; href: string; badge?: string };
export type KCol = { id: string; label: string };

function Card({ c }: { c: KCard }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: c.id });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined }}
      className={cn("cursor-grab rounded-lg border border-slate-200 bg-white p-2.5 text-sm shadow-sm active:cursor-grabbing", isDragging && "z-20 opacity-80 shadow-lg")}>
      <Link href={c.href} className="font-medium text-slate-900 hover:text-brand-700" onPointerDown={(e) => e.stopPropagation()}>{c.title}</Link>
      {c.subtitle && <p className="truncate text-xs text-slate-500">{c.subtitle}</p>}
      <div className="mt-1.5 flex items-center justify-between gap-1">
        {c.badge ? <Badge value={c.badge} /> : <span />}
        {c.meta && <span className="text-xs text-slate-400">{c.meta}</span>}
      </div>
    </div>
  );
}

function Column({ col, cards }: { col: KCol; cards: KCard[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: col.id });
  return (
    <div ref={setNodeRef} className={cn("flex w-64 shrink-0 flex-col rounded-xl border bg-slate-100/60", isOver ? "border-brand-500 bg-brand-50/50" : "border-slate-200")}>
      <div className="flex items-center justify-between px-3 py-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">{col.label}</h4>
        <span className="rounded-full bg-white px-2 text-xs text-slate-500">{cards.length}</span>
      </div>
      <div className="flex min-h-24 flex-col gap-2 overflow-y-auto px-2 pb-2" style={{ maxHeight: "70vh" }}>
        {cards.map((c) => <Card key={c.id} c={c} />)}
      </div>
    </div>
  );
}

export function Kanban({ columns, cards, onMove }: { columns: KCol[]; cards: KCard[]; onMove: (id: string, col: string) => Promise<ActionResult> }) {
  const router = useRouter();
  const [items, setItems] = useState(cards);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }));

  // keep in sync when the server sends fresh data
  const key = cards.map((c) => c.id + c.col).join("|");
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) { setLastKey(key); setItems(cards); }

  function onDragEnd(e: DragEndEvent) {
    const id = String(e.active.id); const to = e.over ? String(e.over.id) : null;
    const card = items.find((c) => c.id === id);
    if (!card || !to || to === card.col) return;
    const prev = items;
    setItems(items.map((c) => (c.id === id ? { ...c, col: to } : c)));
    setError(null);
    start(async () => {
      const r = await onMove(id, to);
      if (r.error) { setItems(prev); setError(r.error); } else router.refresh();
    });
  }

  return (
    <div>
      {error && <p role="alert" className="mb-2 rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="flex gap-3 overflow-x-auto pb-3">
          {columns.map((col) => <Column key={col.id} col={col} cards={items.filter((c) => c.col === col.id)} />)}
        </div>
      </DndContext>
    </div>
  );
}
