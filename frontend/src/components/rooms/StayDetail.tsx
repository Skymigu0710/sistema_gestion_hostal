"use client";

import { useCallback, useEffect, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { Select } from "@/components/Select";
import { PaymentPicker, emptyPay, payPayload, payValid, splitError, type PayState } from "@/components/PaymentPicker";
import { Badge, Button, ErrorBox, Field, Spinner, inputCls } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dateTime, money, toLocalInput } from "@/lib/format";
import { EXTRA_CATEGORY_LABEL, isAdminLike, type CashChange, type ExtraCategory, type ExtraItem, type Reservation, type Parking, type PaymentMethod, type RecordEdit, type Sale, type Stay, type StayExtra, type StayPayment } from "@/lib/types";
import { StayBreakdown, type EditTarget } from "./StayBreakdown";

interface StayView {
  stay: Stay;
  sales: Sale[];
  extras: StayExtra[];
  payments: StayPayment[];
  users: Record<string, string>;
  edits?: RecordEdit[];
  cash?: CashChange[];
  reservation?: Reservation | null;
}

const toInput = (iso: string | null | undefined) => (iso ? toLocalInput(new Date(iso)) : "");
const fromInput = (v: string) => new Date(v).toISOString();

const payOf = (method: PaymentMethod | null | undefined, method2?: PaymentMethod | null, amount2?: number | null): PayState => ({
  ...emptyPay,
  method: method ?? null,
  splitOn: !!method2,
  method2: method2 ?? null,
  amount2: amount2 != null ? String(amount2) : "",
});

