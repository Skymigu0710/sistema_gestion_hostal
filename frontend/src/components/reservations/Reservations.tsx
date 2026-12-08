"use client";

import { useEffect, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { PaymentPicker, emptyPay, payLabel, payPayload, payValid, type PayState } from "@/components/PaymentPicker";
import { Select } from "@/components/Select";
import { Button, ErrorBox, Field, inputCls } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { dateTime, hhmm, money, timeOnly, toLocalInput } from "@/lib/format";
import {
  PAYMENT_LABEL,
  RESERVATION_GRACE_MIN,
  rateLabel,
  type BillingMode,
  type Parking,
  type ParkingStatus,
  type PaymentMethod,
  type Reservation,
  type RoomView,
} from "@/lib/types";

const btn = (on: boolean) =>
  `min-h-11 rounded-lg border text-sm font-semibold ${on ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`;

/** Estado de una reserva según la hora: por llegar, en espera (30 min) o atrasada (el tiempo corre). */
export function reservationState(r: Pick<Reservation, "arrivalAt">, now: number) {
  const arrival = new Date(r.arrivalAt).getTime();
  const graceEnd = arrival + RESERVATION_GRACE_MIN * 60000;
  if (now < arrival) return { tone: "blue" as const, late: false, text: `Llega ${dateTime(r.arrivalAt)}` };
  if (now < graceEnd) return { tone: "amber" as const, late: false, text: `En espera · quedan ${Math.ceil((graceEnd - now) / 60000)} min` };
  const min = Math.floor((now - graceEnd) / 60000);
  const late = min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
  return { tone: "red" as const, late: true, text: `No llegó · retraso ${late}` };
}

/** Nueva reserva: habitación, cliente, llegada y adelanto (lo escribe el trabajador). */
export function ReservationForm({ rooms, roomId: fixedRoom, onDone }: { rooms: RoomView[]; roomId?: number; onDone: () => void }) {
  const [roomId, setRoomId] = useState(fixedRoom ? String(fixedRoom) : "");
  const [name, setName] = useState("");
  const [dni, setDni] = useState("");
  const [phone, setPhone] = useState("");
  const [arrival, setArrival] = useState(() => {
    const d = new Date(Date.now() + 60 * 60000);
    d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
    return toLocalInput(d);
  });
  const [advance, setAdvance] = useState("");
  const [pay, setPay] = useState<PayState>(emptyPay);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amount = Number(advance || 0);
  const valid = roomId !== "" && name.trim() !== "" && (dni === "" || /^\d{8}$/.test(dni)) && arrival !== "" && advance !== "" && amount >= 0 && (amount === 0 || payValid(pay, amount));
  const options = rooms.filter((v) => v.room.active && v.room.status !== "MAINTENANCE");
  // Ocupada a la hora de llegada elegida: no se puede reservar
  const arrivalMs = arrival ? new Date(arrival).getTime() : 0;
  const busyUntil = (v: RoomView) =>
    v.activeStay && new Date(v.activeStay.expectedCheckOut).getTime() > arrivalMs ? v.activeStay.expectedCheckOut : null;
  const chosen = rooms.find((v) => String(v.room.id) === roomId);
  const conflict = chosen ? busyUntil(chosen) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || conflict) return;
    setBusy(true);
    setError(null);
    try {
      const p = payPayload(pay, amount);
      await api("/api/reservations", {
        method: "POST",
        body: {
          roomId: Number(roomId),
          customerName: name,
          dni: dni || null,
          phone: phone || null,
          arrivalAt: new Date(arrival).toISOString(),
          advance: amount,
          paymentMethod: amount > 0 ? p.paymentMethod : null,
          split: amount > 0 ? p.split : null,
          cash: amount > 0 ? p.cash : null,
          notes: notes || null,
        },
      });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {!fixedRoom && (
        <Field label="Habitación">
          <Select value={roomId} onChange={(e) => setRoomId(e.target.value)} required>
            <option value="">Elige…</option>
            {options.map((v) => (
              <option key={v.room.id} value={v.room.id} disabled={!!busyUntil(v)}>
                Hab. {v.room.number} · {v.room.roomType.name}
                {busyUntil(v) ? ` (ocupada hasta ${dateTime(busyUntil(v))})` : v.reservation ? " (ya reservada hoy)" : ""}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Nombre del cliente">
        <input className={inputCls} required value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="DNI (opcional)">
          <input className={inputCls} inputMode="numeric" maxLength={8} value={dni} onChange={(e) => setDni(e.target.value.replace(/\D/g, ""))} />
        </Field>
        <Field label="Celular (opcional)">
          <input className={inputCls} inputMode="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
      </div>
      <Field label="Llegada (fecha y hora)" hint={`La estadía empieza a esta hora. Espera de ${RESERVATION_GRACE_MIN} min.`}>
        <input className={inputCls} type="datetime-local" required value={arrival} onChange={(e) => setArrival(e.target.value)} />
      </Field>
      {conflict && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          La habitación estará ocupada hasta {dateTime(conflict)}. Elige otra habitación o una hora de llegada posterior.
        </p>
      )}
      <Field label="Adelanto (S/)">
        <input className={inputCls} type="number" min="0" step="0.5" required placeholder="Monto que paga ahora" value={advance} onChange={(e) => setAdvance(e.target.value)} />
      </Field>
      {amount > 0 && <PaymentPicker total={amount} value={pay} onChange={setPay} label="Forma de pago del adelanto" />}
      <Field label="Notas">
        <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
      </Field>
      <ErrorBox message={error} />
      <Button type="submit" className="w-full" disabled={busy || !valid || !!conflict}>
        Reservar{amount > 0 ? ` · adelanto ${money(amount)}` : ""}
      </Button>
      <p className="text-xs text-slate-500">La habitación queda bloqueada desde el día de la llegada hasta que se ocupe o se quite la reserva.</p>
    </form>
  );
}

/** El cliente llegó: tarifa (define la salida) y el restante que escribe el trabajador. */
export function OccupyForm({ view, onDone }: { view: RoomView; onDone: () => void }) {
  const r = view.reservation!;
  const type = view.room.roomType;
  const rates = type.rates.filter((x) => x.active);
  const [rateId, setRateId] = useState<number | null>(rates.length === 1 ? rates[0].id : null);
  const [custom, setCustom] = useState(false);
  const [customMode, setCustomMode] = useState<BillingMode>("HOURLY");
  const [customHours, setCustomHours] = useState("");
  const [dni, setDni] = useState(r.dni ?? "");
  const [name, setName] = useState(r.customerName);
  const [remaining, setRemaining] = useState("");
  const [pay, setPay] = useState<PayState>(emptyPay);
  const [parking, setParking] = useState<Parking | null>(null);
  const [parkingNote, setParkingNote] = useState("");
  const [parkingInfo, setParkingInfo] = useState<ParkingStatus | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<ParkingStatus>("/api/stays/parking").then(setParkingInfo).catch(() => setParkingInfo(null));
  }, []);

  const rest = Number(remaining || 0);
  const hasRate = custom ? customMode === "NIGHT" || Number(customHours) >= 1 : rateId != null;
  const valid = hasRate && /^\d{8}$/.test(dni) && name.trim() !== "" && remaining !== "" && rest >= 0 && (rest === 0 || payValid(pay, rest));
  const [openedAt] = useState(() => Date.now());
  const started = new Date(r.arrivalAt).getTime() < openedAt;
  const free = (k: Parking) => (parkingInfo ? (k === "CAR" ? parkingInfo.carSpaces - parkingInfo.carUsed : parkingInfo.motoSpaces - parkingInfo.motoUsed) : 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const p = payPayload(pay, rest);
      await api(`/api/reservations/${r.id}/occupy`, {
        method: "POST",
        body: {
          rateId: custom ? null : rateId,
          // Personalizada: solo define la duración; el monto es adelanto + restante
          custom: custom ? { mode: customMode, price: 0, hours: customMode === "HOURLY" ? Number(customHours) : null } : null,
          remaining: rest,
          paymentMethod: rest > 0 ? p.paymentMethod : null,
          split: rest > 0 ? p.split : null,
          cash: rest > 0 ? p.cash : null,
          dni,
          customerName: name,
          parking,
          parkingNote: parking ? parkingNote || null : null,
          notes: notes || null,
          ignoreBlacklist: false,
        },
      });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
        Reserva de <strong>{r.customerName}</strong> · llegada {dateTime(r.arrivalAt)}
        <div className="text-xs text-slate-600">
          La estadía empieza a las {started ? timeOnly(r.arrivalAt) + " (hora reservada)" : "hora actual del servidor (llegó antes)"}.
        </div>
      </div>
      <Field label="Duración (tarifa)">
        <div className="grid auto-rows-fr grid-cols-2 gap-2">
          {rates.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => {
                setCustom(false);
                setRateId(x.id);
              }}
              className={`flex h-full min-h-14 flex-col items-center justify-center rounded-lg border px-2 text-sm font-semibold ${!custom && rateId === x.id ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}
            >
              {rateLabel(x)}
              {x.mode === "NIGHT" && <span className="text-[11px] font-normal opacity-80">salida {hhmm(x.checkoutTime ?? "12:00")}</span>}
            </button>
          ))}
          <button type="button" onClick={() => setCustom(true)} className={`h-full min-h-14 rounded-lg border border-dashed text-sm font-semibold ${custom ? "border-amber-600 bg-amber-500 text-white" : "border-amber-400 bg-amber-50 text-amber-800"}`}>
            Otra duración
          </button>
        </div>
      </Field>
      {custom && (
        <div className="grid grid-cols-2 gap-2">
          {(["HOURLY", "NIGHT"] as const).map((m) => (
            <button key={m} type="button" onClick={() => setCustomMode(m)} className={btn(customMode === m)}>
              {m === "HOURLY" ? "Por horas" : "Por noche"}
            </button>
          ))}
          {customMode === "HOURLY" && (
            <input className={`${inputCls} col-span-2`} type="number" min="1" placeholder="Horas" value={customHours} onChange={(e) => setCustomHours(e.target.value)} />
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="DNI">
          <input className={inputCls} inputMode="numeric" maxLength={8} required value={dni} onChange={(e) => setDni(e.target.value.replace(/\D/g, ""))} />
        </Field>
        <Field label="Nombre">
          <input className={inputCls} required value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      </div>
      <Field label="Restante a cobrar (S/)" hint={`Adelanto ya pagado: ${money(r.advanceAmount)}.`}>
        <input className={inputCls} type="number" min="0" step="0.5" required placeholder="Monto que paga ahora" value={remaining} onChange={(e) => setRemaining(e.target.value)} />
      </Field>
      {remaining !== "" && (
        <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
          <span>Total habitación (adelanto + restante)</span>
          <strong>{money(r.advanceAmount + rest)}</strong>
        </div>
      )}
      {rest > 0 && <PaymentPicker total={rest} value={pay} onChange={setPay} label="Forma de pago del restante" />}
      <div>
        <span className="mb-1 block text-sm font-medium text-slate-700">Cochera (gratis)</span>
        <div className="grid grid-cols-3 gap-2">
          {([null, "CAR", "MOTO"] as const).map((k) => (
            <button key={k ?? "none"} type="button" disabled={k !== null && free(k) <= 0} onClick={() => setParking(k)} className={`${btn(parking === k)} disabled:opacity-40`}>
              {k === null ? "No usa" : k === "CAR" ? "Carro" : "Moto"}
            </button>
          ))}
        </div>
        {parking && <input className={`${inputCls} mt-2`} placeholder="Nota: placa, color…" value={parkingNote} onChange={(e) => setParkingNote(e.target.value)} maxLength={120} />}
      </div>
      <Field label="Notas">
        <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} placeholder={r.notes ?? ""} />
      </Field>
      <ErrorBox message={error} />
      <Button type="submit" className="w-full" disabled={busy || !valid}>
        Marcar como ocupada{rest > 0 ? ` · cobrar ${money(rest)}` : ""}
      </Button>
    </form>
  );
}

/** Quitar reserva a mano: el adelanto se queda como ingreso salvo que se marque devolverlo. */
export function CancelReservationDialog({ reservation: r, onClose, onDone }: { reservation: Reservation; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState(false);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/reservations/${r.id}/cancel`, { method: "POST", body: { reason, refund, refundMethod: refund ? method : null } });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog title="Quitar reserva" onClose={onClose} wide>
      <div className="space-y-3">
        <p className="text-sm text-slate-700">
          Reserva de <strong>{r.customerName}</strong> en la habitación <strong>{r.room.number}</strong>. La habitación queda libre.
        </p>
        <Field label="Motivo">
          <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Ej. no llegó" />
        </Field>
        {r.advanceAmount > 0 && (
          <div className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
            <p>
              Adelanto: <strong>{money(r.advanceAmount)}</strong> ({payLabel(r.paymentMethod, r.advanceAmount, r.paymentMethod2, r.amount2)}). Por defecto no se devuelve.
            </p>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} />
              Devolver el adelanto (deja de contar en los ingresos)
            </label>
            {refund && (
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((m) => (
                  <button key={m} type="button" onClick={() => setMethod(m)} className={btn(method === m)}>
                    {PAYMENT_LABEL[m]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <ErrorBox message={error} />
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>
            Volver
          </Button>
          <Button variant="danger" className="flex-1" disabled={busy || reason.trim().length < 3 || (refund && !method)} onClick={confirm}>
            Quitar reserva
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
