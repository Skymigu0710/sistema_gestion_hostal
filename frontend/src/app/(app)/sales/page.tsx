"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, ErrorBox, PageTitle } from "@/components/ui";
import { CashInput, cashPayload, cashValid, emptyCash, type CashState } from "@/components/CashInput";
import { api, errorMessage } from "@/lib/api";
import { money, timeOnly } from "@/lib/format";
import { PAYMENT_LABEL, type PaymentMethod, type Product, type Sale } from "@/lib/types";

export default function SalesPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<Record<number, number>>({});
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [cash, setCash] = useState<CashState>(emptyCash);
  const [sales, setSales] = useState<Sale[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadSales = useCallback(() => api<Sale[]>("/api/sales").then(setSales).catch((e) => setError(errorMessage(e))), []);

  useEffect(() => {
    api<Product[]>("/api/products").then((p) => setProducts(p.filter((x) => x.active)));
    loadSales();
  }, [loadSales]);

  const change = (id: number, d: number) =>
    setCart((c) => {
      const q = Math.max(0, (c[id] ?? 0) + d);
      const next = { ...c, [id]: q };
      if (q === 0) delete next[id];
      return next;
    });

  const total = products.reduce((s, p) => s + p.price * (cart[p.id] ?? 0), 0);
  const count = Object.keys(cart).length;

  async function submit() {
    if (!method || count === 0 || (method === "CASH" && !cashValid(cash, total))) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/sales", {
        method: "POST",
        body: {
          paymentMethod: method,
          cash: method === "CASH" ? cashPayload(cash, total) : null,
          items: Object.entries(cart).map(([id, quantity]) => ({ productId: Number(id), quantity })),
        },
      });
      setCart({});
      setMethod(null);
      setCash(emptyCash);
      loadSales();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageTitle title="Venta de productos" />
      <p className="mb-3 text-sm text-slate-600">Ventas sueltas, sin habitación. Para cargar a una habitación usa la pantalla de la habitación.</p>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid grid-cols-2 content-start gap-3 sm:grid-cols-3 lg:col-span-2">
          {products.map((p) => (
            <Card key={p.id} className="flex flex-col justify-between !p-3">
              <div>
                <div className="font-semibold text-slate-800">{p.name}</div>
                <div className="text-sm text-blue-700">{money(p.price)}</div>
              </div>
              <div className="mt-3 flex items-center justify-between">
                <Button variant="secondary" className="!min-h-10 !w-10 !px-0" onClick={() => change(p.id, -1)} aria-label="Quitar">
                  −
                </Button>
                <span className="text-lg font-bold">{cart[p.id] ?? 0}</span>
                <Button className="!min-h-10 !w-10 !px-0" onClick={() => change(p.id, 1)} aria-label="Agregar">
                  +
                </Button>
              </div>
            </Card>
          ))}
          {products.length === 0 && <p className="col-span-full text-slate-500">No hay productos. Agrégalos en Admin.</p>}
        </div>

        <Card className="h-fit space-y-3">
          <div className="flex justify-between text-lg font-bold text-blue-900">
            <span>Total</span>
            <span>{money(total)}</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((m) => (
              <button
                key={m}
                onClick={() => setMethod(m)}
                className={`min-h-12 rounded-lg border text-sm font-semibold ${method === m ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}
              >
                {PAYMENT_LABEL[m]}
              </button>
            ))}
          </div>
          {method === "CASH" && total > 0 && <CashInput due={total} value={cash} onChange={setCash} />}
          <ErrorBox message={error} />
          <Button className="w-full" disabled={!method || count === 0 || busy || (method === "CASH" && !cashValid(cash, total))} onClick={submit}>
            Cobrar
          </Button>
        </Card>
      </div>

      <h2 className="mb-2 mt-6 font-bold text-blue-900">Ventas de tu turno</h2>
      <div className="space-y-2">
        {sales.map((s) => (
          <Card key={s.id} className="!p-3 text-sm">
            <div className="flex justify-between font-semibold">
              <span>{timeOnly(s.createdAt)} · {s.paymentMethod ? PAYMENT_LABEL[s.paymentMethod] : ""}</span>
              <span>{money(s.total)}</span>
            </div>
            <div className="text-slate-600">{s.items.map((i) => `${i.quantity}× ${i.productName}`).join(", ")}</div>
          </Card>
        ))}
        {sales.length === 0 && <p className="text-sm text-slate-500">Sin ventas en este turno.</p>}
      </div>
    </>
  );
}
