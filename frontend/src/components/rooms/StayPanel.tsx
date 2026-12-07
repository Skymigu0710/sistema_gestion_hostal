"use client";

import { Select } from "@/components/Select";
import { useCallback, useEffect, useState } from "react";
import { Button, ErrorBox, Field, Spinner, inputCls } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { dateTime, minutesLabel, money, timeOnly } from "@/lib/format";
import { PAYMENT_LABEL, type PaymentMethod, type Product, type Quote, type Sale, type Stay, type StayExtra, type StayPayment } from "@/lib/types";
import { CashInput, cashPayload, cashValid, emptyCash, type CashState } from "@/components/CashInput";
import { RoomActions } from "./RoomActions";
import { StayBreakdown } from "./StayBreakdown";

interface StayView {
  stay: Stay;
  sales: Sale[];
  extras: StayExtra[];
  payments: StayPayment[];
  users: Record<string, string>;
}

/** Cargo pendiente de guardar: se paga en el momento, cada uno con su forma de pago. */
type DraftLine =
  | { key: number; kind: "item"; productId: number; name: string; qty: number; amount: number; method: PaymentMethod | null }
  | { key: number; kind: "extra"; minutes: number; amount: number; method: PaymentMethod | null };

const METHODS = Object.keys(PAYMENT_LABEL) as PaymentMethod[];

