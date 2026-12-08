"use client";

import { useCallback, useEffect, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { Badge, Button, Card, ErrorBox, Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dateTime, hhmm, timeOnly, toLocalInput } from "@/lib/format";
import { inputCls } from "@/components/ui";
import type { Shift } from "@/lib/types";

interface WorkerSession {
  userId: number;
  name: string;
  email: string;
  shiftId: number | null;
  shift: string;
  shiftActive: boolean;
  schedule: string;
  session: { id: number; openedAt: string; expiresAt: string; extendedHours: number; openedBy: string | null; scheduled: boolean } | null;
}

type Action = { kind: "extend" | "start" | "close"; w: WorkerSession } | null;

/** Turnos abiertos de los trabajadores: abrir para cubrir, extender o cerrar. */
export function ShiftSessionsAdmin() {
  const ro = useAuth().user?.role === "VIEWER"; // visualizador: solo lectura
  const [list, setList] = useState<WorkerSession[] | null>(null);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<Action>(null);

  const load = useCallback(
    () =>
      api<WorkerSession[]>("/api/shift-sessions")
        .then((l) => {
          setError(null);
          setList(l);
        })
        .catch((e) => setError(errorMessage(e))),
    [],
  );

  useEffect(() => {
    load();
    api<Shift[]>("/api/shifts").then(setShifts).catch(() => setShifts([]));
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  const schedule = (s: string) => (s ? s.split("–").map(hhmm).join("–") : "");

  if (!list) return error ? <ErrorBox message={error} /> : <Spinner />;

  return (
    <div className="space-y-3">
      <div>
        <h2 className="font-bold text-blue-900">Turnos abiertos</h2>
        <p className="text-sm text-slate-600">
          Cada trabajador puede entrar desde 1 h antes de su horario y su turno vence 1 h después del fin. Si el siguiente turno falta o se demora,
          extiende hasta una hora el turno de quien está trabajando, o habilita al siguiente para iniciar antes. Lo que registre cada uno queda a nombre de su propio turno.
        </p>
      </div>
      <ErrorBox message={error} />

      {[...[...shifts].sort((a, b) => a.startTime.localeCompare(b.startTime)), null].map((sh) => {
        const groupWorkers = list.filter((w) => (sh ? w.shiftId === sh.id : w.shiftId == null));
        if (!sh && groupWorkers.length === 0) return null;
        return (
          <section key={sh?.id ?? "none"} className="space-y-2">
            <h3 className="flex flex-wrap items-center gap-2 text-sm font-bold uppercase tracking-wide text-blue-900">
              {sh ? `${sh.name} (${hhmm(sh.startTime)}–${hhmm(sh.endTime)})` : "Sin turno asignado"}
              {sh && !sh.active && <Badge tone="red">Turno desactivado: no pueden ingresar</Badge>}
            </h3>
            {groupWorkers.length === 0 && (
              <p className="rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-500">
                Sin trabajadores asignados. Asígnalos en Admin → Personal.
              </p>
            )}
            {groupWorkers.map((w) => (
              <Card key={w.userId} className="flex flex-wrap items-center justify-between gap-3 !p-3 text-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-slate-900">{w.name}</strong>
                    {w.session?.scheduled ? (
                      <Badge tone="amber">Habilitado desde {timeOnly(w.session.openedAt)}</Badge>
                    ) : w.session ? (
                      <Badge tone="green">Turno abierto</Badge>
                    ) : (
                      <Badge tone="slate">Sin turno abierto</Badge>
                    )}
                  </div>
                  <div className="text-slate-500">
                    {w.shift} {w.schedule ? `(${schedule(w.schedule)})` : ""}
                  </div>
                  {w.session && (
                    <div className="text-slate-700">
                      {w.session.scheduled ? "Podrá entrar desde" : "Desde"} {dateTime(w.session.openedAt)} · vence <strong>{dateTime(w.session.expiresAt)}</strong>
                      {w.session.extendedHours > 0 ? ` · extendido` : ""}
                      {w.session.openedBy ? ` · abierto por ${w.session.openedBy}` : ""}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {ro || !w.shiftActive ? null : w.session ? (
                    <>
                      {!w.session.scheduled && (
                        <Button variant="secondary" className="!min-h-9" onClick={() => setAction({ kind: "extend", w })}>
                          Extender hasta…
                        </Button>
                      )}
                      <Button variant="ghost" className="!min-h-9 !text-red-600" onClick={() => setAction({ kind: "close", w })}>
                        Cerrar turno
                      </Button>
                    </>
                  ) : (
                    <Button variant="secondary" className="!min-h-9" onClick={() => setAction({ kind: "start", w })}>
                      Iniciar turno desde…
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </section>
        );
      })}
      {list.length === 0 && <p className="text-sm text-slate-500">No hay trabajadores activos.</p>}

      {action && (
        <ActionDialog
          action={action}
          onClose={() => setAction(null)}
          onDone={() => {
            setAction(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function ActionDialog({ action, onClose, onDone }: { action: NonNullable<Action>; onClose: () => void; onDone: () => void }) {
  const { kind, w } = action;
  // Valor inicial: extender = 1 h más de lo que vence hoy; iniciar = ahora.
  const [when, setWhen] = useState(() =>
    toLocalInput(kind === "extend" && w.session ? new Date(new Date(w.session.expiresAt).getTime() + 3600000) : new Date()),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const iso = new Date(when).toISOString();
      if (kind === "extend") await api(`/api/shift-sessions/${w.session!.id}/extend-until`, { method: "POST", body: { until: iso } });
      if (kind === "start") await api(`/api/shift-sessions/start-from/${w.userId}`, { method: "POST", body: { from: iso } });
      if (kind === "close") await api(`/api/shift-sessions/${w.session!.id}/close`, { method: "POST" });
      onDone();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  const title = kind === "extend" ? `Extender turno · ${w.name}` : kind === "start" ? `Iniciar turno · ${w.name}` : `¿Cerrar el turno de ${w.name}?`;

  return (
    <Dialog title={title} onClose={onClose}>
      <div className="space-y-3">
        {kind === "close" && (
          <p className="text-sm text-slate-700">
            {w.session?.scheduled
              ? "Se anula el permiso para iniciar antes. Podrá entrar en su horario normal."
              : "Su sesión terminará y ya no verá los registros de este turno. Las habitaciones en curso quedan para el siguiente turno."}
          </p>
        )}
        {kind === "extend" && (
          <>
            <p className="text-sm text-slate-700">
              Su turno vence el {dateTime(w.session!.expiresAt)}. ¿Hasta qué hora lo extiendes? (máximo 12 h más)
            </p>
            <input className={inputCls} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          </>
        )}
        {kind === "start" && (
          <>
            <p className="text-sm text-slate-700">
              Podrá entrar desde la hora que indiques, aunque sea antes de su margen normal. Su turno ({w.shift} {w.schedule ? `${w.schedule.split("–").map(hhmm).join("–")}` : ""}) seguirá
              de corrido hasta su fin normal + 1 h, en una sola sesión. Si eliges una hora que ya pasó, empieza ahora.
            </p>
            <input className={inputCls} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          </>
        )}
        <ErrorBox message={error} />
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>
            Volver
          </Button>
          <Button variant={kind === "close" ? "danger" : "primary"} className="flex-1" onClick={confirm} disabled={busy || (kind !== "close" && !when)}>
            {kind === "extend" ? "Extender" : kind === "start" ? "Habilitar" : "Sí, cerrar"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