/** Detalle de una estadía. El administrador puede corregir datos, fechas y cobros (queda en el historial). */
export function StayDetail({ stayId, onChanged }: { stayId: number; onChanged?: () => void }) {
  const [view, setView] = useState<StayView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const role = useAuth().user?.role;
  const isAdmin = role === "ADMIN";
  const [editing, setEditing] = useState(false);
  const [target, setTarget] = useState<EditTarget | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(
    () =>
      api<StayView>(`/api/stays/${stayId}`)
        .then(setView)
        .catch((e) => setError(errorMessage(e))),
    [stayId],
  );

  useEffect(() => {
    load();
  }, [load]);

  const saved = () => {
    setEditing(false);
    setTarget(null);
    setAdding(false);
    load();
    onChanged?.();
  };

  if (!view) return error ? <ErrorBox message={error} /> : <Spinner />;
  const { stay, sales, extras, payments, users, edits = [] } = view;

  return (
    <div className="space-y-3">
      <div className="rounded-lg bg-blue-50 p-3 text-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-semibold text-blue-900">{stay.customerName}</div>
            <div className="text-slate-600">DNI {stay.dni}</div>
          </div>
          <div className="flex flex-wrap justify-end gap-1">
            {isAdminLike(role) && stay.special && <Badge tone="amber">Especial</Badge>}
            <Badge tone={stay.status === "ACTIVE" ? "blue" : stay.status === "CANCELLED" ? "red" : "green"}>
              {stay.status === "ACTIVE" ? "En curso" : stay.status === "CANCELLED" ? "Cancelada" : "Finalizada"}
            </Badge>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-slate-700">
          <span>Habitación: {stay.room.number}</span>
          <span>Tipo: {stay.room.roomType.name}</span>
          <span>Ingreso: {dateTime(stay.checkIn)}</span>
          <span>Salida prevista: {dateTime(stay.expectedCheckOut)}</span>
          <span>Salida real: {dateTime(stay.status === "CANCELLED" ? stay.cancelledAt : stay.checkOut)}</span>
          <span>Turno: {stay.shift?.name ?? "—"}</span>
          {stay.createdByName && <span>Registró: {stay.createdByName}</span>}
          {stay.closedByName && <span>Cobró la salida: {stay.closedByName}</span>}
          {stay.cancelledByName && <span>Canceló: {stay.cancelledByName}</span>}
        </div>
        {stay.notes && <div className="mt-1 text-slate-600">Notas: {stay.notes}</div>}
        {stay.status === "CANCELLED" && (
          <div className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-red-800">
            <strong>Cancelada</strong> el {dateTime(stay.cancelledAt)}. Motivo: {stay.cancelReason}
          </div>
        )}
        {isAdmin && (
          <Button variant="secondary" className="mt-2 w-full" onClick={() => setEditing(true)}>
            Editar datos y fechas
          </Button>
        )}
      </div>

      <StayBreakdown
        stay={stay}
        sales={sales}
        extras={extras}
        payments={payments}
        users={users}
        cash={view.cash}
        reservation={view.reservation}
        onEdit={isAdmin ? setTarget : undefined}
        onRemoveExtra={
          isAdmin
            ? (id) =>
                api<StayView>(`/api/stays/${stay.id}/admin/extras/${id}`, { method: "DELETE" })
                  .then(() => saved())
                  .catch((e) => setError(errorMessage(e)))
            : undefined
        }
      />
      {isAdmin && (
        <Button variant="secondary" className="w-full" onClick={() => setAdding(true)}>
          + Agregar extra
        </Button>
      )}
      <ErrorBox message={error} />

      {edits.length > 0 && (
        <section className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-sm">
          <h3 className="mb-1 font-bold text-amber-900">Historial de cambios</h3>
          <ul className="space-y-1.5">
            {edits.map((e) => (
              <li key={e.id} className="text-slate-700">
                <span className="text-xs text-slate-500">
                  {dateTime(e.at)} · {e.userName ?? "Administrador"}
                </span>
                <div className="whitespace-pre-line">{e.changes}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {adding && <AddExtraDialog stay={stay} onClose={() => setAdding(false)} onSaved={saved} />}
      {editing && <EditStayDialog stay={stay} onClose={() => setEditing(false)} onSaved={saved} />}
      {target && <EditChargeDialog path={`/api/stays/${stay.id}/${target.kind === "sale" ? "sales" : target.kind === "extra" ? "extras" : "payments"}/${target.id}`} target={target} onClose={() => setTarget(null)} onSaved={saved} />}
    </div>
  );
}

function EditStayDialog({ stay, onClose, onSaved }: { stay: Stay; onClose: () => void; onSaved: () => void }) {
  const [dni, setDni] = useState(stay.dni);
  const [name, setName] = useState(stay.customerName);
  const [checkIn, setCheckIn] = useState(toInput(stay.checkIn));
  const [checkOut, setCheckOut] = useState(toInput(stay.checkOut));
  const [base, setBase] = useState(String(stay.baseAmount));
  const [notes, setNotes] = useState(stay.notes ?? "");
  const [parking, setParking] = useState<Parking | null>(stay.parking ?? null);
  const [parkingNote, setParkingNote] = useState(stay.parkingNote ?? "");
  const [pay, setPay] = useState<PayState>(payOf(stay.entryPaymentMethod, stay.entryPaymentMethod2, stay.entryAmount2));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const net = Math.max(0, Number(base || 0) - stay.discountAmount);
  const valid = /^\d{8}$/.test(dni) && name.trim() !== "" && checkIn !== "" && base !== "" && !(pay.method && net > 0 && splitError(pay, net));

  async function save() {
    setError(null);
    setBusy(true);
    try {
      const p = payPayload(pay, net);
      await api(`/api/stays/${stay.id}/admin`, {
        method: "PUT",
        body: {
          dni,
          customerName: name,
          checkIn: fromInput(checkIn),
          checkOut: stay.status === "CLOSED" && checkOut ? fromInput(checkOut) : null,
          baseAmount: Number(base),
          entryPaymentMethod: p.paymentMethod,
          entrySplit: p.split,
          notes: notes || null,
          parking,
          parkingNote: parking ? parkingNote || null : null,
        },
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Editar estadía · Hab. ${stay.room.number}`} onClose={onClose} wide>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Field label="DNI">
            <input className={inputCls} inputMode="numeric" maxLength={8} value={dni} onChange={(e) => setDni(e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field label="Monto habitación (S/)">
            <input className={inputCls} type="number" min="0" step="0.5" value={base} onChange={(e) => setBase(e.target.value)} />
          </Field>
        </div>
        <Field label="Nombre completo">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Ingreso" hint="La salida prevista se mueve igual.">
          <input className={inputCls} type="datetime-local" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
        </Field>
        {stay.status === "CLOSED" && (
          <Field label="Salida real">
            <input className={inputCls} type="datetime-local" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
          </Field>
        )}
        {stay.entryPaymentMethod && <PaymentPicker compact total={net} value={pay} onChange={setPay} label="Pago del ingreso" />}
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">Cochera</span>
          <div className="grid grid-cols-3 gap-2">
            {([null, "CAR", "MOTO"] as const).map((k) => (
              <button
                key={k ?? "none"}
                type="button"
                onClick={() => setParking(k)}
                className={`min-h-10 rounded-lg border text-sm font-semibold ${parking === k ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}
              >
                {k === null ? "No usa" : k === "CAR" ? "Carro" : "Moto"}
              </button>
            ))}
          </div>
          {parking && <input className={`${inputCls} mt-2`} placeholder="Nota" value={parkingNote} onChange={(e) => setParkingNote(e.target.value)} maxLength={120} />}
        </div>
        <Field label="Notas">
          <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
        </Field>
        <ErrorBox message={error} />
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button className="flex-1" disabled={!valid || busy} onClick={save}>
            Guardar
          </Button>
        </div>
        <p className="text-xs text-slate-500">Los cambios actualizan la caja y las métricas, y quedan en el historial.</p>
      </div>
    </Dialog>
  );
}

/** Corrige un cobro (fecha, monto y forma de pago). path = endpoint PUT del cobro. */
export function EditChargeDialog({ path, target, onClose, onSaved }: { path: string; target: EditTarget; onClose: () => void; onSaved: () => void }) {
  const [at, setAt] = useState(toInput(target.at));
  const [amount, setAmount] = useState(String(Math.abs(target.amount)));
  const [pay, setPay] = useState<PayState>(payOf(target.method, target.method2, target.amount2));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refund = target.amount < 0;
  const total = target.amountEditable ? Number(amount || 0) : target.amount;
  const splitTotal = refund ? 0 : total;
  const valid = at !== "" && (!target.amountEditable || amount !== "") && !(pay.method && splitTotal > 0 && splitError(pay, splitTotal));

  async function save() {
    setError(null);
    setBusy(true);
    try {
      const p = payPayload(pay, splitTotal);
      await api(path, {
        method: "PUT",
        body: {
          at: fromInput(at),
          amount: target.amountEditable ? Number(amount) : null,
          paymentMethod: p.paymentMethod,
          split: p.split,
        },
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Editar · ${target.title}`} onClose={onClose} wide>
      <div className="space-y-3">
        <Field label="Fecha y hora">
          <input className={inputCls} type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
        </Field>
        {target.amountEditable ? (
          <Field label={refund ? "Monto devuelto (S/)" : "Monto (S/)"}>
            <input className={inputCls} type="number" min="0" step="0.5" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
        ) : (
          <p className="text-sm text-slate-600">Monto: {money(target.amount)} (según los productos)</p>
        )}
        {target.method && <PaymentPicker compact total={splitTotal} value={pay} onChange={setPay} />}
        <ErrorBox message={error} />
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button className="flex-1" disabled={!valid || busy} onClick={save}>
            Guardar
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Administrador: agrega un extra a una estadía (también finalizada) con su fecha. */
function AddExtraDialog({ stay, onClose, onSaved }: { stay: Stay; onClose: () => void; onSaved: () => void }) {
  const [items, setItems] = useState<ExtraItem[]>([]);
  const [itemId, setItemId] = useState("");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [at, setAt] = useState(toInput(stay.checkOut ?? new Date().toISOString()));
  const [pay, setPay] = useState<PayState>(emptyPay);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<ExtraItem[]>("/api/extra-items").then((x) => setItems(x.filter((i) => i.active)));
  }, []);

  const item = items.find((i) => String(i.id) === itemId);
  const total = item ? item.price : Number(amount || 0);
  const valid = at !== "" && (item || (name.trim() !== "" && amount !== "")) && payValid({ ...pay, cash: emptyPay.cash }, total);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const p = payPayload({ ...pay, cash: emptyPay.cash }, total);
      await api(`/api/stays/${stay.id}/admin/extras`, {
        method: "POST",
        body: {
          itemId: item ? item.id : null,
          name: item ? null : name,
          amount: item ? null : Number(amount),
          category: item ? null : "INCIDENT",
          paymentMethod: p.paymentMethod,
          split: p.split,
          at: fromInput(at),
        },
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Agregar extra · Hab. ${stay.room.number}`} onClose={onClose} wide>
      <div className="space-y-3">
        <Field label="Extra">
          <Select value={itemId} onChange={(e) => setItemId(e.target.value)}>
            <option value="">Otro (escribir)</option>
            {(Object.keys(EXTRA_CATEGORY_LABEL) as ExtraCategory[]).map((c) =>
              items
                .filter((i) => i.category === c)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {EXTRA_CATEGORY_LABEL[c]} · {i.name} ({money(i.price)})
                  </option>
                )),
            )}
          </Select>
        </Field>
        {!item && (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Descripción">
              <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Ej. fumó en la habitación" />
            </Field>
            <Field label="Monto (S/)">
              <input className={inputCls} type="number" min="0" step="0.5" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
          </div>
        )}
        <Field label="Fecha y hora del cobro">
          <input className={inputCls} type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
        </Field>
        <PaymentPicker compact total={total} value={pay} onChange={setPay} />
        <ErrorBox message={error} />
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button className="flex-1" disabled={!valid || busy} onClick={save}>
            Agregar {total > 0 ? money(total) : ""}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}