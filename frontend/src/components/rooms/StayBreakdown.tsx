"use client";

import { dateTime, minutesLabel, money, timeOnly } from "@/lib/format";
import { EXTRA_CATEGORY_LABEL, PAYMENT_LABEL, type CashChange, type PaymentMethod, type Reservation, type Sale, type Stay, type StayExtra, type StayPayment } from "@/lib/types";
import { payLabel } from "@/components/PaymentPicker";

/** Cobro que el administrador puede corregir (fecha, monto y forma de pago). */
export interface EditTarget {
  kind: "sale" | "extra" | "payment";
  id: number;
  title: string;
  at: string;
  amount: number;
  /** Los productos no cambian de monto (se recalcula por cantidad). */
  amountEditable: boolean;
  method: PaymentMethod | null;
  method2?: PaymentMethod | null;
  amount2?: number | null;
}

interface Props {
  stay: Stay;
  sales: Sale[];
  extras: StayExtra[];
  payments?: StayPayment[];
  /** Nombre de quien registró cada cargo (por id de usuario). */
  users?: Record<string, string>;
  /** Si se pasan, se muestran botones para quitar (solo estadías en curso). */
  onRemoveExtra?: (id: number) => void;
  onRemoveItem?: (id: number) => void;
  disabled?: boolean;
  /** Oculta las secciones de horas extra y productos cuando no tienen nada. */
  hideEmpty?: boolean;
  /** Botones dentro de la sección Habitación (cambiar de habitación, cancelar). */
  roomActions?: React.ReactNode;
  /** Solo administrador: botón "Editar" en cada cobro. */
  onEdit?: (t: EditTarget) => void;
  /** Vueltos de los pagos en efectivo (para describir cómo se pagó). */
  cash?: CashChange[];
  reservation?: Reservation | null;
}

function Section({ title, total, children }: { title: string; total: number; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200">
      <div className="flex items-center justify-between rounded-t-lg bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-900">
        <span>{title}</span>
        <span>{money(total)}</span>
      </div>
      <div className="space-y-1 px-3 py-2 text-sm">{children}</div>
    </section>
  );
}

function Line({ label, value, muted, action }: { label: React.ReactNode; value?: string; muted?: boolean; action?: React.ReactNode }) {
  return (
    <div className={`flex items-center justify-between gap-2 ${muted ? "text-slate-500" : "text-slate-800"}`}>
      <span className="min-w-0 flex-1">{label}</span>
      {value && <span className="shrink-0">{value}</span>}
      {action}
    </div>
  );
}

