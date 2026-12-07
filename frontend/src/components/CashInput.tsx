"use client";

import { inputCls } from "@/components/ui";
import { money } from "@/lib/format";

export interface CashState {
  /** Efectivo que entrega el cliente (vacío = paga exacto). */
  received: string;
  changeMethod: "CASH" | "YAPE" | null;
}

export const emptyCash: CashState = { received: "", changeMethod: null };

const round2 = (n: number) => Math.round(n * 100) / 100;

export function cashChange(state: CashState, due: number) {
  if (state.received === "") return 0;
  return round2(Number(state.received) - due);
}

/** Válido si se paga exacto, o si alcanza y se eligió cómo entregar el vuelto. */
export function cashValid(state: CashState, due: number) {
  if (due <= 0 || state.received === "") return true;
  const change = cashChange(state, due);
  if (change < 0) return false;
  return change === 0 || state.changeMethod !== null;
}

/** Datos para el servidor (null = pago exacto, sin vuelto). */
export function cashPayload(state: CashState, due: number) {
  if (due <= 0 || state.received === "") return null;
  const change = cashChange(state, due);
  return { received: Number(state.received), changeMethod: change > 0 ? state.changeMethod : null };
}

/** "Paga con" para cobros en efectivo: calcula el vuelto y pide con qué se entrega (efectivo o Yape). */
export function CashInput({ due, value, onChange }: { due: number; value: CashState; onChange: (v: CashState) => void }) {
  const change = cashChange(value, due);
  const quick = [10, 20, 50, 100, 200].filter((b) => b > due).slice(0, 3);

  return (
    <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="font-semibold text-emerald-900">Efectivo a cobrar</span>
        <span className="font-bold text-emerald-900">{money(due)}</span>
      </div>
      <label className="block min-w-0">
        <span className="mb-1 block text-sm font-medium text-slate-700">Paga con (S/)</span>
        <input
          className={inputCls}
          type="number"
          inputMode="decimal"
          min="0"
          step="0.1"
          placeholder="Vacío = paga exacto"
          value={value.received}
          onChange={(e) => onChange({ ...value, received: e.target.value })}
        />
      </label>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => onChange({ received: "", changeMethod: null })}
          className="rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800"
        >
          Exacto
        </button>
        {quick.map((b) => (
          <button
            key={b}
            type="button"
            onClick={() => onChange({ ...value, received: String(b) })}
            className="rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800"
          >
            S/ {b}
          </button>
        ))}
      </div>

      {value.received !== "" && change < 0 && <p className="text-sm font-semibold text-red-600">Falta {money(-change)}</p>}

      {change > 0 && (
        <>
          <div className="flex items-center justify-between rounded-md bg-white px-3 py-2 text-base font-bold text-emerald-900">
            <span>Vuelto</span>
            <span>{money(change)}</span>
          </div>
          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">Entregar vuelto con</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(["CASH", "YAPE"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChange({ ...value, changeMethod: m })}
                  className={`min-h-10 rounded-lg border text-sm font-semibold ${value.changeMethod === m ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}
                >
                  {m === "CASH" ? "Efectivo" : "Yape"}
                </button>
              ))}
            </div>
            {value.changeMethod === "YAPE" && (
              <p className="mt-1 text-xs text-slate-600">En caja quedan {money(Number(value.received))} en efectivo y salen {money(change)} por Yape.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
