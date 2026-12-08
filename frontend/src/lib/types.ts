export type Role = "ADMIN" | "WORKER" | "VIEWER";

/** Administrador o visualizador: ven todo (el visualizador no puede modificar). */
export const isAdminLike = (role?: Role | null) => role === "ADMIN" || role === "VIEWER";

/** Puede registrar o modificar datos (todos menos el visualizador). */
export const canEdit = (role?: Role | null) => !!role && role !== "VIEWER";

export const ROLE_LABEL: Record<Role, string> = { ADMIN: "Administrador", WORKER: "Trabajador", VIEWER: "Visualizador" };

export type ExtraCategory = "INCIDENT" | "HOURS" | "PERSON" | "OTHER";

export const EXTRA_CATEGORY_LABEL: Record<ExtraCategory, string> = {
  INCIDENT: "Incidentes",
  HOURS: "Horas",
  PERSON: "Persona extra",
  OTHER: "Otros",
};

export interface ExtraItem {
  id: number;
  category: ExtraCategory;
  name: string;
  price: number;
  minutes: number;
  active: boolean;
}

export type Parking = "CAR" | "MOTO";

export interface ParkingStatus {
  carSpaces: number;
  motoSpaces: number;
  carUsed: number;
  motoUsed: number;
  spots: { stayId: number; room: string; type: Parking; note: string | null }[];
}

export interface RecordEdit {
  id: number;
  at: string;
  userName: string | null;
  entity: string;
  changes: string;
}
export type PaymentMethod = "CASH" | "YAPE" | "CARD";
export type RoomStatus = "AVAILABLE" | "OCCUPIED" | "CLEANING" | "MAINTENANCE";

export interface Shift {
  id: number;
  name: string;
  startTime: string;
  endTime: string;
  active: boolean;
}

export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
  shift: Shift | null;
  active: boolean;
}

export interface RoomType {
  id: number;
  name: string;
  active: boolean;
  rates: RoomRate[];
}

export type BillingMode = "HOURLY" | "NIGHT";

export interface RoomRate {
  id: number;
  mode: BillingMode;
  price: number;
  hours: number | null;
  checkoutTime: string | null;
  active: boolean;
}

/** Nombre corto de una tarifa: "2 horas", "1 hora", "Noche". */
export const rateLabel = (r: Pick<RoomRate, "mode" | "hours">) =>
  r.mode === "NIGHT" ? "Noche" : `${r.hours} ${r.hours === 1 ? "hora" : "horas"}`;

export interface Room {
  id: number;
  number: string;
  roomType: RoomType;
  status: RoomStatus;
  active: boolean;
}

export interface Stay {
  id: number;
  room: Room;
  billingMode: BillingMode;
  rateName: string | null;
  special: boolean;
  dni: string;
  customerName: string;
  checkIn: string;
  expectedCheckOut: string;
  checkOut: string | null;
  baseAmount: number;
  discountAmount: number;
  promotionName: string | null;
  promotionId: number | null;
  extraAmount: number;
  productsAmount: number;
  totalAmount: number;
  paidAmount: number;
  entryPaymentMethod2?: PaymentMethod | null;
  entryAmount2?: number | null;
  parking?: Parking | null;
  parkingNote?: string | null;
  /** Adelanto pagado en la reserva (si la estadía vino de una reserva). */
  advanceAmount?: number;
  reservationId?: number | null;
  entryPaymentMethod: PaymentMethod | null;
  paymentMethod: PaymentMethod | null;
  status: "ACTIVE" | "CLOSED" | "CANCELLED";
  cancelReason: string | null;
  createdByName?: string | null;
  closedByName?: string | null;
  cancelledByName?: string | null;
  cancelledAt: string | null;
  previousRoom: string | null;
  shift: Shift | null;
  notes: string | null;
}

export interface RoomView {
  room: Room;
  activeStay: Stay | null;
  /** Reserva que bloquea la habitación ahora. */
  reservation?: Reservation | null;
}

export interface Reservation {
  id: number;
  room: Room;
  customerName: string;
  dni: string | null;
  phone: string | null;
  arrivalAt: string;
  advanceAmount: number;
  paymentMethod: PaymentMethod | null;
  paymentMethod2?: PaymentMethod | null;
  amount2?: number | null;
  status: "ACTIVE" | "CONVERTED" | "CANCELLED";
  notes: string | null;
  stayId: number | null;
  cancelReason: string | null;
  cancelledAt: string | null;
  refundMethod: PaymentMethod | null;
  createdAt: string;
  createdByName?: string | null;
  cancelledByName?: string | null;
}

