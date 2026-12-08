"use client";

import { useCallback, useEffect, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { Select } from "@/components/Select";
import { Button, Card, ErrorBox, Field, PageTitle, Spinner, inputCls } from "@/components/ui";
import { api, downloadFile, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dateTime, hhmm, money, timeOnly } from "@/lib/format";
import { PAYMENT_LABEL, isAdminLike, type PaymentMethod, type Shift } from "@/lib/types";

interface Movement {
  at: string;
  by: number | null;
  concept: string;
  detail: string;
  method: PaymentMethod;
  amount: number;
}

interface Pickup {
  id: number;
  at: string;
  balanceBefore: number;
  collected: number;
  left: number;
  by: string;
  note: string | null;
}

interface Register {
  from: string;
  to: string;
  shiftName: string;
  finished: boolean;
  totals: { method: PaymentMethod; income: number; outflow: number; net: number }[];
  netTotal: number;
  cashExpected: number;
  movements: Movement[];
  openingCash: number;
  closingCash: number;
  collectedTotal: number;
  pickups: Pickup[];
  roomRevenue: number;
  extraRevenue: number;
  productRevenue: number;
  revenueTotal: number;
  revenueByMethod: { method: PaymentMethod; amount: number }[];
  yapeChange: number;
  refunds: number;
  cuadreFrom: string;
  cuadreTo: string;
  ownCashIn: number;
  ownCashOut: number;
  otherCash: number;
  otherCashBy: { by: string; amount: number }[];
  /** Nombre de quien registró cada movimiento (por id de usuario). */
  userNames: Record<string, string>;
}

type TimelineItem = { kind: "move"; at: string; m: Movement } | { kind: "pickup"; at: string; p: Pickup };

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Turno en curso y la fecha en que empezó (un turno nocturno que cruza medianoche empezó ayer). */
function currentShift(shifts: Shift[]): { id: number; date: string } | null {
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  for (const s of shifts.filter((x) => x.active)) {
    const [sh, sm] = s.startTime.split(":").map(Number);
    const [eh, em] = s.endTime.split(":").map(Number);
    const start = sh * 60 + sm;
    const end = eh * 60 + em;
    if (end > start ? mins >= start && mins < end : mins >= start || mins < end) {
      const d = new Date(now);
      if (end <= start && mins < end) d.setDate(d.getDate() - 1);
      return { id: s.id, date: isoDate(d) };
    }
  }
  return null;
}

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: "red" | "green" }) {
  return (
    <div className={`flex justify-between gap-2 py-1 text-sm ${strong ? "font-bold text-slate-900" : "text-slate-700"} ${tone === "red" ? "!text-red-600" : tone === "green" ? "!text-emerald-700" : ""}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

export default function CajaPage() {
  const { user } = useAuth();
  const isAdmin = isAdminLike(user?.role);
  const canPickup = user?.role === "ADMIN"; // solo el administrador recoge caja
  const [shifts, setShifts] = useState<Shift[] | null>(null);
  const [date, setDate] = useState(isoDate(new Date()));
  const [shiftId, setShiftId] = useState("");
  const [data, setData] = useState<Register | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [methodFilter, setMethodFilter] = useState<PaymentMethod | "">("");
  const [pickupOpen, setPickupOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [reload, setReload] = useState(0);

  // El administrador empieza viendo el turno en curso.
  useEffect(() => {
    if (!isAdmin) return;
    api<Shift[]>("/api/shifts")
      .then((list) => {
        setShifts(list);
        const cur = currentShift(list);
        if (cur) {
          setShiftId(String(cur.id));
          setDate(cur.date);
        }
      })
      .catch(() => setShifts([]));
  }, [isAdmin]);

  const query = isAdmin ? `?date=${date}${shiftId ? `&shiftId=${shiftId}` : ""}` : "";

  useEffect(() => {
    if (!user || (isAdmin && shifts === null)) return;
    let cancelled = false;
    api<Register>(`/api/cash-register${query}`)
      .then((r) => {
        if (cancelled) return;
        setError(null);
        setData(r);
      })
      .catch((e) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [user, isAdmin, shifts, query, reload]);

  const refresh = useCallback(() => setReload((n) => n + 1), []);

  async function downloadPdf() {
    setDownloading(true);
    try {
      await downloadFile(`/api/cash-register/report${query}`, "cierre-de-caja.pdf");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setDownloading(false);
    }
  }

  const timeline: TimelineItem[] = data
    ? [
        ...data.movements.filter((m) => !methodFilter || m.method === methodFilter).map((m) => ({ kind: "move" as const, at: m.at, m })),
        ...(!methodFilter || methodFilter === "CASH" ? data.pickups.map((p) => ({ kind: "pickup" as const, at: p.at, p })) : []),
      ].sort((a, b) => a.at.localeCompare(b.at))
    : [];


  return (
    <>
      <PageTitle title="Caja · cierre de turno">
        <div className="flex gap-2">
          {canPickup && (
            <Button variant="secondary" onClick={() => setPickupOpen(true)}>
              Recoger caja
            </Button>
          )}
          {isAdmin && (
            <Button onClick={downloadPdf} disabled={!data || downloading}>
              {downloading ? "Generando…" : "Descargar PDF"}
            </Button>
          )}
        </div>
      </PageTitle>

      {isAdmin ? (
        <div className="mb-4 grid max-w-md grid-cols-2 gap-3">
          <Field label="Fecha">
            <input className={inputCls} type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </Field>
          <Field label="Turno">
            <Select value={shiftId} onChange={(e) => setShiftId(e.target.value)}>
              <option value="">Todo el día</option>
              {(shifts ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({hhmm(s.startTime)}–{hhmm(s.endTime)})
                </option>
              ))}
            </Select>
          </Field>
        </div>
      ) : (
        <p className="mb-3 text-sm text-slate-600">Lo que registraste desde que abriste tu turno.</p>
      )}

      <ErrorBox message={error} />
      {!data ? (
        <Spinner />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            <strong className="text-blue-900">{data.shiftName}</strong> · {dateTime(data.from)} a {dateTime(data.to)} ·{" "}
            <span className={data.finished ? "text-slate-600" : "font-semibold text-emerald-700"}>{data.finished ? "Finalizado" : "En curso"}</span>
          </p>

          {/* Caja física */}
          <div className="grid gap-3 sm:grid-cols-3">
            <Card className="!p-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Caja inicial</div>
              <div className="mt-1 text-2xl font-extrabold text-blue-900">{money(data.openingCash)}</div>
            </Card>
            <Card className="!p-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Recogido en el turno</div>
              <div className="mt-1 text-2xl font-extrabold text-amber-700">{money(data.collectedTotal)}</div>
              <div className="text-xs text-slate-500">{data.pickups.length ? `${data.pickups.length} recojo(s)` : "No se recogió caja"}</div>
            </Card>
            <Card className="border-emerald-300 bg-emerald-50 !p-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-emerald-800">{data.finished ? "Caja final" : "Caja actual"}</div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-900">{money(data.closingCash)}</div>
            </Card>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <h2 className="mb-2 font-bold text-blue-900">Cuadre de caja (efectivo)</h2>
              <Row label={`Caja inicial (${timeOnly(data.cuadreFrom)})`} value={money(data.openingCash)} />
              <Row label={isAdmin ? "+ Entradas de efectivo del turno" : "+ Tus entradas de efectivo"} value={money(data.ownCashIn)} />
              <Row label="− Salidas de efectivo (devoluciones)" value={`- ${money(data.ownCashOut)}`} tone="red" />
              {Math.abs(data.otherCash) > 0.001 && (
                <Row label="± Efectivo de otros turnos (cruce de horario)" value={`${data.otherCash < 0 ? "- " : "+ "}${money(Math.abs(data.otherCash))}`} />
              )}
              <Row label="− Recogido" value={`- ${money(data.collectedTotal)}`} tone="red" />
              <div className="mt-1 border-t pt-1">
                <Row label={`${data.finished ? "Caja final" : "Caja actual"} (${timeOnly(data.cuadreTo)})`} value={money(data.closingCash)} strong />
              </div>
              {Math.abs(data.otherCash) > 0.001 && (
                <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Mientras {isAdmin ? "este turno" : "tu turno"} estuvo abierto, otro turno usó la misma caja:{" "}
                  {data.otherCashBy.map((o) => `${o.by} ${o.amount < 0 ? "-" : "+"}${money(Math.abs(o.amount))}`).join(" · ")}. Ténlo presente al contar.
                </div>
              )}
              {data.pickups.map((p) => (
                <p key={p.id} className="mt-1 text-xs text-amber-800">
                  {timeOnly(p.at)} · recogido {money(p.collected)}, se dejó {money(p.left)}
                  {p.by ? ` · ${p.by}` : ""}
                </p>
              ))}
            </Card>

            <Card>
              <h2 className="mb-2 font-bold text-blue-900">Ingresos del turno</h2>
              <Row label="Habitaciones" value={money(data.roomRevenue)} />
              <Row label="Horas extra" value={money(data.extraRevenue)} />
              <Row label="Productos" value={money(data.productRevenue)} />
              <div className="mt-1 border-t pt-1">
                <Row label="Total ingresos" value={money(data.revenueTotal)} strong />
              </div>
              <h3 className="mb-1 mt-3 text-sm font-semibold text-slate-700">Por forma de pago (solo ingresos)</h3>
              {data.revenueByMethod.map((a) => (
                <Row key={a.method} label={PAYMENT_LABEL[a.method]} value={money(a.amount)} />
              ))}
              <div className="mt-1 border-t pt-1">
                <Row label="Vuelto dado por Yape" value={money(data.yapeChange)} tone={data.yapeChange > 0 ? "red" : undefined} />
                <Row label="Devoluciones (cancelaciones y adelantos)" value={money(data.refunds)} tone={data.refunds > 0 ? "red" : undefined} />
              </div>
            </Card>
          </div>

          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-blue-900">Registro de caja ({timeline.length})</h2>
              <div className="flex gap-1">
                {(["", "CASH", "YAPE", "CARD"] as const).map((m) => (
                  <button
                    key={m || "all"}
                    onClick={() => setMethodFilter(m)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${methodFilter === m ? "bg-blue-700 text-white" : "border border-blue-200 text-blue-800"}`}
                  >
                    {m ? PAYMENT_LABEL[m] : "Todos"}
                  </button>
                ))}
              </div>
            </div>
            <ul className="divide-y divide-slate-100">
              {timeline.map((it, i) =>
                it.kind === "pickup" ? (
                  <li key={`p-${it.p.id}`} className="-mx-2 flex items-start justify-between gap-3 rounded-lg bg-amber-50 px-2 py-2 text-sm">
                    <div className="min-w-0">
                      <div className="font-semibold text-amber-900">
                        <span className="mr-2 text-xs font-normal text-amber-700">{timeOnly(it.p.at)}</span>
                        Recojo de caja
                      </div>
                      <div className="text-xs text-amber-800">
                        Había {money(it.p.balanceBefore)} · se dejó {money(it.p.left)} de sencillo
                        {it.p.note ? ` · ${it.p.note}` : ""}
                      </div>
                      {it.p.by && <div className="text-xs font-medium text-amber-800">Usuario: {it.p.by}</div>}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-semibold text-amber-900">- {money(it.p.collected)}</div>
                      <div className="text-xs text-amber-700">Recogido</div>
                    </div>
                  </li>
                ) : (
                  <li key={`m-${i}-${it.at}`} className="flex items-start justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800">
                        <span className="mr-2 text-xs text-slate-500">{timeOnly(it.m.at)}</span>
                        {it.m.concept}
                      </div>
                      {it.m.detail && <div className="truncate text-xs text-slate-500">{it.m.detail}</div>}
                      {it.m.by != null && data.userNames[it.m.by] && (
                        <div className="text-xs text-blue-700">Usuario: {data.userNames[it.m.by]}</div>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className={`font-semibold ${it.m.amount < 0 ? "text-red-600" : "text-slate-900"}`}>
                        {it.m.amount < 0 ? "- " : ""}
                        {money(Math.abs(it.m.amount))}
                      </div>
                      <div className="text-xs text-slate-500">{PAYMENT_LABEL[it.m.method]}</div>
                    </div>
                  </li>
                ),
              )}
              {timeline.length === 0 && <li className="py-6 text-center text-sm text-slate-500">Sin movimientos.</li>}
            </ul>
          </Card>
        </div>
      )}

      {canPickup && pickupOpen && (
        <PickupDialog
          onClose={() => setPickupOpen(false)}
          onDone={() => {
            setPickupOpen(false);
            refresh();
          }}
        />
      )}
    </>
  );
}

function PickupDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [balance, setBalance] = useState<number | null>(null);
  const [left, setLeft] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ balance: number }>("/api/cash-register/balance")
      .then((r) => setBalance(r.balance))
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const collected = balance != null && left !== "" ? Math.round((balance - Number(left)) * 100) / 100 : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/cash-register/pickups", { method: "POST", body: { left: Number(left), note: note || null } });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog title="Recoger caja" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="rounded-lg bg-blue-50 px-3 py-2 text-sm">
          <div className="flex justify-between">
            <span>Efectivo en caja ahora</span>
            <strong>{balance == null ? "…" : money(balance)}</strong>
          </div>
        </div>
        <Field label="Nueva caja (sencillo que se deja)">
          <input
            className={inputCls}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.1"
            required
            autoFocus
            value={left}
            onChange={(e) => setLeft(e.target.value)}
            placeholder="Ej.: 50"
          />
        </Field>
        {collected != null && (
          <div className={`flex justify-between rounded-lg px-3 py-2 text-base font-bold ${collected >= 0 ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900"}`}>
            <span>{collected >= 0 ? "Se recoge" : "Se agrega a la caja"}</span>
            <span>{money(Math.abs(collected))}</span>
          </div>
        )}
        <Field label="Nota (opcional)">
          <input className={inputCls} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: recogido por el administrador" />
        </Field>
        <p className="text-xs text-slate-500">
          Se registra la hora y quién recoge. Desde ahora la caja empieza en el sencillo que se deja; los ingresos del día no cambian.
        </p>
        <ErrorBox message={error} />
        <div className="flex gap-2">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>
            Volver
          </Button>
          <Button type="submit" className="flex-1" disabled={busy || balance == null || left === ""}>
            Confirmar recojo
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
