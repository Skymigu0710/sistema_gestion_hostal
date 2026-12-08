"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { Select } from "@/components/Select";
import { PaymentPicker, emptyPay, payPayload, payValid, type PayState } from "@/components/PaymentPicker";
import { Button, ErrorBox, Field, inputCls } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { money, timeOnly } from "@/lib/format";
import { PAYMENT_LABEL, rateLabel, type PaymentMethod, type Promotion, type RoomView, type Stay } from "@/lib/types";

/** Debe coincidir con el límite del servidor. */
const CHANGE_WINDOW_MS = 10 * 60 * 1000;

function useNow(intervalMs = 15000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** Botones de la sección Habitación: cambiar de habitación (solo 10 min) y cancelar la estadía. */
export function RoomActions({ stay, disabled, onDone }: { stay: Stay; disabled?: boolean; onDone: () => void }) {
  const now = useNow();
  const [dialog, setDialog] = useState<"change" | "cancel" | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Cierra el menú al tocar fuera.
  useEffect(() => {
    if (!menuOpen) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [menuOpen]);

  const deadline = new Date(stay.checkIn).getTime() + CHANGE_WINDOW_MS;
  const canChange = now <= deadline;
  const minutesLeft = Math.max(1, Math.ceil((deadline - now) / 60000));

  return (
    <div ref={box} className="relative mt-2 flex justify-end border-t border-slate-100 pt-2">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && menuOpen) {
            e.stopPropagation(); // cierra solo el menú, no la ventana
            setMenuOpen(false);
          }
        }}
        className={`inline-flex min-h-8 items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-semibold shadow-sm transition disabled:opacity-50 ${menuOpen ? "border-blue-600 bg-blue-50 text-blue-800" : "border-blue-200 bg-white text-blue-800 hover:bg-blue-50"}`}
      >
        Más opciones
        <svg viewBox="0 0 20 20" className={`h-3.5 w-3.5 transition-transform ${menuOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 8l5 5 5-5" />
        </svg>
      </button>

      {menuOpen && (
        <div role="menu" className="absolute right-0 top-full z-20 mt-1 w-64 max-w-[85vw] overflow-hidden rounded-xl border border-blue-200 bg-white p-1 shadow-xl shadow-blue-900/15">
          <button
            type="button"
            role="menuitem"
            disabled={!canChange}
            onClick={() => {
              setMenuOpen(false);
              setDialog("change");
            }}
            className="flex w-full flex-col rounded-lg px-3 py-2 text-left text-sm hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent"
          >
            <span className="font-medium text-slate-800">Cambiar habitación</span>
            <span className={`text-[11px] ${canChange ? "text-slate-500" : "text-red-500"}`}>
              {canChange ? `Disponible hasta las ${timeOnly(new Date(deadline).toISOString())} (${minutesLeft} min)` : "Bloqueado: pasaron más de 10 min del ingreso"}
            </span>
          </button>
          <div className="my-1 border-t border-slate-100" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              setDialog("cancel");
            }}
            className="flex w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50"
          >
            Cancelar estadía
          </button>
        </div>
      )}
      {dialog === "change" && <ChangeRoomDialog stay={stay} onClose={() => setDialog(null)} onDone={onDone} />}
      {dialog === "cancel" && <CancelDialog stay={stay} onClose={() => setDialog(null)} onDone={onDone} />}
    </div>
  );
}

function CancelDialog({ stay, onClose, onDone }: { stay: Stay; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState<PaymentMethod | null>(null);
  const mustRefund = stay.paidAmount > 0;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/stays/${stay.id}/cancel`, { method: "POST", body: { reason, refundMethod: mustRefund ? refund : null } });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog title="¿Cancelar esta estadía?" onClose={onClose}>
      <form onSubmit={confirm} className="space-y-3">
        <p className="text-sm text-slate-700">
          Se cancelará la estadía de <strong>{stay.customerName}</strong> en la habitación <strong>{stay.room.number}</strong>. Quedará registrada como
          <strong> cancelada</strong> y no contará en los ingresos.
        </p>
        {stay.paidAmount > 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            El cliente ya pagó <strong>{money(stay.paidAmount)}</strong>. Se le devolverá ese monto.
          </p>
        )}
        {mustRefund && (
          <Field label="Devolver con">
            <div className="grid grid-cols-3 gap-1.5">
              {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setRefund(m)}
                  className={`min-h-11 rounded-lg border text-sm font-semibold ${refund === m ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}
                >
                  {PAYMENT_LABEL[m]}
                </button>
              ))}
            </div>
          </Field>
        )}
        <Field label="Motivo de la cancelación">
          <textarea
            className={inputCls}
            rows={3}
            required
            minLength={3}
            maxLength={300}
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ej.: el cliente cambió de opinión"
          />
        </Field>
        <ErrorBox message={error} />
        <div className="flex gap-2">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>
            Volver
          </Button>
          <Button type="submit" variant="danger" className="flex-1" disabled={busy || reason.trim().length < 3 || (mustRefund && !refund)}>
            Sí, cancelar
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ChangeRoomDialog({ stay, onClose, onDone }: { stay: Stay; onClose: () => void; onDone: () => void }) {
  const [rooms, setRooms] = useState<RoomView[] | null>(null);
  const [promos, setPromos] = useState<Promotion[]>([]);
  const [roomId, setRoomId] = useState("");
  const [rateChoice, setRateChoice] = useState<"keep" | number | null>(null);
  const [pay, setPay] = useState<PayState>(emptyPay);
  const method = pay.method;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<RoomView[]>("/api/rooms")
      .then(setRooms)
      .catch((e) => setError(errorMessage(e)));
    api<Promotion[]>("/api/promotions")
      .then(setPromos)
      .catch(() => setPromos([]));
  }, []);

  // Promoción que tiene la estadía (por id; en estadías antiguas, por nombre).
  const promo = stay.promotionId
    ? (promos.find((p) => p.id === stay.promotionId) ?? null)
    : stay.promotionName
      ? (promos.find((p) => p.name === stay.promotionName) ?? null)
      : null;
  const hasPromo = Boolean(stay.promotionId || stay.promotionName);
  const covers = (typeId: number) => !promo || promo.roomTypeId == null || promo.roomTypeId === typeId;

  const options = (rooms ?? []).filter((r) => r.room.active && r.room.status === "AVAILABLE" && r.room.id !== stay.room.id);
  const target = options.find((r) => String(r.room.id) === roomId)?.room ?? null;
  const rates = target ? target.roomType.rates.filter((r) => r.active) : [];
  const keepAvailable = true;

  function pickRoom(id: string) {
    setRoomId(id);
    const room = options.find((r) => String(r.room.id) === id)?.room;
    if (!room) return setRateChoice(null);
    // Misma habitación tipo: se mantiene la tarifa. Si no, se propone la equivalente (mismas horas o noche).
    if (room.roomType.id === stay.room.roomType.id) return setRateChoice("keep");
    const same = room.roomType.rates.find(
      (r) => r.active && r.mode === stay.billingMode && (r.mode === "NIGHT" || stay.rateName === rateLabel(r)),
    );
    setRateChoice(same ? same.id : null);
  }

  // Vista previa del nuevo monto y del restante.
  const chosenRate = typeof rateChoice === "number" ? rates.find((r) => r.id === rateChoice) : null;
  const newBase = rateChoice === "keep" ? stay.baseAmount : (chosenRate?.price ?? null);
  let discount = 0;
  if (newBase != null) {
    if (promo) {
      const raw = promo.discountType === "PERCENT" ? Math.round(newBase * promo.discountValue) / 100 : promo.discountValue;
      discount = Math.min(newBase, raw);
    } else if (rateChoice === "keep") {
      discount = stay.discountAmount;
    }
  }
  const newTotal = newBase == null ? null : newBase - discount + stay.extraAmount + stay.productsAmount;
  const remaining = newTotal == null ? null : newTotal - stay.paidAmount;
  // La diferencia se cobra (o se devuelve) en este momento, con su forma de pago.
  const needsPayment = remaining != null && Math.abs(remaining) > 0.001;
  const charge = needsPayment && remaining != null && remaining > 0 ? Math.round(remaining * 100) / 100 : 0;
  const payOk = !needsPayment || (charge > 0 ? payValid(pay, charge) : !!method);

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (rateChoice == null || !payOk) return;
    const p = payPayload(pay, charge);
    setBusy(true);
    setError(null);
    try {
      await api(`/api/stays/${stay.id}/change-room`, {
        method: "POST",
        body: { roomId: Number(roomId), rateId: rateChoice === "keep" ? null : rateChoice, paymentMethod: needsPayment ? method : null, split: charge > 0 ? p.split : null, cash: charge > 0 ? p.cash : null },
      });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog title="Cambiar de habitación" onClose={onClose} wide>
      <form onSubmit={confirm} className="space-y-3">
        <p className="text-sm text-slate-700">
          <strong>{stay.customerName}</strong> pasará de la habitación <strong>{stay.room.number}</strong> a otra libre. La habitación {stay.room.number} pasará a
          limpieza. Se mantienen la hora de ingreso, los pagos y los cargos.
        </p>

        {hasPromo && (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
            Tiene la promoción <strong>{stay.promotionName}</strong>
            {promo?.roomTypeId != null
              ? `: solo se pueden elegir habitaciones de ${rooms?.find((r) => r.room.roomType.id === promo.roomTypeId)?.room.roomType.name ?? "su tipo"}.`
              : ": aplica a todas las habitaciones y se recalcula con el nuevo monto."}
          </p>
        )}

        <Field label="Nueva habitación">
          <Select value={roomId} onChange={(e) => pickRoom(e.target.value)} required>
            <option value="" disabled>
              {rooms ? (options.length ? "Selecciona…" : "No hay habitaciones libres") : "Cargando…"}
            </option>
            {options.map((r) => {
              const ok = covers(r.room.roomType.id);
              return (
                <option key={r.room.id} value={r.room.id} disabled={!ok}>
                  Hab. {r.room.number} · {r.room.roomType.name}
                  {ok ? "" : " (fuera de la promoción)"}
                </option>
              );
            })}
          </Select>
        </Field>

        {target && (
          <Field label="Tarifa">
            <div className="grid auto-rows-fr grid-cols-2 gap-2">
              {keepAvailable && (
                <button
                  type="button"
                  onClick={() => setRateChoice("keep")}
                  className={`flex h-full min-h-16 flex-col items-center justify-center rounded-lg border px-2 py-1 text-center text-xs font-semibold ${rateChoice === "keep" ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}
                >
                  <span>Mantener actual</span>
                  <span className="text-sm">{money(stay.baseAmount)}</span>
                </button>
              )}
              {rates.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRateChoice(r.id)}
                  className={`flex h-full min-h-16 flex-col items-center justify-center rounded-lg border px-2 py-1 text-center text-xs font-semibold ${rateChoice === r.id ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}
                >
                  <span>{rateLabel(r)}</span>
                  <span className="text-sm">{money(r.price)}</span>
                </button>
              ))}
            </div>
          </Field>
        )}

        {newTotal != null && remaining != null && (
          <div className="space-y-0.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm">
            <div className="flex justify-between">
              <span>Habitación</span>
              <span>{money(newBase)}</span>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-emerald-800">
                <span>Descuento{stay.promotionName ? ` · ${stay.promotionName}` : ""}</span>
                <span>- {money(discount)}</span>
              </div>
            )}
            {stay.extraAmount + stay.productsAmount > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Horas y productos extra</span>
                <span>{money(stay.extraAmount + stay.productsAmount)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-blue-200 pt-1 font-semibold">
              <span>Nuevo total</span>
              <span>{money(newTotal)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Ya pagado</span>
              <span>{money(stay.paidAmount)}</span>
            </div>
            <div className={`flex justify-between text-base font-bold ${remaining > 0.001 ? "text-red-600" : remaining < -0.001 ? "text-emerald-700" : "text-slate-700"}`}>
              <span>{remaining < -0.001 ? "A devolver al cliente" : "Restante por pagar"}</span>
              <span>{money(Math.abs(remaining))}</span>
            </div>
          </div>
        )}

        {charge > 0 && <PaymentPicker total={charge} value={pay} onChange={setPay} label="Cobrar ahora con" />}
        {needsPayment && remaining != null && remaining < 0 && (
          <Field label="Devolver con">
            <div className="grid grid-cols-3 gap-1.5">
              {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPay({ ...emptyPay, method: m })}
                  className={`min-h-11 rounded-lg border text-sm font-semibold ${method === m ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}
                >
                  {PAYMENT_LABEL[m]}
                </button>
              ))}
            </div>
          </Field>
        )}

        <ErrorBox message={error} />
        <div className="flex gap-2">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>
            Volver
          </Button>
          <Button type="submit" className="flex-1" disabled={busy || !roomId || rateChoice == null || !payOk}>
            {needsPayment && remaining != null ? (remaining > 0 ? `Cambiar y cobrar ${money(remaining)}` : `Cambiar y devolver ${money(-remaining)}`) : "Cambiar"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}