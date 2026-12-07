"use client";

import { minutesLabel, money } from "@/lib/format";
import { PAYMENT_LABEL, type PaymentMethod, type Sale, type Stay, type StayExtra, type StayPayment } from "@/lib/types";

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

export function StayBreakdown({ stay, sales, extras, onRemoveExtra, onRemoveItem, disabled, hideEmpty, roomActions, payments = [], users = {} }: Props) {
  const items = sales.flatMap((s) => s.items.map((i) => ({ ...i, method: s.paymentMethod, by: s.createdBy })));
  const who = (id: number | null | undefined) => (id != null && users[id] ? ` · ${users[id]}` : "");
  const payTag = (m: PaymentMethod | null | undefined) => (m ? ` · ${PAYMENT_LABEL[m]}` : stay.status === "ACTIVE" ? " · sin pago" : "");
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
          <Line muted label={`Pagado al ingreso con ${PAYMENT_LABEL[stay.entryPaymentMethod]}${stay.createdByName ? ` · ${stay.createdByName}` : ""}`} />
        )}
        {stay.previousRoom && <Line muted label={`Cambió desde la habitación ${stay.previousRoom}`} />}
        {payments.filter((p) => p.concept === "ROOM_CHANGE").map((p) => (
          <Line
            key={p.id}
            muted
            label={`${p.amount < 0 ? "Devolución" : "Pago"} por cambio de habitación · ${PAYMENT_LABEL[p.paymentMethod]}${who(p.createdBy)}`}
            value={`${p.amount < 0 ? "- " : ""}${money(Math.abs(p.amount))}`}
          />
        ))}
        {roomActions}
      </Section>

      {!(hideEmpty && extras.length === 0 && undetailed === 0) && (
      <Section title="Horas extra" total={stay.extraAmount}>
        {extras.map((e) => (
          <Line
            key={e.id}
            label={`${e.kind === "OVERTIME" ? `Exceso al salir (${minutesLabel(e.minutes)})` : `Ampliación +${minutesLabel(e.minutes)}`}${payTag(e.paymentMethod)}${who(e.createdBy)}`}
            value={money(e.amount)}
            action={e.kind === "MANUAL" && onRemoveExtra ? removeBtn(() => onRemoveExtra(e.id), "este tiempo extra") : undefined}
          />
        ))}
        {undetailed > 0 && <Line label="Tiempo extra (sin detalle)" value={money(undetailed)} />}
        {extras.length === 0 && undetailed === 0 && <Line muted label="Sin horas extra" />}
      </Section>
      )}

      {!(hideEmpty && items.length === 0) && (
      <Section title="Productos extra" total={stay.productsAmount}>
        {items.map((i) => (
          <Line
            key={i.id}
            label={`${i.quantity} × ${i.productName}${payTag(i.method)}${who(i.by)}`}
            value={money(i.quantity * i.unitPrice)}
            action={onRemoveItem ? removeBtn(() => onRemoveItem(i.id), i.productName) : undefined}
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
        .filter((p) => p.concept !== "ROOM_CHANGE")
        .map((p) => (
          <p key={p.id} className={`px-1 text-sm ${p.amount < 0 ? "text-red-600" : "text-slate-600"}`}>
            {p.concept === "REFUND" ? "Devuelto al cliente" : "Cobrado al salir"}: {money(Math.abs(p.amount))} · {PAYMENT_LABEL[p.paymentMethod]}
            {who(p.createdBy)}
          </p>
        ))}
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
