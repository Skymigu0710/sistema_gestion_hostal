"use client";

import { CashInput, cashPayload, cashValid, emptyCash, type CashState } from "@/components/CashInput";
import { inputCls } from "@/components/ui";
import { money } from "@/lib/format";
import { PAYMENT_LABEL, type PaymentMethod } from "@/lib/types";

const METHODS = Object.keys(PAYMENT_LABEL) as PaymentMethod[];
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Forma de pago con segunda parte opcional (ej. Yape + efectivo). */
export interface PayState {
  method: PaymentMethod | null;
  splitOn: boolean;
  method2: PaymentMethod | null;
  amount2: string;
  cash: CashState;
}

export const emptyPay: PayState = { method: null, splitOn: false, method2: null, amount2: "", cash: emptyCash };

const hasSplit = (p: PayState) => p.splitOn && !!p.method2;

/** Cuánto se paga en efectivo (sobre eso se calcula el vuelto). */
export function payCashDue(p: PayState, total: number) {
  const second = hasSplit(p) ? Number(p.amount2 || 0) : 0;
  let cash = 0;
  if (p.method === "CASH") cash += total - second;
  if (hasSplit(p) && p.method2 === "CASH") cash += second;
  return round2(Math.max(0, cash));
}

/** Error de la segunda parte, o null si está bien. */
export function splitError(p: PayState, total: number) {
  if (!p.splitOn) return null;
  if (!p.method2) return "Elige la forma de pago de la 2ª parte";
  if (p.method2 === p.method) return "Las dos partes deben tener formas de pago distintas";
  const a = Number(p.amount2);
  if (p.amount2 === "" || !(a > 0) || a >= total) return `El monto de la 2ª parte debe ser mayor a 0 y menor a ${money(total)}`;
  return null;
}

export function payValid(p: PayState, total: number) {
  if (!p.method) return false;
  if (total > 0 && splitError(p, total)) return false;
  return cashValid(p.cash, payCashDue(p, total));
}

/** Campos para el servidor: paymentMethod, split y cash. */
export function payPayload(p: PayState, total: number) {
  const split = total > 0 && hasSplit(p) ? { method: p.method2, amount: Number(p.amount2) } : null;
  const due = payCashDue(p, total);
  return { paymentMethod: p.method, split, cash: due > 0 ? cashPayload(p.cash, due) : null };
}

/** Texto corto del pago: "Yape" o "Yape S/ 20.00 + Efectivo S/ 10.00". */
export function payLabel(method: PaymentMethod | null | undefined, total: number, method2?: PaymentMethod | null, amount2?: number | null) {
  if (!method) return "—";
  if (!method2 || !amount2) return PAYMENT_LABEL[method];
  return `${PAYMENT_LABEL[method]} ${money(total - amount2)} + ${PAYMENT_LABEL[method2]} ${money(amount2)}`;
}

export function PaymentPicker({
  total,
  value,
  onChange,
  label = "Forma de pago",
  compact = false,
}: {
  total: number;
  value: PayState;
  onChange: (v: PayState) => void;
  label?: string;
  /** Sin el cuadro de efectivo (para líneas de un borrador con cobro de efectivo común). */
  compact?: boolean;
}) {
  const err = total > 0 ? splitError(value, total) : null;
  const due = payCashDue(value, total);
  const btn = (active: boolean) =>
    `min-h-11 rounded-lg border text-sm font-semibold ${active ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`;

  return (
    <div className="space-y-2">
      <div>
        <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
        <div className="grid grid-cols-3 gap-2">
          {METHODS.map((m) => (
            <button key={m} type="button" onClick={() => onChange({ ...value, method: m, method2: value.method2 === m ? null : value.method2 })} className={btn(value.method === m)}>
              {PAYMENT_LABEL[m]}
            </button>
          ))}
        </div>
      </div>

      {total > 0 && value.method && (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={value.splitOn} onChange={(e) => onChange({ ...value, splitOn: e.target.checked })} />
          Pagar en 2 partes
        </label>
      )}

      {value.splitOn && total > 0 && value.method && (
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/60 p-3">
          <span className="block text-sm font-medium text-slate-700">2ª parte con</span>
          <div className="grid grid-cols-2 gap-2">
            {METHODS.filter((m) => m !== value.method).map((m) => (
              <button key={m} type="button" onClick={() => onChange({ ...value, method2: m })} className={btn(value.method2 === m)}>
                {PAYMENT_LABEL[m]}
              </button>
            ))}
          </div>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Monto de la 2ª parte (S/)</span>
            <input className={inputCls} type="number" inputMode="decimal" min="0" step="0.1" value={value.amount2} onChange={(e) => onChange({ ...value, amount2: e.target.value })} />
          </label>
          {!err && value.method2 && (
            <p className="text-xs text-slate-600">
              {PAYMENT_LABEL[value.method]} {money(total - Number(value.amount2))} + {PAYMENT_LABEL[value.method2]} {money(Number(value.amount2))}
            </p>
          )}
          {err && value.amount2 !== "" && <p className="text-xs font-semibold text-red-600">{err}</p>}
        </div>
      )}

      {!compact && due > 0 && <CashInput due={due} value={value.cash} onChange={(cash) => onChange({ ...value, cash })} />}
    </div>
  );
}