/** Minutos de espera después de la hora de llegada de una reserva. */
export const RESERVATION_GRACE_MIN = 30;

/** Vuelto de un pago en efectivo. */
export interface CashChange {
  id: number;
  stayId: number | null;
  saleId: number | null;
  reservationId: number | null;
  cashAmount: number;
  received: number;
  changeAmount: number;
  changeMethod: PaymentMethod;
  createdAt: string;
}

export interface SaleItem {
  id: number;
  productName: string;
  quantity: number;
  unitPrice: number;
}

export interface Sale {
  id: number;
  stayId: number | null;
  createdBy?: number | null;
  paymentMethod2?: PaymentMethod | null;
  amount2?: number | null;
  total: number;
  paymentMethod: PaymentMethod | null;
  createdAt: string;
  items: SaleItem[];
}

export interface StayExtra {
  id: number;
  kind: "MANUAL" | "OVERTIME";
  minutes: number;
  amount: number;
  paymentMethod: PaymentMethod | null;
  paymentMethod2?: PaymentMethod | null;
  amount2?: number | null;
  itemId?: number | null;
  category?: ExtraCategory | null;
  name?: string | null;
  createdAt: string;
  createdBy?: number | null;
}

export interface StayPayment {
  id: number;
  concept: "ROOM_CHANGE" | "CHECKOUT" | "REFUND" | "BALANCE";
  paymentMethod: PaymentMethod;
  paymentMethod2?: PaymentMethod | null;
  amount2?: number | null;
  /** Negativo = devolución al cliente. */
  amount: number;
  createdAt: string;
  createdBy?: number | null;
}

export interface Product {
  id: number;
  name: string;
  price: number;
  active: boolean;
}

export interface Promotion {
  id: number;
  name: string;
  description: string | null;
  discountType: "PERCENT" | "AMOUNT";
  discountValue: number;
  roomTypeId: number | null;
  validFrom: string | null;
  validTo: string | null;
  active: boolean;
}

export interface BlacklistEntry {
  id: number;
  dni: string;
  fullName: string | null;
  reason: string;
  createdAt: string;
}

export interface DniLookup {
  dni: string;
  fullName: string | null;
  found: boolean;
  source: string;
  blacklisted: boolean;
  blacklistReason: string | null;
  lookupConfigured: boolean;
}

export interface Quote {
  expectedCheckOut: string;
  at: string;
  overMinutes: number;
  suggestedExtra: number;
  currentTotal: number;
  totalIfCheckout: number;
}

export interface Point {
  label: string;
  amount: number;
}

export interface Dashboard {
  from: string;
  to: string;
  totalRevenue: number;
  roomRevenue: number;
  extraRevenue: number;
  productRevenue: number;
  staysCount: number;
  dayStart: string;
  hoursSold: number;
  totalRooms: number;
  occupiedRooms: number;
  byPayment: Point[];
  byShift: Point[];
  /** Ingresos por período: 2025-03-07 (día), 2025-03 (mes) o 2025 (año). */
  series: Point[];
  topProducts: { name: string; quantity: number; amount: number }[];
  topRooms: { number: string; type: string; uses: number; hours: number; revenue: number }[];
  yapeIncome: number;
  yapeChange: number;
  topIncidents: { name: string; count: number; amount: number }[];
  /** Lo cobrado por forma de pago (CASH, YAPE, CARD), sin vueltos ni devoluciones. */
  revenueByMethod: Point[];
  /** Cantidad de estadías por horas (HOURLY) y por noche (NIGHT). */
  byMode: Point[];
}

export type Granularity = "DAY" | "MONTH" | "YEAR";

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  CASH: "Efectivo",
  YAPE: "Yape",
  CARD: "Tarjeta",
};

export const STATUS_LABEL: Record<RoomStatus, string> = {
  AVAILABLE: "Disponible",
  OCCUPIED: "Ocupada",
  CLEANING: "Limpieza",
  MAINTENANCE: "Mantenimiento",
};
