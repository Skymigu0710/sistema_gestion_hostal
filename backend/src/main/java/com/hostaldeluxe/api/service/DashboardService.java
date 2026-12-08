package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.domain.*;
import com.hostaldeluxe.api.repo.RoomRepository;
import com.hostaldeluxe.api.repo.SaleRepository;
import com.hostaldeluxe.api.repo.StayRepository;
import com.hostaldeluxe.api.service.CashRegisterService.Category;
import com.hostaldeluxe.api.service.CashRegisterService.Movement;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.YearMonth;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Métricas. Los ingresos se cuentan en el momento en que se cobran (al registrar el ingreso, al vender, etc.),
 * a partir de los mismos movimientos que la caja. Un "día" es el día de operación: desde el inicio del primer
 * turno (p. ej. 07:30) hasta esa hora del día siguiente. Las estadías canceladas no cuentan como ingreso.
 */
@Service
public class DashboardService {
    public record Point(String label, BigDecimal amount) {}

    public record TopProduct(String name, long quantity, BigDecimal amount) {}

    /** Habitación más usada: cantidad de estadías, horas ocupada e ingresos generados. */
    public record TopRoom(String number, String type, long uses, long hours, BigDecimal revenue) {}

    /** Incidente: cuántas veces se cobró y cuánto sumó. */
    public record TopIncident(String name, long count, BigDecimal amount) {}

    public enum Granularity { DAY, MONTH, YEAR }

    public record Dashboard(
            Instant from, Instant to, String dayStart,
            BigDecimal totalRevenue, BigDecimal roomRevenue, BigDecimal extraRevenue, BigDecimal productRevenue,
            long staysCount, long hoursSold, long totalRooms, long occupiedRooms,
            List<Point> byPayment, List<Point> byShift, List<Point> series, List<TopProduct> topProducts,
            List<TopRoom> topRooms, BigDecimal yapeIncome, BigDecimal yapeChange, List<TopIncident> topIncidents,
            List<Point> revenueByMethod, List<Point> byMode) {}

    private static final Set<Category> REVENUE = EnumSet.of(Category.ROOM, Category.EXTRA, Category.PRODUCT);

    private final StayRepository stays;
    private final SaleRepository sales;
    private final RoomRepository rooms;
    private final ShiftService shifts;
    private final CashRegisterService cashRegister;
    private final com.hostaldeluxe.api.repo.StayExtraRepository extras;

    public DashboardService(StayRepository stays, SaleRepository sales, RoomRepository rooms,
                            ShiftService shifts, CashRegisterService cashRegister,
                            com.hostaldeluxe.api.repo.StayExtraRepository extras) {
        this.extras = extras;
        this.stays = stays;
        this.sales = sales;
        this.rooms = rooms;
        this.shifts = shifts;
        this.cashRegister = cashRegister;
    }

    /** Métricas del administrador agrupadas por día (de un mes), mes (de un año) o año (últimos 5). */
    public Dashboard analytics(AppUser user, Granularity gran, Integer year, Integer month) {
        LocalDate today = shifts.businessToday();
        int y = year != null ? year : today.getYear();
        if (y < 2000 || y > 2100 || (month != null && (month < 1 || month > 12))) {
            throw com.hostaldeluxe.api.web.ApiException.badRequest("Año o mes inválido");
        }
        LocalDate from;
        LocalDate to;
        switch (gran) {
            case DAY -> {
                YearMonth ym = YearMonth.of(y, month != null ? month : today.getMonthValue());
                from = ym.atDay(1);
                to = ym.atEndOfMonth();
            }
            case MONTH -> {
                from = LocalDate.of(y, 1, 1);
                to = LocalDate.of(y, 12, 31);
            }
            default -> {
                from = LocalDate.of(today.getYear() - 4, 1, 1);
                to = LocalDate.of(today.getYear(), 12, 31);
            }
        }
        return build(user, from, to, gran);
    }

    public Dashboard build(AppUser user, LocalDate fromDate, LocalDate toDate) {
        return build(user, fromDate, toDate, Granularity.DAY);
    }

