"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, ErrorBox, Field, PageTitle, inputCls } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dateTime } from "@/lib/format";
import type { BlacklistEntry, DniLookup } from "@/lib/types";

export default function BlacklistPage() {
  const { user } = useAuth();
  const [list, setList] = useState<BlacklistEntry[]>([]);
  const [dni, setDni] = useState("");
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api<BlacklistEntry[]>("/api/blacklist").then(setList).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => {
    load();
  }, [load]);

  async function lookup() {
    try {
      const r = await api<DniLookup>(`/api/customers/dni/${dni}`);
      if (r.fullName) setName(r.fullName);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api("/api/blacklist", { method: "POST", body: { dni, fullName: name || null, reason } });
      setDni("");
      setName("");
      setReason("");
      load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    if (!confirm("¿Quitar a este cliente de la lista negra?")) return;
    try {
      await api(`/api/blacklist/${id}`, { method: "DELETE" });
      load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <>
      <PageTitle title="Lista negra de clientes" />
      <div className="grid gap-4 lg:grid-cols-3">
        {user?.role !== "VIEWER" && (
        <Card className="h-fit lg:order-2">
          <form onSubmit={add} className="space-y-3">
            <h2 className="font-bold text-blue-900">Agregar cliente</h2>
            <Field label="DNI">
              <div className="flex gap-2">
                <input className={inputCls} inputMode="numeric" maxLength={8} required value={dni} onChange={(e) => setDni(e.target.value.replace(/\D/g, ""))} />
                <Button type="button" variant="secondary" disabled={dni.length !== 8} onClick={lookup}>
                  Buscar
                </Button>
              </div>
            </Field>
            <Field label="Nombre">
              <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Motivo" hint="Describe hechos concretos y objetivos (p. ej. daños, agresión verbal).">
              <textarea className={inputCls} rows={3} required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <ErrorBox message={error} />
            <Button type="submit" className="w-full" disabled={busy || dni.length !== 8}>
              Agregar a la lista
            </Button>
          </form>
        </Card>
        )}

        <div className="space-y-2 lg:order-1 lg:col-span-2">
          {list.map((b) => (
            <Card key={b.id} className="!p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{b.fullName || "Sin nombre"}</div>
                  <div className="text-slate-500">DNI {b.dni} · {dateTime(b.createdAt)}</div>
                  <div className="mt-1 text-slate-700">{b.reason}</div>
                </div>
                {user?.role === "ADMIN" && (
                  <Button variant="ghost" onClick={() => remove(b.id)}>
                    Quitar
                  </Button>
                )}
              </div>
            </Card>
          ))}
          {list.length === 0 && <p className="text-sm text-slate-500">La lista está vacía.</p>}
        </div>
      </div>
    </>
  );
}
