"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { StayDetail } from "@/components/rooms/StayDetail";
import { Select } from "@/components/Select";
import { Badge, Button, Card, ErrorBox, Field, Modal, PageTitle, Spinner, inputCls } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useBusinessDay } from "@/lib/businessDay";
import { dateTime, money, todayISO } from "@/lib/format";
import { PAYMENT_LABEL, isAdminLike, type PaymentMethod, type Shift, type Stay } from "@/lib/types";

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

export default function StaysPage() {
  const { user } = useAuth();
  const isAdmin = isAdminLike(user?.role);
  const businessDay = useBusinessDay();
  // Fechas elegidas; si no se eligieron, el día de operación actual (de madrugada todavía es el día anterior).
  const [fromSel, setFrom] = useState<string | null>(null);
  const [toSel, setTo] = useState<string | null>(null);
  const from = fromSel ?? businessDay?.date ?? todayISO();
  const to = toSel ?? businessDay?.date ?? todayISO();
  const [stays, setStays] = useState<Stay[] | null>(null);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Stay | null>(null);


  // Filtros básicos (se aplican sobre los registros ya cargados)
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [payment, setPayment] = useState("");
  const [tariff, setTariff] = useState("");
  const [shift, setShift] = useState("");
  const hasFilters = Boolean(search || status || payment || tariff || shift);
  const clearFilters = () => {
    setSearch("");
    setStatus("");
    setPayment("");
    setTariff("");
    setShift("");
  };

  const load = useCallback(() => {
    const q = isAdmin ? `?from=${from}&to=${to}` : "";
    api<Stay[]>(`/api/stays${q}`)
      .then(setStays)
      .catch((e) => setError(errorMessage(e)));
  }, [isAdmin, from, to]);

  useEffect(load, [load]);

  useEffect(() => {
    if (isAdmin) api<Shift[]>("/api/shifts").then(setShifts).catch(() => setShifts([]));
  }, [isAdmin]);

  const filtered = useMemo(() => {
    if (!stays) return null;
    const q = norm(search.trim());
    return stays.filter((s) => {
      if (q && !norm(`${s.customerName} ${s.dni} ${s.room.number}`).includes(q)) return false;
      if (status && s.status !== status) return false;
      if (payment && s.entryPaymentMethod !== payment && s.paymentMethod !== payment) return false;
      if (tariff === "HOURLY" && s.billingMode !== "HOURLY") return false;
      if (tariff === "NIGHT" && s.billingMode !== "NIGHT") return false;
      if (tariff === "SPECIAL" && !s.special) return false;
      if (shift && String(s.shift?.id ?? "") !== shift) return false;
      return true;
    });
  }, [stays, search, status, payment, tariff, shift]);

  return (
    <>
      <PageTitle title="Registro de ingresos y salidas" />

      <Card className="mb-4 space-y-3">
        {isAdmin ? (
          <div className="grid max-w-md grid-cols-2 gap-3">
            <Field label="Desde">
              <input className={inputCls} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="Hasta">
              <input className={inputCls} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>
        ) : (
          <p className="text-sm text-slate-600">Se muestran tus registros desde que abriste el turno y las habitaciones en curso que faltan cobrar.</p>
        )}
        {isAdmin && businessDay && (
          <p className="-mt-1 text-xs text-slate-500">
            Cada día va de las {businessDay.dayStart.slice(0, 5)} hasta las {businessDay.dayStart.slice(0, 5)} del día siguiente.
          </p>
        )}

        <input
          className={inputCls}
          type="search"
          placeholder="Buscar por cliente, DNI o habitación…"
          aria-label="Buscar"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Estado">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Todos</option>
              <option value="ACTIVE">En curso</option>
              <option value="CLOSED">Finalizada</option>
              <option value="CANCELLED">Cancelada</option>
            </Select>
          </Field>
          <Field label="Forma de pago">
            <Select value={payment} onChange={(e) => setPayment(e.target.value)}>
              <option value="">Todas</option>
              {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_LABEL[m]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tarifa">
            <Select value={tariff} onChange={(e) => setTariff(e.target.value)}>
              <option value="">Todas</option>
              <option value="HOURLY">Por horas</option>
              <option value="NIGHT">Por noche</option>
              {isAdmin && <option value="SPECIAL">Especial</option>}
            </Select>
          </Field>
          {isAdmin && (
            <Field label="Turno">
              <Select value={shift} onChange={(e) => setShift(e.target.value)}>
                <option value="">Todos</option>
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 text-sm text-slate-600">
          <span>
            {filtered ? `${filtered.length} de ${stays?.length ?? 0} registros` : ""}
          </span>
          {hasFilters && (
            <Button variant="ghost" className="!min-h-9" onClick={clearFilters}>
              Limpiar filtros
            </Button>
          )}
        </div>
      </Card>

      <ErrorBox message={error} />
      {!filtered ? (
        <Spinner />
      ) : (
        <div className="space-y-2">
          {filtered.map((s) => (
            <Card key={s.id} className="!p-0 text-sm">
              <button type="button" onClick={() => setSelected(s)} className="block w-full rounded-xl p-3 text-left hover:bg-blue-50">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">
                      Hab. {s.room.number} · {s.customerName}
                    </div>
                    <div className="text-slate-500">DNI {s.dni}</div>
                    {s.previousRoom && <div className="text-xs text-amber-700">Cambió desde la hab. {s.previousRoom}</div>}
                    {(s.createdByName || s.closedByName || s.cancelledByName) && (
                      <div className="text-xs text-blue-700">
                        {[
                          s.createdByName && `Registró: ${s.createdByName}`,
                          s.closedByName && `Salida: ${s.closedByName}`,
                          s.cancelledByName && `Canceló: ${s.cancelledByName}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    )}
                    {s.status === "CANCELLED" && s.cancelReason && <div className="text-xs text-red-600">Motivo: {s.cancelReason}</div>}
                  </div>
                  <div className="text-right">
                    <div className="flex flex-wrap justify-end gap-1">
                      {isAdmin && s.special && <Badge tone="amber">Especial</Badge>}
                      <Badge tone={s.status === "ACTIVE" ? "blue" : s.status === "CANCELLED" ? "red" : "green"}>
                        {s.status === "ACTIVE" ? "En curso" : s.status === "CANCELLED" ? "Cancelada" : "Finalizada"}
                      </Badge>
                    </div>
                    <div className={`mt-1 font-bold ${s.status === "CANCELLED" ? "text-slate-400 line-through" : "text-blue-900"}`}>{money(s.totalAmount)}</div>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1 text-slate-600 sm:grid-cols-5 [&>*]:min-w-0 [&>*]:break-words">
                  <span>Ingreso: {dateTime(s.checkIn)}</span>
                  <span>Salida: {dateTime(s.status === "CANCELLED" ? s.cancelledAt : s.checkOut)}</span>
                  <span>Tarifa: {s.rateName ?? (s.billingMode === "NIGHT" ? "Noche" : "Horas")}</span>
                  <span>Turno: {s.shift?.name ?? "—"}</span>
                  <span>
                    Pago: {s.entryPaymentMethod ? `ingreso ${PAYMENT_LABEL[s.entryPaymentMethod]}` : ""}
                    {s.paymentMethod ? ` · salida ${PAYMENT_LABEL[s.paymentMethod]}` : ""}
                    {!s.entryPaymentMethod && !s.paymentMethod ? "—" : ""}
                  </span>
                </div>
              </button>
            </Card>
          ))}
          {filtered.length === 0 && (
            <p className="py-6 text-center text-sm text-slate-500">{hasFilters ? "Ningún registro coincide con los filtros." : "Sin registros."}</p>
          )}
        </div>
      )}

      {selected && (
        <Modal title={`Habitación ${selected.room.number} · detalle`} onClose={() => setSelected(null)}>
          <StayDetail stayId={selected.id} />
        </Modal>
      )}
    </>
  );
}
