"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, ErrorBox, PageTitle } from "@/components/ui";
import { PaymentPicker, emptyPay, payLabel, payPayload, payValid, type PayState } from "@/components/PaymentPicker";
import { useAuth } from "@/lib/auth";
import { EditChargeDialog } from "@/components/rooms/StayDetail";
import { api, errorMessage } from "@/lib/api";
import { money, timeOnly } from "@/lib/format";
import { canEdit, type Product, type Sale } from "@/lib/types";

export default function SalesPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<Record<number, number>>({});
  const [pay, setPay] = useState<PayState>(emptyPay);
  const role = useAuth().user?.role;
  const editable = canEdit(role);
  const isAdmin = role === "ADMIN";
  const [editSale, setEditSale] = useState<Sale | null>(null);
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
    if (count === 0 || !payValid(pay, total)) return;
    const p = payPayload(pay, total);
    setBusy(true);
    setError(null);
    try {
      await api("/api/sales", {
        method: "POST",
        body: {
          paymentMethod: p.paymentMethod,
          split: p.split,
          cash: p.cash,
          items: Object.entries(cart).map(([id, quantity]) => ({ productId: Number(id), quantity })),
        },
      });
      setCart({});
      setPay(emptyPay);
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
          <PaymentPicker total={total} value={pay} onChange={setPay} />
          <ErrorBox message={error} />
          <Button className="w-full" disabled={!editable || count === 0 || busy || !payValid(pay, total)} onClick={submit}>
            Cobrar
          </Button>
        </Card>
      </div>

      <h2 className="mb-2 mt-6 font-bold text-blue-900">Ventas de tu turno</h2>
      <div className="space-y-2">
        {sales.map((s) => (
          <Card key={s.id} className="!p-3 text-sm">
            <div className="flex justify-between font-semibold">
              <span>{timeOnly(s.createdAt)} · {s.paymentMethod ? payLabel(s.paymentMethod, s.total, s.paymentMethod2, s.amount2) : ""}</span>
              <span className="flex items-center gap-2">
                {money(s.total)}
                {isAdmin && (
                  <button type="button" onClick={() => setEditSale(s)} className="rounded-md px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50">
                    Editar
                  </button>
                )}
              </span>
            </div>
            <div className="text-slate-600">{s.items.map((i) => `${i.quantity}× ${i.productName}`).join(", ")}</div>
          </Card>
        ))}
        {sales.length === 0 && <p className="text-sm text-slate-500">Sin ventas en este turno.</p>}
      </div>
      {editSale && (
        <EditChargeDialog
          path={`/api/sales/${editSale.id}`}
          target={{ kind: "sale", id: editSale.id, title: "Venta suelta", at: editSale.createdAt, amount: editSale.total, amountEditable: false, method: editSale.paymentMethod, method2: editSale.paymentMethod2, amount2: editSale.amount2 }}
          onClose={() => setEditSale(null)}
          onSaved={() => {
            setEditSale(null);
            loadSales();
          }}
        />
      )}
    </>
  );
}