export function StayBreakdown({ stay, sales, extras, onRemoveExtra, onRemoveItem, disabled, hideEmpty, roomActions, payments = [], users = {}, onEdit, cash = [], reservation }: Props) {
  const items = sales.flatMap((s) => s.items.map((i) => ({ ...i, sale: s, method: s.paymentMethod, by: s.createdBy })));
  const who = (id: number | null | undefined) => (id != null && users[id] ? ` · ${users[id]}` : "");
  const payTag = (m: PaymentMethod | null | undefined, total = 0, m2?: PaymentMethod | null, a2?: number | null) =>
    m ? ` · ${payLabel(m, total, m2, a2)}` : stay.status === "ACTIVE" ? " · sin pago" : "";
  const editBtn = (t: EditTarget) =>
    onEdit ? (
      <button type="button" disabled={disabled} onClick={() => onEdit(t)} className="shrink-0 rounded-md px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50">
        Editar
      </button>
    ) : undefined;
  const extraLabel = (e: StayExtra) =>
    e.kind === "OVERTIME"
      ? `Exceso al salir (${minutesLabel(e.minutes)})`
      : e.name
        ? `${e.name}${e.category ? ` (${EXTRA_CATEGORY_LABEL[e.category]})` : ""}`
        : `Ampliación +${minutesLabel(e.minutes)}`;
  const roomNet = stay.baseAmount - stay.discountAmount;
  const detailed = extras.reduce((sum, e) => sum + e.amount, 0);
  const undetailed = Math.max(0, +(stay.extraAmount - detailed).toFixed(2)); // estadías anteriores sin detalle
  const total = roomNet + stay.extraAmount + stay.productsAmount;
  const closed = stay.status !== "ACTIVE";
  const cancelled = stay.status === "CANCELLED";

  const removeBtn = (onClick: () => void, what: string) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        if (confirm(`¿Quitar ${what}?`)) onClick();
      }}
      className="shrink-0 rounded-md px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
      aria-label={`Quitar ${what}`}
    >
      Quitar
    </button>
  );

  return (
    <div className="space-y-2">
      <Section title="Habitación" total={roomNet}>
        <Line label={`Tarifa: ${stay.rateName ?? (stay.billingMode === "NIGHT" ? "Noche" : "Horas")}`} value={money(stay.baseAmount)} />
        {stay.discountAmount > 0 && <Line muted label={`Promoción ${stay.promotionName ?? ""}`} value={`- ${money(stay.discountAmount)}`} />}
        {stay.entryPaymentMethod && (
          <Line
            muted
            label={`Pagado al ingreso con ${payLabel(stay.entryPaymentMethod, roomNet, stay.entryPaymentMethod2, stay.entryAmount2)}${stay.createdByName ? ` · ${stay.createdByName}` : ""}`}
          />
        )}
        {(stay.advanceAmount ?? 0) > 0 && (
          <Line
            muted
            label={`Adelanto de reserva${reservation ? ` (${dateTime(reservation.createdAt)}) · ${payLabel(reservation.paymentMethod, stay.advanceAmount ?? 0, reservation.paymentMethod2, reservation.amount2)}` : ""}`}
            value={money(stay.advanceAmount)}
          />
        )}
        {payments.filter((p) => p.concept === "BALANCE").map((p) => (
          <Line
            key={p.id}
            muted
            label={`Restante al ocupar · ${payLabel(p.paymentMethod, p.amount, p.paymentMethod2, p.amount2)}${who(p.createdBy)}`}
            value={money(p.amount)}
            action={editBtn({ kind: "payment", id: p.id, title: "Restante de la reserva", at: p.createdAt, amount: p.amount, amountEditable: true, method: p.paymentMethod, method2: p.paymentMethod2, amount2: p.amount2 })}
          />
        ))}
        {stay.parking && <Line muted label={`Cochera: ${stay.parking === "CAR" ? "Carro" : "Moto"}${stay.parkingNote ? ` · ${stay.parkingNote}` : ""}`} />}
        {stay.previousRoom && <Line muted label={`Cambió desde la habitación ${stay.previousRoom}`} />}
        {payments.filter((p) => p.concept === "ROOM_CHANGE").map((p) => (
          <Line
            key={p.id}
            muted
            label={`${p.amount < 0 ? "Devolución" : "Pago"} por cambio de habitación · ${payLabel(p.paymentMethod, Math.abs(p.amount), p.paymentMethod2, p.amount2)}${who(p.createdBy)}`}
            value={`${p.amount < 0 ? "- " : ""}${money(Math.abs(p.amount))}`}
            action={editBtn({ kind: "payment", id: p.id, title: "Pago por cambio de habitación", at: p.createdAt, amount: p.amount, amountEditable: true, method: p.paymentMethod, method2: p.paymentMethod2, amount2: p.amount2 })}
          />
        ))}
        {roomActions}
      </Section>

      {!(hideEmpty && extras.length === 0 && undetailed === 0) && (
      <Section title="Extras" total={stay.extraAmount}>
        {extras.map((e) => (
          <Line
            key={e.id}
            label={`${extraLabel(e)}${payTag(e.paymentMethod, e.amount, e.paymentMethod2, e.amount2)}${who(e.createdBy)}`}
            value={money(e.amount)}
            action={
              <>
                {(e.kind === "MANUAL" || onEdit) && onRemoveExtra && removeBtn(() => onRemoveExtra(e.id), "este extra")}
                {editBtn({ kind: "extra", id: e.id, title: extraLabel(e), at: e.createdAt, amount: e.amount, amountEditable: true, method: e.paymentMethod, method2: e.paymentMethod2, amount2: e.amount2 })}
              </>
            }
          />
        ))}
        {undetailed > 0 && <Line label="Tiempo extra (sin detalle)" value={money(undetailed)} />}
        {extras.length === 0 && undetailed === 0 && <Line muted label="Sin extras" />}
      </Section>
      )}

      {!(hideEmpty && items.length === 0) && (
      <Section title="Productos extra" total={stay.productsAmount}>
        {items.map((i) => (
          <Line
            key={i.id}
            label={`${i.quantity} × ${i.productName}${payTag(i.method, i.sale.total, i.sale.paymentMethod2, i.sale.amount2)}${who(i.by)}`}
            value={money(i.quantity * i.unitPrice)}
            action={
              onRemoveItem
                ? removeBtn(() => onRemoveItem(i.id), i.productName)
                : editBtn({ kind: "sale", id: i.sale.id, title: `Venta: ${i.sale.items.map((x) => x.productName).join(", ")}`, at: i.sale.createdAt, amount: i.sale.total, amountEditable: false, method: i.sale.paymentMethod, method2: i.sale.paymentMethod2, amount2: i.sale.amount2 })
            }
          />
        ))}
        {items.length === 0 && <Line muted label="Sin productos" />}
      </Section>
      )}

      <div className="flex justify-between rounded-lg bg-blue-900 px-3 py-2 text-base font-bold text-white">
        <span>{cancelled ? "Total (cancelada)" : closed ? "Total" : "Total actual"}</span>
        <span>{money(total)}</span>
      </div>
      {!closed && (
        <div className="flex justify-between px-1 text-sm">
          <span className="text-emerald-700">Pagado: {money(stay.paidAmount)}</span>
          {total - stay.paidAmount < -0.001 ? (
            <span className="font-semibold text-emerald-700">A devolver: {money(stay.paidAmount - total)}</span>
          ) : (
            <span className={total - stay.paidAmount > 0.001 ? "font-semibold text-red-600" : "text-slate-500"}>
              Pendiente: {money(Math.max(0, total - stay.paidAmount))}
            </span>
          )}
        </div>
      )}
      {payments
        .filter((p) => p.concept !== "ROOM_CHANGE" && p.concept !== "BALANCE")
        .map((p) => (
          <p key={p.id} className={`px-1 text-sm ${p.amount < 0 ? "text-red-600" : "text-slate-600"}`}>
            {p.concept === "REFUND" ? "Devuelto al cliente" : "Cobrado al salir"}: {money(Math.abs(p.amount))} · {payLabel(p.paymentMethod, Math.abs(p.amount), p.paymentMethod2, p.amount2)}
            {who(p.createdBy)}
            {editBtn({ kind: "payment", id: p.id, title: p.concept === "REFUND" ? "Devolución" : "Cobro al salir", at: p.createdAt, amount: p.amount, amountEditable: true, method: p.paymentMethod, method2: p.paymentMethod2, amount2: p.amount2 })}
          </p>
        ))}
      {cash.length > 0 && (
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
          <div className="mb-0.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Pagos en efectivo con vuelto</div>
          {cash.map((c) => (
            <div key={c.id}>
              {timeOnly(c.createdAt)} · pagó con {money(c.received)} por {money(c.cashAmount)} · vuelto {money(c.changeAmount)}{" "}
              {c.changeMethod === "YAPE" ? "por Yape" : "en efectivo"}
            </div>
          ))}
        </div>
      )}
      {cancelled && (
        <p className="text-sm text-red-600">
          Estadía cancelada: no cuenta en los ingresos.
          {stay.paidAmount > 0 && !payments.some((p) => p.concept === "REFUND") ? ` Pagado: ${money(stay.paidAmount)} (a devolver al cliente).` : ""}
        </p>
      )}
      {closed && !cancelled && stay.paymentMethod && !payments.some((p) => p.concept === "CHECKOUT") && (
        <p className="text-sm text-slate-600">Cobrado al salir con {PAYMENT_LABEL[stay.paymentMethod]}.</p>
      )}
    </div>
  );
}
