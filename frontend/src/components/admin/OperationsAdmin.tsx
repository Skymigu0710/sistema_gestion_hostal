"use client";

import { useCallback, useEffect, useState } from "react";
import { Select } from "@/components/Select";
import { Badge, Button, Card, ErrorBox, Field, inputCls } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { hhmm, todayISO } from "@/lib/format";
import type { ParkingStatus, Shift, User } from "@/lib/types";

interface ScheduleEntry {
  id: number;
  userId: number;
  userName: string;
  date: string;
  type: "REST" | "COVER";
  shiftId: number | null;
  shiftName: string | null;
  fromTime: string | null;
  note: string | null;
}

const dayLabel = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("es-PE", { weekday: "short", day: "2-digit", month: "2-digit" });

/** Descansos y coberturas (descansero) por fecha. */
export function ScheduleAdmin() {
  const ro = useAuth().user?.role === "VIEWER";
  const [list, setList] = useState<ScheduleEntry[]>([]);
  const [workers, setWorkers] = useState<User[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [userId, setUserId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [type, setType] = useState<"REST" | "COVER">("REST");
  const [shiftId, setShiftId] = useState("");
  const [fromTime, setFromTime] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => api<ScheduleEntry[]>("/api/schedule").then(setList).catch((e) => setError(errorMessage(e))), []);

  useEffect(() => {
    load();
    api<User[]>("/api/users").then((u) => setWorkers(u.filter((x) => x.role === "WORKER" && x.active)));
    api<Shift[]>("/api/shifts").then((s) => setShifts(s.filter((x) => x.active)));
  }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/schedule", {
        method: "POST",
        body: {
          userId: Number(userId),
          date,
          type,
          shiftId: type === "COVER" ? Number(shiftId) : null,
          fromTime: type === "COVER" && fromTime ? fromTime : null,
          note: note || null,
        },
      });
      setNote("");
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    if (!confirm("¿Quitar esta entrada del calendario?")) return;
    try {
      await api(`/api/schedule/${id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const btn = (on: boolean) =>
    `min-h-11 rounded-lg border text-sm font-semibold ${on ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {!ro && (
        <Card className="h-fit lg:order-2">
          <form onSubmit={add} className="space-y-3">
            <h2 className="font-bold text-blue-900">Programar</h2>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={btn(type === "REST")} onClick={() => setType("REST")}>
                Descanso
              </button>
              <button type="button" className={btn(type === "COVER")} onClick={() => setType("COVER")}>
                Cubre turno
              </button>
            </div>
            <Field label="Trabajador">
              <Select value={userId} onChange={(e) => setUserId(e.target.value)} required>
                <option value="">Elige…</option>
                {workers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                    {w.shift ? ` (${w.shift.name})` : " (descansero)"}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Fecha">
              <input className={inputCls} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            {type === "COVER" && (
              <>
                <Field label="Turno que cubre">
                  <Select value={shiftId} onChange={(e) => setShiftId(e.target.value)} required>
                    <option value="">Elige…</option>
                    {shifts.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({hhmm(s.startTime)}–{hhmm(s.endTime)})
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Puede ingresar desde" hint="Vacío = 1 hora antes del turno.">
                  <input className={inputCls} type="time" value={fromTime} onChange={(e) => setFromTime(e.target.value)} />
                </Field>
              </>
            )}
            <Field label="Nota">
              <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} />
            </Field>
            <ErrorBox message={error} />
            <Button type="submit" className="w-full" disabled={busy || !userId || (type === "COVER" && !shiftId)}>
              Guardar
            </Button>
            <p className="text-xs text-slate-500">
              En su día de descanso el trabajador no puede ingresar. El descansero es un trabajador sin turno fijo: solo ingresa los días que cubre.
            </p>
          </form>
        </Card>
      )}
      <div className="space-y-2 lg:order-1 lg:col-span-2">
        {ro && <ErrorBox message={error} />}
        {list.map((e) => (
          <Card key={e.id} className="flex items-start justify-between gap-2 !p-3 text-sm">
            <div>
              <div className="font-semibold text-slate-800">
                {dayLabel(e.date)} · {e.userName}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1 text-slate-600">
                {e.type === "REST" ? (
                  <Badge tone="amber">Descanso</Badge>
                ) : (
                  <>
                    <Badge tone="blue">Cubre {e.shiftName}</Badge>
                    {e.fromTime && <span>desde {hhmm(e.fromTime)}</span>}
                  </>
                )}
                {e.note && <span>· {e.note}</span>}
              </div>
            </div>
            {!ro && (
              <Button variant="ghost" className="!min-h-9" onClick={() => remove(e.id)}>
                Quitar
              </Button>
            )}
          </Card>
        ))}
        {list.length === 0 && <p className="text-sm text-slate-500">No hay descansos ni coberturas programados desde hace 7 días.</p>}
      </div>
    </div>
  );
}

/** Capacidad de la cochera (gratis) y espacios en uso. */
export function ParkingAdmin() {
  const ro = useAuth().user?.role === "VIEWER";
  const [status, setStatus] = useState<ParkingStatus | null>(null);
  const [car, setCar] = useState("");
  const [moto, setMoto] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      api<ParkingStatus>("/api/stays/parking")
        .then((s) => {
          setStatus(s);
          setCar(String(s.carSpaces));
          setMoto(String(s.motoSpaces));
        })
        .catch((e) => setError(errorMessage(e))),
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setError(null);
    try {
      await api("/api/settings", { method: "PUT", body: { parking_car_spaces: Number(car), parking_moto_spaces: Number(moto) } });
      setMsg("Capacidad guardada");
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="h-fit">
        <form onSubmit={save} className="space-y-3">
          <h2 className="font-bold text-blue-900">Espacios de cochera</h2>
          <p className="text-sm text-slate-600">La cochera es gratis. Con 0 espacios no se puede asignar cochera al registrar un ingreso.</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Carros">
              <input className={inputCls} type="number" min="0" required disabled={ro} value={car} onChange={(e) => setCar(e.target.value)} />
            </Field>
            <Field label="Motos">
              <input className={inputCls} type="number" min="0" required disabled={ro} value={moto} onChange={(e) => setMoto(e.target.value)} />
            </Field>
          </div>
          <ErrorBox message={error} />
          {msg && <p className="text-sm text-emerald-700">{msg}</p>}
          {!ro && <Button type="submit">Guardar</Button>}
        </form>
      </Card>
      <Card className="h-fit">
        <h2 className="mb-2 font-bold text-blue-900">En uso ahora</h2>
        {status && (
          <p className="mb-2 text-sm text-slate-700">
            Carros: {status.carUsed} de {status.carSpaces} · Motos: {status.motoUsed} de {status.motoSpaces}
          </p>
        )}
        <ul className="space-y-1 text-sm">
          {status?.spots.map((s) => (
            <li key={s.stayId} className="rounded-lg bg-slate-50 px-3 py-2">
              Hab. <strong>{s.room}</strong> · {s.type === "CAR" ? "Carro" : "Moto"}
              {s.note ? ` · ${s.note}` : ""}
            </li>
          ))}
        </ul>
        {status && status.spots.length === 0 && <p className="text-sm text-slate-500">No hay vehículos en la cochera.</p>}
      </Card>
    </div>
  );
}