function MethodButtons({ value, onChange, size = "md" }: { value: PaymentMethod | null; onChange: (m: PaymentMethod) => void; size?: "sm" | "md" }) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {METHODS.map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => onChange(m)}
          className={`${size === "sm" ? "min-h-9 text-xs" : "min-h-12 text-sm"} rounded-lg border font-semibold ${value === m ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}
        >
          {PAYMENT_LABEL[m]}
        </button>
      ))}
    </div>
  );
}

export function StayPanel({ stayId, onChanged, onClosed }: { stayId: number; onChanged: () => void; onClosed: () => void }) {
  const [view, setView] = useState<StayView | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [live, setLive] = useState<Quote | null>(null); // exceso a la hora actual, antes de registrar la salida
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [draft, setDraft] = useState<DraftLine[]>([]);
  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState("1");
  const [extraMin, setExtraMin] = useState("");
  const [extraAmt, setExtraAmt] = useState("");

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [overtime, setOvertime] = useState("0");
  const [overtimeEdited, setOvertimeEdited] = useState(false);
  const [overOpen, setOverOpen] = useState(false);
  const [panel, setPanel] = useState<"product" | "extra" | null>(null);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [draftCash, setDraftCash] = useState<CashState>(emptyCash);
  const [outCash, setOutCash] = useState<CashState>(emptyCash);

  const load = useCallback(async () => {
    const v = await api<StayView>(`/api/stays/${stayId}`);
    setView(v);
    onChanged();
  }, [stayId, onChanged]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial de datos
    load().catch((e) => setError(errorMessage(e)));
    api<Product[]>("/api/products").then((p) => setProducts(p.filter((x) => x.active)));
    api<Record<string, number>>("/api/settings").then(setSettings);
  }, [load]);

  // Cotización de la salida con la hora actual (la salida se registra automáticamente al confirmar).
  useEffect(() => {
    if (!checkoutOpen) return;
    const refresh = () =>
      api<Quote>(`/api/stays/${stayId}/quote`)
        .then((q) => {
          setQuote(q);
          if (!overtimeEdited) setOvertime(String(q.suggestedExtra));
        })
        .catch((e) => setError(errorMessage(e)));
    refresh();
    const t = setInterval(refresh, 30000);
    return () => clearInterval(t);
  }, [checkoutOpen, stayId, overtimeEdited, view?.stay.expectedCheckOut]);
  // Aviso en vivo: si ya se pasó de la hora, muestra cuánto se cobraría por el exceso.
  useEffect(() => {
    if (checkoutOpen) return;
    const refresh = () =>
      api<Quote>(`/api/stays/${stayId}/quote`)
        .then(setLive)
        .catch(() => setLive(null));
    refresh();
    const t = setInterval(refresh, 60000);
    return () => clearInterval(t);
  }, [checkoutOpen, stayId, view?.stay.expectedCheckOut]);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!view) return error ? <ErrorBox message={error} /> : <Spinner />;
  const { stay, sales, extras, payments, users } = view;
  const closed = stay.status === "CLOSED";
  const total = stay.baseAmount - stay.discountAmount + stay.extraAmount + stay.productsAmount;
  // Lo que falta cobrar al salir: solo el exceso (lo demás se pagó en el momento).
  const due = Math.max(0, total + Number(overtime || 0) - stay.paidAmount);

  // ---------- lista de cargos por guardar ----------
  const nextKey = () => Date.now() + Math.random();

  const extraPrice = (minutes: number) => {
    const blocks = Math.ceil(minutes / 30);
    return Math.floor(blocks / 2) * (settings.extra_hour_price ?? 10) + (blocks % 2) * (settings.extra_half_hour_price ?? 5);
  };

  const addDraftItem = () => {
    const p = products.find((x) => x.id === Number(productId));
    const q = Number(qty);
    if (!p || q < 1) return;
    setDraft((d) => [...d, { key: nextKey(), kind: "item", productId: p.id, name: p.name, qty: q, amount: p.price * q, method: null }]);
    setProductId("");
    setQty("1");
  };

  const addDraftExtra = (minutes: number, amount?: number) => {
    if (minutes < 1) return;
    setDraft((d) => [...d, { key: nextKey(), kind: "extra", minutes, amount: amount ?? extraPrice(minutes), method: null }]);
    setExtraMin("");
    setExtraAmt("");
  };

  const setLineMethod = (key: number, m: PaymentMethod) => setDraft((d) => d.map((l) => (l.key === key ? { ...l, method: m } : l)));
  const setAllMethods = (m: PaymentMethod) => setDraft((d) => d.map((l) => ({ ...l, method: m })));
  const draftTotal = draft.reduce((s, l) => s + l.amount, 0);
  const draftCashTotal = draft.reduce((s, l) => s + (l.method === "CASH" ? l.amount : 0), 0);
  const canSave = draft.length > 0 && draft.every((l) => l.method) && cashValid(draftCash, draftCashTotal);

  const saveDraft = () =>
    run(async () => {
      await api(`/api/stays/${stayId}/charges`, {
        method: "POST",
        body: {
          items: draft
            .filter((l) => l.kind === "item")
            .map((l) => (l.kind === "item" ? { productId: l.productId, quantity: l.qty, paymentMethod: l.method } : null)),
          extras: draft
            .filter((l) => l.kind === "extra")
            .map((l) => (l.kind === "extra" ? { minutes: l.minutes, amount: l.amount, paymentMethod: l.method } : null)),
          cash: cashPayload(draftCash, draftCashTotal),
        },
      });
      setDraft([]);
      setDraftCash(emptyCash);
    });

  const checkout = async () => {
    if (due > 0 && !method) return;
    if (due > 0 && method === "CASH" && !cashValid(outCash, due)) return;
    setError(null);
    setBusy(true);
    try {
      await api(`/api/stays/${stayId}/checkout`, {
        method: "POST",
        body: {
          paymentMethod: due > 0 ? method : null,
          checkOut: new Date().toISOString(), // hora del dispositivo, no editable
          extraAmount: overtimeEdited ? Number(overtime) : null,
          cash: due > 0 && method === "CASH" ? cashPayload(outCash, due) : null,
        },
      });
      onClosed();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-blue-50 p-3 text-sm">
        <div className="font-semibold text-blue-900">{stay.customerName}</div>
        <div className="text-slate-600">DNI {stay.dni}</div>
        <div className="mt-1 grid grid-cols-2 gap-1 text-slate-700">
          <span>Ingreso: {dateTime(stay.checkIn)}</span>
          <span>Salida prevista: {dateTime(stay.expectedCheckOut)}</span>
        </div>
        {stay.notes && <div className="mt-1 text-slate-600">Notas: {stay.notes}</div>}
      </div>

      <StayBreakdown
        stay={stay}
        sales={sales}
        extras={extras}
        payments={payments}
        users={users}
        disabled={busy}
        hideEmpty
        roomActions={!closed && !checkoutOpen ? <RoomActions stay={stay} disabled={busy} onDone={onClosed} /> : undefined}
        onRemoveExtra={closed ? undefined : (id) => run(() => api(`/api/stays/${stayId}/extra-time/${id}`, { method: "DELETE" }))}
        onRemoveItem={closed ? undefined : (id) => run(() => api(`/api/stays/${stayId}/items/${id}`, { method: "DELETE" }))}
      />

      <ErrorBox message={error} />

      {!closed && !checkoutOpen && live && live.overMinutes > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Tiempo excedido: {minutesLabel(live.overMinutes)}.</strong> Se cobrarían {money(live.suggestedExtra)} automáticamente al
          registrar la salida. Ahí puedes editar el monto o ponerlo en 0, o agregar el tiempo extra manualmente con minutos y precio.
        </div>
      )}

      {!closed && !checkoutOpen && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Button variant={panel === "product" ? "primary" : "secondary"} onClick={() => setPanel(panel === "product" ? null : "product")}>
              + Producto
            </Button>
            <Button variant={panel === "extra" ? "primary" : "secondary"} onClick={() => setPanel(panel === "extra" ? null : "extra")}>
              + Horas extra
            </Button>
          </div>
          {panel === "product" && (
          <section className="space-y-2 rounded-lg border border-slate-200 p-3">
            <h3 className="text-sm font-bold text-blue-900">Agregar producto</h3>
            <div className="flex gap-2">
              <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
                <option value="">Producto…</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {money(p.price)}
                  </option>
                ))}
              </Select>
              <input className={`${inputCls} !w-20`} type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} aria-label="Cantidad" />
            </div>
            <Button variant="secondary" className="w-full" disabled={!productId} onClick={addDraftItem}>
              Agregar a la lista
            </Button>
          </section>

          )}

          {panel === "extra" && (
          <section className="space-y-2 rounded-lg border border-slate-200 p-3">
            <h3 className="text-sm font-bold text-blue-900">Agregar tiempo extra</h3>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => addDraftExtra(30)}>
                +30 min ({money(extraPrice(30))})
              </Button>
              <Button variant="secondary" onClick={() => addDraftExtra(60)}>
                +1 hora ({money(extraPrice(60))})
              </Button>
            </div>
            <div className="flex gap-2">
              <input className={inputCls} type="number" min="1" value={extraMin} onChange={(e) => setExtraMin(e.target.value)} aria-label="Minutos" placeholder="Minutos" />
              <input
                className={inputCls}
                type="number"
                min="0"
                step="0.5"
                value={extraAmt}
                onChange={(e) => setExtraAmt(e.target.value)}
                aria-label="Monto"
                placeholder={extraMin ? `Monto (${money(extraPrice(Number(extraMin)))})` : "Monto"}
              />
              <Button
                variant="secondary"
                disabled={!extraMin || Number(extraMin) < 1}
                onClick={() => addDraftExtra(Number(extraMin), extraAmt ? Number(extraAmt) : undefined)}
              >
                Añadir
              </Button>
            </div>
          </section>
          )}

          {draft.length > 0 && (
            <section className="space-y-3 rounded-lg border-2 border-blue-300 bg-blue-50/50 p-3">
              <h3 className="font-bold text-blue-900">Por guardar y cobrar ahora</h3>
              <ul className="space-y-2">
                {draft.map((l) => (
                  <li key={l.key} className="space-y-1.5 rounded-lg bg-white p-2 text-sm shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{l.kind === "item" ? `${l.qty} × ${l.name}` : `Tiempo extra +${minutesLabel(l.minutes)}`}</span>
                      <span className="flex items-center gap-2">
                        {money(l.amount)}
                        <button
                          type="button"
                          aria-label="Quitar de la lista"
                          onClick={() => setDraft((d) => d.filter((x) => x.key !== l.key))}
                          className="rounded-md px-2 text-lg leading-none text-slate-400 hover:text-red-600"
                        >
                          ×
                        </button>
                      </span>
                    </div>
                    <MethodButtons size="sm" value={l.method} onChange={(m) => setLineMethod(l.key, m)} />
                  </li>
                ))}
              </ul>
              <div>
                <div className="mb-1 text-xs font-medium text-slate-600">Pagar todo con</div>
                <MethodButtons size="sm" value={draft.every((l) => l.method && l.method === draft[0].method) ? draft[0].method : null} onChange={setAllMethods} />
              </div>
              <div className="flex justify-between text-base font-bold text-blue-900">
                <span>Total a cobrar</span>
                <span>{money(draftTotal)}</span>
              </div>
              {draftCashTotal > 0 && <CashInput due={draftCashTotal} value={draftCash} onChange={setDraftCash} />}
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => setDraft([])}>
                  Descartar
                </Button>
                <Button className="flex-1" disabled={!canSave || busy} onClick={saveDraft}>
                  Guardar y cobrar
                </Button>
              </div>
              {!canSave && <p className="text-xs text-slate-500">Elige la forma de pago de cada línea para guardar.</p>}
            </section>
          )}

          <Button className="w-full" disabled={draft.length > 0 || busy} onClick={() => setCheckoutOpen(true)}>
            Registrar salida
          </Button>
          {draft.length > 0 && <p className="-mt-2 text-center text-xs text-slate-500">Guarda o descarta los cargos pendientes para registrar la salida.</p>}
        </>
      )}

      {!closed && checkoutOpen && (
        <section className="space-y-3 rounded-lg border border-blue-200 p-3">
          <h3 className="font-bold text-blue-900">Registrar salida</h3>
          <p className="text-sm text-slate-700">
            Hora de salida: <strong>{timeOnly(new Date().toISOString())}</strong> (automática, la del dispositivo)
          </p>
          <div className="overflow-hidden rounded-xl border border-blue-200 bg-white shadow-sm">
            <button
              type="button"
              onClick={() => setOverOpen((o) => !o)}
              aria-expanded={overOpen}
              className="flex min-h-12 w-full items-center justify-between gap-2 bg-blue-50 px-3 text-left text-sm hover:bg-blue-100"
            >
              <span>
                Tiempo excedido: <strong>{quote ? minutesLabel(quote.overMinutes) : "—"}</strong> · {money(Number(overtime || 0))}
              </span>
              <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 shadow-sm">{overOpen ? "Ocultar ▲" : "Editar ▼"}</span>
            </button>
            {overOpen && (
              <div className="space-y-2 border-t border-blue-100 p-3">
                <Field label="Monto por tiempo excedido (S/)" hint="Calculado con las tarifas; puedes editarlo o ponerlo en 0.">
                  <div className="flex gap-2">
                    <input
                      className={inputCls}
                      type="number"
                      min="0"
                      step="0.5"
                      value={overtime}
                      onChange={(e) => {
                        setOvertime(e.target.value);
                        setOvertimeEdited(true);
                      }}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setOvertime("0");
                        setOvertimeEdited(true);
                      }}
                    >
                      Quitar
                    </Button>
                    {quote && (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setOvertime(String(quote.suggestedExtra));
                          setOvertimeEdited(false);
                        }}
                      >
                        Auto
                      </Button>
                    )}
                  </div>
                </Field>
              </div>
            )}
          </div>          <p className="text-sm text-slate-600">Ya pagado: {money(stay.paidAmount)}</p>
          {total + Number(overtime || 0) - stay.paidAmount < -0.001 && (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              Devolver al cliente: <strong>{money(stay.paidAmount - total - Number(overtime || 0))}</strong> (el total bajó tras el cambio de habitación).
            </p>
          )}
          <div className="flex justify-between text-lg font-bold text-blue-900">
            <span>Por cobrar ahora</span>
            <span>{money(due)}</span>
          </div>
          {due > 0 ? <MethodButtons value={method} onChange={setMethod} /> : <p className="text-sm text-emerald-700">No hay monto pendiente.</p>}
          {due > 0 && method === "CASH" && <CashInput due={due} value={outCash} onChange={setOutCash} />}
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setCheckoutOpen(false)}>
              Volver
            </Button>
            <Button className="flex-1" disabled={(due > 0 && !method) || (due > 0 && method === "CASH" && !cashValid(outCash, due)) || busy} onClick={checkout}>
              {due > 0 ? "Confirmar cobro" : "Registrar salida"}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
