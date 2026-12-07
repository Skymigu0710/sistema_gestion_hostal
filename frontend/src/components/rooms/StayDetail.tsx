"use client";

import { useEffect, useState } from "react";
import { Badge, ErrorBox, Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dateTime } from "@/lib/format";
import type { Sale, Stay, StayExtra, StayPayment } from "@/lib/types";
import { StayBreakdown } from "./StayBreakdown";

interface StayView {
  stay: Stay;
  sales: Sale[];
  extras: StayExtra[];
  payments: StayPayment[];
  users: Record<string, string>;
}

/** Detalle de solo lectura de una estadía: habitación, horas extra y productos por separado. */
export function StayDetail({ stayId }: { stayId: number }) {
  const [view, setView] = useState<StayView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = useAuth().user?.role === "ADMIN";

  useEffect(() => {
    api<StayView>(`/api/stays/${stayId}`)
      .then(setView)
      .catch((e) => setError(errorMessage(e)));
  }, [stayId]);

  if (!view) return error ? <ErrorBox message={error} /> : <Spinner />;
  const { stay, sales, extras, payments, users } = view;

  return (
    <div className="space-y-3">
      <div className="rounded-lg bg-blue-50 p-3 text-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-semibold text-blue-900">{stay.customerName}</div>
            <div className="text-slate-600">DNI {stay.dni}</div>
          </div>
          <div className="flex flex-wrap justify-end gap-1">
            {isAdmin && stay.special && <Badge tone="amber">Especial</Badge>}
            <Badge tone={stay.status === "ACTIVE" ? "blue" : stay.status === "CANCELLED" ? "red" : "green"}>
              {stay.status === "ACTIVE" ? "En curso" : stay.status === "CANCELLED" ? "Cancelada" : "Finalizada"}
            </Badge>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-slate-700">
          <span>Habitación: {stay.room.number}</span>
          <span>Tipo: {stay.room.roomType.name}</span>
          <span>Ingreso: {dateTime(stay.checkIn)}</span>
          <span>Salida prevista: {dateTime(stay.expectedCheckOut)}</span>
          <span>Salida real: {dateTime(stay.status === "CANCELLED" ? stay.cancelledAt : stay.checkOut)}</span>
          <span>Turno: {stay.shift?.name ?? "—"}</span>
          {stay.createdByName && <span>Registró: {stay.createdByName}</span>}
          {stay.closedByName && <span>Cobró la salida: {stay.closedByName}</span>}
          {stay.cancelledByName && <span>Canceló: {stay.cancelledByName}</span>}
        </div>
        {stay.notes && <div className="mt-1 text-slate-600">Notas: {stay.notes}</div>}
        {stay.status === "CANCELLED" && (
          <div className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-red-800">
            <strong>Cancelada</strong> el {dateTime(stay.cancelledAt)}. Motivo: {stay.cancelReason}
          </div>
        )}
      </div>
      <StayBreakdown stay={stay} sales={sales} extras={extras} payments={payments} users={users} />
    </div>
  );
}
