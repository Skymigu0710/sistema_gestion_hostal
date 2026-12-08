"use client";

import { Select } from "@/components/Select";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, ErrorBox, Field, Modal, inputCls } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { hhmm, money } from "@/lib/format";
import { rateLabel, type BillingMode, type RoomRate, type RoomType } from "@/lib/types";

type Editing = { kind: "type"; item: RoomType | null } | { kind: "rate"; type: RoomType; item: RoomRate | null } | null;

export function RoomTypesAdmin({ onChanged }: { onChanged?: () => void }) {
  const ro = useAuth().user?.role === "VIEWER"; // visualizador: solo lectura
  const [types, setTypes] = useState<RoomType[]>([]);
  const [editing, setEditing] = useState<Editing>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () => api<RoomType[]>("/api/room-types").then(setTypes).catch((e) => setError(errorMessage(e))),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  const saved = () => {
    setEditing(null);
    load();
    onChanged?.();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-blue-900">Tipos de habitación y tarifas</h2>
        {!ro && (
        <Button onClick={() => setEditing({ kind: "type", item: null })}>+ Nuevo tipo</Button>
        )}
      </div>
      <ErrorBox message={editing ? null : error} />

      {types.map((t) => (
        <Card key={t.id} className="space-y-3 !p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <strong className="text-slate-900">{t.name}</strong>
              <Badge tone={t.active ? "green" : "slate"}>{t.active ? "Activo" : "Inactivo"}</Badge>
            </div>
            {!ro && (
            <Button variant="secondary" onClick={() => setEditing({ kind: "type", item: t })}>
              Editar
            </Button>
            )}
          </div>

          <ul className="space-y-1.5">
            {t.rates.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <span className={r.active ? "" : "text-slate-400 line-through"}>
                  <strong>{rateLabel(r)}</strong> · {money(r.price)}
                  {r.mode === "NIGHT" && ` · salida ${hhmm(r.checkoutTime ?? "")}`}
                </span>
                {!ro && (
                <Button variant="ghost" className="!min-h-9" onClick={() => setEditing({ kind: "rate", type: t, item: r })}>
                  Editar
                </Button>
                )}
              </li>
            ))}
            {t.rates.length === 0 && <li className="text-sm text-slate-500">Sin tarifas. Agrega al menos una.</li>}
          </ul>

          {!ro && (

          <Button variant="secondary" className="w-full" onClick={() => setEditing({ kind: "rate", type: t, item: null })}>
            + Agregar tarifa
          </Button>
          )}
        </Card>
      ))}

      {editing?.kind === "type" && <TypeForm item={editing.item} onClose={() => setEditing(null)} onSaved={saved} />}
      {editing?.kind === "rate" && <RateForm type={editing.type} item={editing.item} onClose={() => setEditing(null)} onSaved={saved} />}
    </div>
  );
}

function TypeForm({ item, onClose, onSaved }: { item: RoomType | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(item?.name ?? "");
  const [active, setActive] = useState(item?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(item ? `/api/room-types/${item.id}` : "/api/room-types", { method: item ? "PUT" : "POST", body: { name, active } });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal title={item ? "Editar tipo" : "Nuevo tipo"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Nombre">
          <input className={inputCls} required value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" className="h-5 w-5" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Activo
        </label>
        <ErrorBox message={error} />
        <Button type="submit" className="w-full" disabled={busy}>
          Guardar
        </Button>
      </form>
    </Modal>
  );
}

function RateForm({ type, item, onClose, onSaved }: { type: RoomType; item: RoomRate | null; onClose: () => void; onSaved: () => void }) {
  const [mode, setMode] = useState<BillingMode>(item?.mode ?? "HOURLY");
  const [price, setPrice] = useState(item ? String(item.price) : "");
  const [hours, setHours] = useState(item?.hours ? String(item.hours) : "");
  const [checkout, setCheckout] = useState(item?.checkoutTime ? hhmm(item.checkoutTime) : "12:00");
  const [active, setActive] = useState(item?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = {
        mode,
        price: Number(price),
        hours: mode === "HOURLY" ? Number(hours) : null,
        checkoutTime: mode === "NIGHT" ? checkout : null,
        active,
      };
      await api(item ? `/api/rates/${item.id}` : `/api/room-types/${type.id}/rates`, { method: item ? "PUT" : "POST", body });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal title={`${item ? "Editar" : "Nueva"} tarifa · ${type.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Tipo de tarifa">
          <Select value={mode} onChange={(e) => setMode(e.target.value as BillingMode)}>
            <option value="HOURLY">Por horas</option>
            <option value="NIGHT">Por noche</option>
          </Select>
        </Field>
        {mode === "HOURLY" ? (
          <Field label="Horas incluidas" hint="Ej.: 2 para «2 horas a S/25».">
            <input className={inputCls} type="number" min="1" required value={hours} onChange={(e) => setHours(e.target.value)} />
          </Field>
        ) : (
          <Field label="Hora de salida" hint="Se ingresa a cualquier hora y se sale a esta hora.">
            <input className={inputCls} type="time" required value={checkout} onChange={(e) => setCheckout(e.target.value)} />
          </Field>
        )}
        <Field label="Monto (S/)">
          <input className={inputCls} type="number" min="0" step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" className="h-5 w-5" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Activa (se puede elegir al registrar)
        </label>
        <ErrorBox message={error} />
        <Button type="submit" className="w-full" disabled={busy}>
          Guardar
        </Button>
      </form>
    </Modal>
  );
}