    @Transactional(readOnly = true)
    protected Dashboard build(AppUser user, LocalDate fromDate, LocalDate toDate, Granularity gran) {
        ShiftService.Window w = shifts.scope(user);
        LocalTime ds = shifts.dayStart();
        LocalDate today = shifts.businessDate(Instant.now(), ds);
        LocalDate fd = fromDate != null ? fromDate : today;
        LocalDate td = toDate != null ? toDate : today;
        Instant from = w != null ? w.start() : shifts.dayStartAt(fd, ds);
        Instant to = w != null ? w.end() : shifts.dayStartAt(td.plusDays(1), ds);

        List<Movement> movements = cashRegister.movementsBetween(from, to);

        // Estadías involucradas: las registradas en el período y las de los movimientos
        List<Stay> registeredAll = stays.findByCheckInGreaterThanEqualAndCheckInLessThan(from, to);
        Set<Long> ids = movements.stream().map(Movement::stayId).filter(Objects::nonNull).collect(Collectors.toSet());
        Map<Long, Stay> byId = new HashMap<>(stays.findAllById(ids).stream().collect(Collectors.toMap(Stay::getId, Function.identity())));
        registeredAll.forEach(s -> byId.putIfAbsent(s.getId(), s));
        Set<Long> cancelled = byId.values().stream().filter(s -> s.getStatus() == Stay.Status.CANCELLED)
                .map(Stay::getId).collect(Collectors.toSet());

        // Ingresos = cobros por habitación, tiempo extra y productos (sin estadías canceladas)
        List<Movement> revenue = movements.stream()
                .filter(m -> REVENUE.contains(m.category()))
                .filter(m -> m.stayId() == null || !cancelled.contains(m.stayId()))
                .toList();
        BigDecimal room = sum(revenue, Category.ROOM);
        BigDecimal extra = sum(revenue, Category.EXTRA);
        BigDecimal products = sum(revenue, Category.PRODUCT);
        BigDecimal total = room.add(extra).add(products);

        // Estadías registradas en el período (sin canceladas)
        List<Stay> registered = registeredAll.stream().filter(s -> s.getStatus() != Stay.Status.CANCELLED).toList();
        long hours = registered.stream().mapToLong(this::hoursOf).sum();

        // Por forma de pago: neto de caja (incluye devoluciones y vueltos), igual que el cierre de turno
        Map<String, BigDecimal> pay = new TreeMap<>();
        cashRegister.totalsOf(movements).forEach((m, tot) -> {
            if (tot.income().signum() != 0 || tot.outflow().signum() != 0) pay.put(m.name(), tot.net());
        });

        // Por turno (según la hora del cobro)
        List<Shift> shiftList = shifts.activeShifts();
        Map<String, BigDecimal> byShift = new TreeMap<>();
        for (Movement m : revenue) {
            Shift s = shifts.shiftAt(m.at(), shiftList);
            byShift.merge(s == null ? "Sin turno" : s.getName(), m.amount(), BigDecimal::add);
        }

        // Ingresos por período (día de operación, mes o año), con los períodos sin ventas en cero
        Map<String, BigDecimal> series = new TreeMap<>();
        if (w == null) {
            LocalDate cursor = fd;
            while (!cursor.isAfter(td)) {
                series.put(bucket(cursor, gran), BigDecimal.ZERO);
                cursor = switch (gran) {
                    case DAY -> cursor.plusDays(1);
                    case MONTH -> cursor.plusMonths(1);
                    case YEAR -> cursor.plusYears(1);
                };
            }
        }
        for (Movement m : revenue) {
            series.merge(bucket(shifts.businessDate(m.at(), ds), gran), m.amount(), BigDecimal::add);
        }

        // Habitaciones más usadas (estadías registradas en el período) con lo cobrado por cada una
        Map<Long, BigDecimal> revenueByStay = new HashMap<>();
        revenue.forEach(m -> { if (m.stayId() != null) revenueByStay.merge(m.stayId(), m.amount(), BigDecimal::add); });
        Map<String, long[]> roomUse = new HashMap<>();
        Map<String, BigDecimal> roomRevenue = new HashMap<>();
        Map<String, String> roomType = new HashMap<>();
        for (Stay s : registered) {
            String number = s.getRoom().getNumber();
            long[] acc = roomUse.computeIfAbsent(number, k -> new long[2]);
            acc[0]++;
            acc[1] += hoursOf(s);
            roomRevenue.merge(number, revenueByStay.getOrDefault(s.getId(), BigDecimal.ZERO), BigDecimal::add);
            roomType.put(number, s.getRoom().getRoomType().getName());
        }
        List<TopRoom> topRooms = roomUse.entrySet().stream()
                .map(e -> new TopRoom(e.getKey(), roomType.get(e.getKey()), e.getValue()[0], e.getValue()[1], roomRevenue.get(e.getKey())))
                .sorted(Comparator.comparingLong(TopRoom::uses).reversed().thenComparing(TopRoom::revenue, Comparator.reverseOrder()))
                .limit(8).toList();

        // Productos más vendidos (sin estadías canceladas)
        Map<String, long[]> qty = new HashMap<>();
        Map<String, BigDecimal> amt = new HashMap<>();
        for (Sale s : sales.findByCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(from, to)) {
            if (s.getStayId() != null) {
                Stay st = byId.computeIfAbsent(s.getStayId(), k -> stays.findById(k).orElse(null));
                if (st != null && st.getStatus() == Stay.Status.CANCELLED) continue;
            }
            for (SaleItem i : s.getItems()) {
                qty.computeIfAbsent(i.getProductName(), k -> new long[1])[0] += i.getQuantity();
                amt.merge(i.getProductName(), i.getUnitPrice().multiply(BigDecimal.valueOf(i.getQuantity())), BigDecimal::add);
            }
        }
        List<TopProduct> top = qty.entrySet().stream()
                .map(e -> new TopProduct(e.getKey(), e.getValue()[0], amt.get(e.getKey())))
                .sorted(Comparator.comparingLong(TopProduct::quantity).reversed())
                .limit(8).toList();

        // Yape: lo cobrado por Yape (sin restar los vueltos enviados por Yape, que se informan aparte)
        BigDecimal yapeIncome = revenue.stream().filter(m -> m.method() == PaymentMethod.YAPE)
                .map(Movement::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal yapeChange = movements.stream().filter(m -> m.category() == Category.CHANGE && m.method() == PaymentMethod.YAPE)
                .map(m -> m.amount().negate()).reduce(BigDecimal.ZERO, BigDecimal::add);

        // Ingresos por forma de pago (lo cobrado, sin vueltos ni devoluciones)
        List<Point> revenueByMethod = new ArrayList<>();
        for (PaymentMethod pm : PaymentMethod.values()) {
            revenueByMethod.add(new Point(pm.name(), revenue.stream().filter(m -> m.method() == pm)
                    .map(Movement::amount).reduce(BigDecimal.ZERO, BigDecimal::add)));
        }
        // Estadías por horas y por noche (cantidad)
        List<Point> byMode = new ArrayList<>();
        for (RoomType.BillingMode bm : RoomType.BillingMode.values()) {
            byMode.add(new Point(bm.name(), BigDecimal.valueOf(registered.stream().filter(s -> s.getBillingMode() == bm).count())));
        }

        // Incidentes más comunes (sin estadías canceladas)
        Map<String, long[]> incCount = new HashMap<>();
        Map<String, BigDecimal> incAmount = new HashMap<>();
        for (StayExtra e : extras.findByCreatedAtGreaterThanEqualAndCreatedAtLessThan(from, to)) {
            if (e.getCategory() != ExtraItem.Category.INCIDENT || e.getName() == null) continue;
            Stay st = byId.computeIfAbsent(e.getStayId(), k -> stays.findById(k).orElse(null));
            if (st == null || st.getStatus() == Stay.Status.CANCELLED) continue;
            String key = e.getName().trim();
            incCount.computeIfAbsent(key, k -> new long[1])[0]++;
            incAmount.merge(key, e.getAmount(), BigDecimal::add);
        }
        List<TopIncident> topIncidents = incCount.entrySet().stream()
                .map(e -> new TopIncident(e.getKey(), e.getValue()[0], incAmount.get(e.getKey())))
                .sorted(Comparator.comparingLong(TopIncident::count).reversed()).limit(8).toList();

        List<Room> activeRooms = rooms.findAllByOrderByNumber().stream().filter(Room::isActive).toList();
        long occupied = activeRooms.stream().filter(r -> r.getStatus() == Room.Status.OCCUPIED).count();

        return new Dashboard(from, to, ds.toString(), total, room, extra, products, registered.size(), hours,
                activeRooms.size(), occupied, points(pay), points(byShift), points(series), top, topRooms,
                yapeIncome, yapeChange, topIncidents, revenueByMethod, byMode);
    }

    /** Horas de una estadía: hasta la salida real, o hasta la salida prevista si sigue en curso. */
    private long hoursOf(Stay s) {
        Instant end = s.getCheckOut() != null ? s.getCheckOut() : s.getExpectedCheckOut();
        return Math.max(0, Duration.between(s.getCheckIn(), end).toHours());
    }

    private BigDecimal sum(List<Movement> list, Category c) {
        return list.stream().filter(m -> m.category() == c).map(Movement::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** Clave del período: 2025-03-07 (día), 2025-03 (mes) o 2025 (año). */
    private String bucket(LocalDate d, Granularity g) {
        String iso = d.toString();
        return switch (g) {
            case DAY -> iso;
            case MONTH -> iso.substring(0, 7);
            case YEAR -> iso.substring(0, 4);
        };
    }

    private List<Point> points(Map<String, BigDecimal> m) {
        return m.entrySet().stream().map(e -> new Point(e.getKey(), e.getValue())).collect(Collectors.toList());
    }
}
