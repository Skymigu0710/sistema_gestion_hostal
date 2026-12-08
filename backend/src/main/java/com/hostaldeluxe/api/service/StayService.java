package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.domain.*;
import com.hostaldeluxe.api.repo.*;
import com.hostaldeluxe.api.service.Payments.Split;
import com.hostaldeluxe.api.web.ApiException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class StayService {
    /** checkIn se ignora: la hora de ingreso es siempre la del servidor (no se puede manipular desde el dispositivo). */
    public record CreateStay(
            @NotNull Long roomId,
            @Pattern(regexp = "\\d{8}", message = "El DNI debe tener 8 dígitos") String dni,
            @NotBlank String customerName,
            Long rateId,
            @Valid CustomRate custom,
            @NotNull PaymentMethod entryPaymentMethod,
            Split entrySplit,
            @Valid CashInfo cash,
            Long promotionId,
            Instant checkIn,
            String notes,
            boolean ignoreBlacklist,
            Stay.Parking parking,
            @Size(max = 120) String parkingNote) {}

    /** Tarifa a medida: modalidad, monto y (si es por horas) horas. */
    public record CustomRate(@NotNull RoomType.BillingMode mode, @NotNull @DecimalMin("0.00") BigDecimal price,
                             Integer hours) {}

    public record ItemCharge(@NotNull Long productId, @Min(1) int quantity, @NotNull PaymentMethod paymentMethod, Split split) {}

    /** Extra del catálogo (itemId) o personalizado (name + amount, y minutos si alarga la salida). */
    public record ExtraCharge(Long itemId, String name, Integer minutes, BigDecimal amount,
                              @NotNull PaymentMethod paymentMethod, Split split, ExtraItem.Category category) {}

    public record Charges(@Valid List<ItemCharge> items, @Valid List<ExtraCharge> extras, @Valid CashInfo cash) {}

    /** refundMethod es obligatorio si el cliente ya había pagado algo. */
    public record Cancel(@NotBlank @Size(max = 300) String reason, PaymentMethod refundMethod) {}

    /** rateId = tarifa de la nueva habitación (null = se mantiene). paymentMethod si queda monto por cobrar o devolver. */
    public record ChangeRoom(@NotNull Long roomId, Long rateId, PaymentMethod paymentMethod, @Valid CashInfo cash, Split split) {}

    /** Tiempo máximo, desde el ingreso, para cambiar de habitación. */
    public static final Duration CHANGE_ROOM_WINDOW = Duration.ofMinutes(10);

    /** checkOut se ignora: la hora de salida es siempre la del servidor. */
    public record Checkout(PaymentMethod paymentMethod, Instant checkOut, BigDecimal extraAmount, @Valid CashInfo cash, Split split) {}

    public record Quote(Instant expectedCheckOut, Instant at, long overMinutes, BigDecimal suggestedExtra,
                        BigDecimal currentTotal, BigDecimal totalIfCheckout) {}

    /** users = nombre de quien registró cada cargo o pago. edits = historial de cambios del administrador. */
    public record StayView(Stay stay, List<Sale> sales, List<StayExtra> extras, List<StayPayment> payments,
                           Map<Long, String> users, List<RecordEdit> edits, List<CashChange> cash, Reservation reservation) {}

    /** El cliente de una reserva llegó: tarifa (define la salida) y el restante que escribe el trabajador. */
    public record Occupy(Long rateId, @Valid CustomRate custom, @NotNull @DecimalMin("0.00") BigDecimal remaining,
                         PaymentMethod paymentMethod, Split split, @Valid CashInfo cash,
                         @NotBlank @Pattern(regexp = "\\d{8}", message = "El DNI debe tener 8 dígitos") String dni,
                         @NotBlank String customerName, Stay.Parking parking, @Size(max = 120) String parkingNote,
                         @Size(max = 300) String notes, boolean ignoreBlacklist) {}

    /** Extra agregado por el administrador en el registro (con su fecha). */
    public record AdminExtra(Long itemId, String name, Integer minutes, BigDecimal amount, @NotNull PaymentMethod paymentMethod,
                             Split split, ExtraItem.Category category, @NotNull Instant at) {}

    // ---------- Edición del administrador ----------

    public record EditStay(@Pattern(regexp = "\\d{8}", message = "El DNI debe tener 8 dígitos") String dni,
                           @NotBlank String customerName, @NotNull Instant checkIn, Instant checkOut,
                           @NotNull @DecimalMin("0.00") BigDecimal baseAmount, PaymentMethod entryPaymentMethod, Split entrySplit,
                           String notes, Stay.Parking parking, @Size(max = 120) String parkingNote) {}

    /** Edición de un cobro: fecha y hora, monto (no aplica a productos) y forma de pago. */
    public record EditCharge(@NotNull Instant at, @DecimalMin("0.00") BigDecimal amount, PaymentMethod paymentMethod, Split split) {}

    // ---------- Cochera ----------

    public record ParkingSpot(Long stayId, String room, Stay.Parking type, String note) {}

    public record ParkingStatus(int carSpaces, int motoSpaces, long carUsed, long motoUsed, List<ParkingSpot> spots) {}

    private final StayRepository stays;
    private final RoomRepository rooms;
    private final PromotionRepository promotions;
    private final BlacklistRepository blacklist;
    private final CustomerRepository customers;
    private final SaleRepository sales;
    private final StayExtraRepository extras;
    private final StayPaymentRepository payments;
    private final ExtraItemRepository extraItems;
    private final RecordEditRepository edits;
    private final CashService cashService;
    private final UserRepository users;
    private final SaleService saleService;
    private final SettingService settings;
    private final PricingService pricing;
    private final ShiftService shifts;
    private final ReservationService reservations;
    private final CashChangeRepository cashChanges;

    public StayService(StayRepository stays, RoomRepository rooms, PromotionRepository promotions,
                       BlacklistRepository blacklist, CustomerRepository customers, SaleRepository sales,
                       StayExtraRepository extras, StayPaymentRepository payments, ExtraItemRepository extraItems,
                       RecordEditRepository edits, CashService cashService, UserRepository users, SaleService saleService,
                       SettingService settings, PricingService pricing, ShiftService shifts,
                       ReservationService reservations, CashChangeRepository cashChanges) {
        this.reservations = reservations;
        this.cashChanges = cashChanges;
        this.stays = stays;
        this.rooms = rooms;
        this.promotions = promotions;
        this.blacklist = blacklist;
        this.customers = customers;
        this.sales = sales;
        this.extras = extras;
        this.payments = payments;
        this.extraItems = extraItems;
        this.edits = edits;
        this.cashService = cashService;
        this.users = users;
        this.saleService = saleService;
        this.settings = settings;
        this.pricing = pricing;
        this.shifts = shifts;
    }

    // ---------- consultas ----------

    public List<Stay> list(AppUser user, Boolean activeOnly, LocalDate from, LocalDate to) {
        return withNames(listRaw(user, activeOnly, from, to), Map.of());
    }

    private List<Stay> listRaw(AppUser user, Boolean activeOnly, LocalDate from, LocalDate to) {
        ShiftService.Window w = shifts.scope(user);
        if (Boolean.TRUE.equals(activeOnly)) {
            return stays.findByStatusOrderByCheckInDesc(Stay.Status.ACTIVE);
        }
        if (w != null) {
            // Trabajador: las habitaciones en curso (para cobrarlas) y solo sus propios registros de su turno
            return stays.findVisible(w.start(), w.end()).stream()
                    .filter(s -> s.getStatus() == Stay.Status.ACTIVE || isMine(s, user))
                    .toList();
        }
        java.time.LocalTime ds = shifts.dayStart();
        LocalDate today = shifts.businessDate(Instant.now(), ds);
        Instant f = shifts.dayStartAt(from != null ? from : today, ds);
        Instant t = shifts.dayStartAt((to != null ? to : today).plusDays(1), ds);
        return stays.findInRange(f, t);
    }

    public StayView view(Long id, AppUser user) {
        Stay s = visible(id, user);
        List<Sale> saleList = sales.findByStayId(s.getId());
        List<StayExtra> extraList = extras.findByStayIdOrderById(s.getId());
        List<StayPayment> payList = payments.findByStayIdOrderById(s.getId());
        List<RecordEdit> editList = shifts.scope(user) == null ? edits.findByStayIdOrderByAtDesc(s.getId()) : List.of();
        Set<Long> ids = new HashSet<>();
        Collections.addAll(ids, s.getCreatedBy(), s.getClosedBy(), s.getCancelledBy());
        saleList.forEach(x -> ids.add(x.getCreatedBy()));
        extraList.forEach(x -> ids.add(x.getCreatedBy()));
        payList.forEach(x -> ids.add(x.getCreatedBy()));
        editList.forEach(x -> ids.add(x.getUserId()));
        ids.remove(null);
        Map<Long, String> names = users.findAllById(ids).stream().collect(Collectors.toMap(AppUser::getId, AppUser::getName));
        withNames(List.of(s), names);
        editList.forEach(e -> e.setUserName(names.get(e.getUserId())));
        List<CashChange> cash = new ArrayList<>(cashChanges.findByStayIdIn(List.of(s.getId())));
        Reservation res = null;
        if (s.getReservationId() != null) {
            cash.addAll(cashChanges.findByReservationIdIn(List.of(s.getReservationId())));
            res = reservations.find(s.getReservationId());
        }
        cash.sort(Comparator.comparing(CashChange::getCreatedAt));
        return new StayView(s, saleList, extraList, payList, names, editList, cash, res);
    }

    public Quote quote(Long id, Instant at, AppUser user) {
        Stay s = visible(id, user);
        Instant when = at != null ? at : Instant.now();
        long over = overMinutes(s, when);
        BigDecimal extra = pricing.extraFor(over);
        return new Quote(s.getExpectedCheckOut(), when, over, extra, s.currentTotal(), s.currentTotal().add(extra));
    }

    /** Ocupación de la cochera (gratis) y capacidad configurada por el administrador. */
    public ParkingStatus parkingStatus() {
        List<ParkingSpot> spots = stays.findByStatusAndParkingIsNotNull(Stay.Status.ACTIVE).stream()
                .map(s -> new ParkingSpot(s.getId(), s.getRoom().getNumber(), s.getParking(), s.getParkingNote())).toList();
        return new ParkingStatus(capacity(Stay.Parking.CAR), capacity(Stay.Parking.MOTO),
                spots.stream().filter(p -> p.type() == Stay.Parking.CAR).count(),
                spots.stream().filter(p -> p.type() == Stay.Parking.MOTO).count(), spots);
    }

    private int capacity(Stay.Parking type) {
        String key = type == Stay.Parking.CAR ? SettingService.PARKING_CAR : SettingService.PARKING_MOTO;
        return settings.decimal(key, BigDecimal.ZERO).intValue();
    }

    private void checkParkingSpace(Stay.Parking type, Long exceptStayId) {
        long used = stays.findByStatusAndParkingIsNotNull(Stay.Status.ACTIVE).stream()
                .filter(s -> s.getParking() == type && !s.getId().equals(exceptStayId)).count();
        if (used >= capacity(type)) {
            throw ApiException.conflict("La cochera de " + (type == Stay.Parking.CAR ? "carros" : "motos") + " está llena");
        }
    }

    // ---------- operaciones ----------

    @Transactional
    public Stay create(CreateStay req, AppUser user) {
        shifts.scope(user);
        Room room = rooms.findById(req.roomId()).filter(Room::isActive)
                .orElseThrow(() -> ApiException.notFound("Habitación no encontrada"));
        if (room.getStatus() != Room.Status.AVAILABLE) {
            throw ApiException.conflict("La habitación no está disponible");
        }
        reservations.blockingFor(room.getId()).ifPresent(r -> {
            throw ApiException.conflict("La habitación está reservada para " + r.getCustomerName() + ". Usa Marcar como ocupada en la reserva.");
        });
        if (!req.ignoreBlacklist() && !blacklist.findByDniAndActiveTrue(req.dni()).isEmpty()) {
            throw ApiException.conflict("El cliente está en la lista negra");
        }
        RoomType type = room.getRoomType();
        RateChoice rc = resolveRate(type, req.rateId(), req.custom());
        RoomType.BillingMode mode = rc.mode();
        BigDecimal base = rc.base();
        Integer hoursIncluded = rc.hours();
        java.time.LocalTime nightTime = rc.nightTime();
        String rateName = rc.name();
        boolean special = rc.special();
        boolean night = mode == RoomType.BillingMode.NIGHT;

        if (req.parking() != null) {
            checkParkingSpace(req.parking(), null);
        }

        Instant checkIn = Instant.now(); // hora del servidor, no del dispositivo
        Instant expected = night
                ? nextCheckout(checkIn, nightTime, shifts.zone())
                : checkIn.plus(Duration.ofHours(hoursIncluded));

        Stay stay = new Stay();
        stay.setRoom(room);
        stay.setBillingMode(mode);
        stay.setRateName(rateName);
        stay.setSpecial(special);
        stay.setEntryPaymentMethod(req.entryPaymentMethod());
        stay.setDni(req.dni());
        stay.setCustomerName(req.customerName().trim());
        stay.setCheckIn(checkIn);
        stay.setExpectedCheckOut(expected);
        stay.setBaseAmount(base.setScale(2, RoundingMode.HALF_UP));
        stay.setNotes(req.notes());
        stay.setParking(req.parking());
        stay.setParkingNote(req.parking() == null ? null : blankToNull(req.parkingNote()));
        stay.setShift(shifts.shiftFor(user));
        stay.setCreatedBy(user.getId());
        applyPromotion(stay, req.promotionId(), type);
        stay.setTotalAmount(stay.currentTotal());
        BigDecimal net = stay.getBaseAmount().subtract(stay.getDiscountAmount());
        stay.setPaidAmount(net);
        stay.setEntryPaidAmount(net);
        Split split = Payments.check(req.entrySplit(), req.entryPaymentMethod(), net);
        stay.setEntryPaymentMethod2(split == null ? null : split.method());
        stay.setEntryAmount2(split == null ? null : split.amount());

        room.setStatus(Room.Status.OCCUPIED);
        rooms.save(room);
        upsertCustomer(req.dni(), stay.getCustomerName());
        Stay saved = stays.save(stay);
        cashService.record(req.cash(), Payments.cashPart(req.entryPaymentMethod(), split, net), saved.getId(), null, user);
        return saved;
    }

    /** Tarifa elegida (de la lista o personalizada) para registrar un ingreso. */
    private record RateChoice(RoomType.BillingMode mode, BigDecimal base, Integer hours, java.time.LocalTime nightTime,
                              String name, boolean special) {}

    private RateChoice resolveRate(RoomType type, Long rateId, CustomRate custom) {
        if ((rateId == null) == (custom == null)) {
            throw ApiException.badRequest("Elige una tarifa o define una personalizada");
        }
        RoomType.BillingMode mode;
        BigDecimal base;
        Integer hoursIncluded = null;
        java.time.LocalTime nightTime = null;
        String rateName;
        boolean special = custom != null;
        if (special) {
            CustomRate c = custom;
            mode = c.mode();
            base = c.price();
            if (mode == RoomType.BillingMode.HOURLY) {
                if (c.hours() == null || c.hours() < 1) {
                    throw ApiException.badRequest("Indica las horas de la tarifa personalizada");
                }
                hoursIncluded = c.hours();
                rateName = "Personalizada · " + c.hours() + (c.hours() == 1 ? " hora" : " horas");
            } else {
                // La noche sale a la hora fija de la tarifa por noche del tipo (12:00 si no tiene).
                nightTime = type.getRates().stream()
                        .filter(r -> r.getMode() == RoomType.BillingMode.NIGHT && r.getCheckoutTime() != null)
                        .map(RoomRate::getCheckoutTime).findFirst().orElse(java.time.LocalTime.NOON);
                rateName = "Personalizada · Noche";
            }
        } else {
            RoomRate rate = type.getRates().stream()
                    .filter(r -> r.getId().equals(rateId) && r.isActive())
                    .findFirst()
                    .orElseThrow(() -> ApiException.badRequest("La tarifa no existe para esta habitación"));
            mode = rate.getMode();
            base = rate.getPrice();
            hoursIncluded = rate.getHours();
            nightTime = rate.getCheckoutTime();
            rateName = rate.label();
        }
        return new RateChoice(mode, base, hoursIncluded, nightTime, rateName, special);
    }
    /**
     * Guarda cargos hechos durante la estadía (productos y extras). Cada uno se paga en el momento
     * con su propia forma de pago (o en dos partes), por lo que no quedan pendientes al salir.
     */
    @Transactional
    public Stay addCharges(Long id, Charges req, AppUser user) {
        Stay s = active(id, user);
        List<ItemCharge> items = req.items() == null ? List.of() : req.items();
        List<ExtraCharge> extraList = req.extras() == null ? List.of() : req.extras();
        if (items.isEmpty() && extraList.isEmpty()) {
            throw ApiException.badRequest("No hay cargos para guardar");
        }
        BigDecimal cashTotal = BigDecimal.ZERO; // total cobrado en efectivo en esta operación (para el vuelto)
        for (ItemCharge it : items) {
            Sale sale = saleService.build(List.of(new SaleService.ItemReq(it.productId(), it.quantity())),
                    user, s.getId(), it.paymentMethod());
            Split split = Payments.check(it.split(), it.paymentMethod(), sale.getTotal());
            sale.setPaymentMethod2(split == null ? null : split.method());
            sale.setAmount2(split == null ? null : split.amount());
            sales.save(sale);
            s.setProductsAmount(s.getProductsAmount().add(sale.getTotal()));
            s.setPaidAmount(s.getPaidAmount().add(sale.getTotal()));
            cashTotal = cashTotal.add(Payments.cashPart(it.paymentMethod(), split, sale.getTotal()));
        }
        for (ExtraCharge ex : extraList) {
            cashTotal = cashTotal.add(chargeExtra(s, ex, user, null));
        }
        s.setTotalAmount(s.currentTotal());
        cashService.record(req.cash(), cashTotal, s.getId(), null, user);
        return stays.save(s);
    }

    /** Convierte una reserva en estadía. La estadía empieza a la hora reservada (o ahora, si llega antes). */
    @Transactional
    public Stay occupy(Long reservationId, Occupy req, AppUser user) {
        shifts.scope(user);
        Reservation r = reservations.active(reservationId);
        Room room = r.getRoom();
        if (room.getStatus() == Room.Status.OCCUPIED) {
            throw ApiException.conflict("La habitación " + room.getNumber() + " todavía está ocupada");
        }
        if (room.getStatus() == Room.Status.MAINTENANCE) {
            throw ApiException.conflict("La habitación está en mantenimiento");
        }
        if (!req.ignoreBlacklist() && !blacklist.findByDniAndActiveTrue(req.dni()).isEmpty()) {
            throw ApiException.conflict("El cliente está en la lista negra");
        }
        RateChoice rc = resolveRate(room.getRoomType(), req.rateId(), req.custom());
        if (req.parking() != null) {
            checkParkingSpace(req.parking(), null);
        }
        BigDecimal remaining = req.remaining().setScale(2, RoundingMode.HALF_UP);
        if (remaining.signum() > 0 && req.paymentMethod() == null) {
            throw ApiException.badRequest("Elige la forma de pago del restante");
        }
        Split split = remaining.signum() > 0 ? Payments.check(req.split(), req.paymentMethod(), remaining) : null;

        Instant now = Instant.now();
        Instant checkIn = r.getArrivalAt().isBefore(now) ? r.getArrivalAt() : now;
        Instant expected = rc.mode() == RoomType.BillingMode.NIGHT
                ? nextCheckout(checkIn, rc.nightTime(), shifts.zone())
                : checkIn.plus(Duration.ofHours(rc.hours()));

        Stay stay = new Stay();
        stay.setRoom(room);
        stay.setBillingMode(rc.mode());
        stay.setRateName(rc.name() + " · Reserva");
        stay.setSpecial(rc.special());
        stay.setDni(req.dni());
        stay.setCustomerName(req.customerName().trim());
        stay.setCheckIn(checkIn);
        stay.setExpectedCheckOut(expected);
        // Monto de la habitación = adelanto + restante (los escribe el trabajador)
        stay.setBaseAmount(r.getAdvanceAmount().add(remaining));
        stay.setAdvanceAmount(r.getAdvanceAmount());
        stay.setReservationId(r.getId());
        stay.setNotes(blankToNull(req.notes()) != null ? req.notes().trim() : r.getNotes());
        stay.setParking(req.parking());
        stay.setParkingNote(req.parking() == null ? null : blankToNull(req.parkingNote()));
        stay.setShift(shifts.shiftFor(user));
        stay.setCreatedBy(user.getId());
        stay.setPaidAmount(stay.getBaseAmount());
        stay.setTotalAmount(stay.currentTotal());

        room.setStatus(Room.Status.OCCUPIED);
        rooms.save(room);
        upsertCustomer(req.dni(), stay.getCustomerName());
        Stay saved = stays.save(stay);
        if (remaining.signum() > 0) {
            // El restante se cobra ahora (aunque la estadía empiece a la hora reservada)
            savePayment(saved.getId(), StayPayment.Concept.BALANCE, req.paymentMethod(), split, remaining, user);
            cashService.record(req.cash(), Payments.cashPart(req.paymentMethod(), split, remaining), saved.getId(), null, user);
        }
        reservations.markConverted(r, saved.getId());
        return saved;
    }

    /** Administrador: agrega un extra a cualquier estadía (también finalizada), con su fecha. */
    @Transactional
    public StayView adminAddExtra(Long id, AdminExtra req, AppUser admin) {
        Stay s = stays.findById(id).orElseThrow(() -> ApiException.notFound("Estadía no encontrada"));
        ExtraCharge ex = new ExtraCharge(req.itemId(), req.name(), req.minutes(), req.amount(), req.paymentMethod(), req.split(), req.category());
        chargeExtra(s, ex, admin, req.at());
        recalc(s);
        stays.save(s);
        StayExtra last = extras.findByStayIdOrderById(s.getId()).stream().reduce((a, b) -> b).orElseThrow();
        audit(s.getId(), null, "EXTRA", List.of("Extra agregado: " + last.getName() + " · S/ " + last.getAmount() + " · " + fmt(req.at())), admin);
        return view(s.getId(), admin);
    }

    /** Administrador: quita un extra de cualquier estadía. */
    @Transactional
    public StayView adminRemoveExtra(Long id, Long extraId, AppUser admin) {
        Stay s = stays.findById(id).orElseThrow(() -> ApiException.notFound("Estadía no encontrada"));
        StayExtra e = extras.findById(extraId).filter(x -> x.getStayId().equals(s.getId()))
                .orElseThrow(() -> ApiException.notFound("Extra no encontrado"));
        if (s.getStatus() == Stay.Status.ACTIVE) {
            s.setExpectedCheckOut(s.getExpectedCheckOut().minus(Duration.ofMinutes(e.getMinutes())));
        }
        String label = e.getKind() == StayExtra.Kind.OVERTIME ? "Exceso al salir" : Objects.toString(e.getName(), "Extra");
        extras.delete(e);
        extras.flush();
        recalc(s);
        stays.save(s);
        audit(s.getId(), null, "EXTRA", List.of("Extra quitado: " + label + " · S/ " + e.getAmount()), admin);
        return view(s.getId(), admin);
    }
    /** Registra un extra pagado en el momento (at = fecha distinta, solo el administrador). Devuelve lo cobrado en efectivo. */
    private BigDecimal chargeExtra(Stay s, ExtraCharge ex, AppUser user, Instant at) {

        ExtraItem.Category category;
        String name;
        BigDecimal amount;
        int minutes;
        Long itemId = null;
        if (ex.itemId() != null) {
            ExtraItem item = extraItems.findById(ex.itemId()).filter(ExtraItem::isActive)
                    .orElseThrow(() -> ApiException.badRequest("Ese extra ya no está disponible"));
            itemId = item.getId();
            category = item.getCategory();
            name = item.getName();
            amount = item.getPrice();
            minutes = item.getCategory() == ExtraItem.Category.HOURS ? item.getMinutes() : 0;
        } else {
            minutes = ex.minutes() == null ? 0 : Math.max(0, ex.minutes());
            amount = ex.amount() != null ? ex.amount() : pricing.extraFor(minutes);
            category = minutes > 0 ? ExtraItem.Category.HOURS
                    : ex.category() != null && ex.category() != ExtraItem.Category.HOURS ? ex.category() : ExtraItem.Category.INCIDENT;
            name = ex.name() != null && !ex.name().isBlank() ? ex.name().trim()
                    : minutes > 0 ? "Tiempo extra +" + minutes + " min" : null;
            if (name == null) {
                throw ApiException.badRequest("Indica el nombre del extra");
            }
        }
        if (amount.signum() < 0) {
            throw ApiException.badRequest("Monto inválido");
        }
        Split split = amount.signum() > 0 ? Payments.check(ex.split(), ex.paymentMethod(), amount) : null;
        s.setExtraAmount(s.getExtraAmount().add(amount));
        s.setExpectedCheckOut(s.getExpectedCheckOut().plus(Duration.ofMinutes(minutes)));
        s.setPaidAmount(s.getPaidAmount().add(amount));
        StayExtra e = newExtra(s.getId(), StayExtra.Kind.MANUAL, minutes, amount, ex.paymentMethod(), split, user);
        e.setItemId(itemId);
        e.setCategory(category);
        e.setName(name);
        if (at != null) e.setCreatedAt(at);
        extras.save(e);
        return Payments.cashPart(ex.paymentMethod(), split, amount);
    }

    /** Quita un extra cargado por error: devuelve el monto y, si sumaba tiempo, recorta la salida prevista. */
    @Transactional
    public Stay removeExtraTime(Long id, Long extraId, AppUser user) {
        Stay s = active(id, user);
        StayExtra e = extras.findById(extraId)
                .filter(x -> x.getStayId().equals(s.getId()) && x.getKind() == StayExtra.Kind.MANUAL)
                .orElseThrow(() -> ApiException.notFound("Extra no encontrado"));
        s.setExtraAmount(s.getExtraAmount().subtract(e.getAmount()).max(BigDecimal.ZERO));
        if (e.getPaymentMethod() != null) {
            s.setPaidAmount(s.getPaidAmount().subtract(e.getAmount()).max(BigDecimal.ZERO));
        }
        s.setExpectedCheckOut(s.getExpectedCheckOut().minus(Duration.ofMinutes(e.getMinutes())));
        s.setTotalAmount(s.currentTotal());
        extras.delete(e);
        return stays.save(s);
    }

    /** Quita un producto cargado a la habitación. */
    @Transactional
    public Stay removeItem(Long id, Long itemId, AppUser user) {
        Stay s = active(id, user);
        for (Sale sale : sales.findByStayId(s.getId())) {
            SaleItem item = sale.getItems().stream().filter(i -> i.getId().equals(itemId)).findFirst().orElse(null);
            if (item == null) {
                continue;
            }
            BigDecimal line = item.getUnitPrice().multiply(BigDecimal.valueOf(item.getQuantity()));
            sale.getItems().remove(item);
            if (sale.getItems().isEmpty()) {
                sales.delete(sale);
            } else {
                sale.setTotal(sale.getTotal().subtract(line));
                // Si estaba en dos partes y la segunda ya no entra en el nuevo total, queda en una sola forma de pago
                if (sale.getAmount2() != null && sale.getAmount2().compareTo(sale.getTotal()) >= 0) {
                    sale.setPaymentMethod2(null);
                    sale.setAmount2(null);
                }
                sales.save(sale);
            }
            s.setProductsAmount(s.getProductsAmount().subtract(line).max(BigDecimal.ZERO));
            if (sale.getPaymentMethod() != null) {
                s.setPaidAmount(s.getPaidAmount().subtract(line).max(BigDecimal.ZERO));
            }
            s.setTotalAmount(s.currentTotal());
            return stays.save(s);
        }
        throw ApiException.notFound("Producto no encontrado en esta habitación");
    }

    /** Cancela una estadía en curso. No cuenta como ingreso. La habitación pasa a limpieza y la cochera se libera. */
    @Transactional
    public Stay cancel(Long id, Cancel req, AppUser user) {
        Stay s = active(id, user);
        s.setStatus(Stay.Status.CANCELLED);
        s.setCancelReason(req.reason().trim());
        s.setCancelledAt(Instant.now());
        s.setCancelledBy(user.getId());
        if (s.getPaidAmount().signum() > 0) {
            if (req.refundMethod() == null) {
                throw ApiException.badRequest("Indica con qué se devuelve el dinero al cliente");
            }
            savePayment(s.getId(), StayPayment.Concept.REFUND, req.refundMethod(), null, s.getPaidAmount().negate(), user);
            s.setPaidAmount(BigDecimal.ZERO);
        }
        Room room = s.getRoom();
        room.setStatus(Room.Status.CLEANING);
        rooms.save(room);
        return stays.save(s);
    }

    /** Cambia a otra habitación libre. Solo durante los primeros 10 minutos desde el ingreso. */
    @Transactional
    public Stay changeRoom(Long id, ChangeRoom req, AppUser user) {
        Stay s = active(id, user);
        if (Instant.now().isAfter(s.getCheckIn().plus(CHANGE_ROOM_WINDOW))) {
            throw ApiException.conflict("Ya pasaron más de 10 minutos desde el ingreso: no se puede cambiar de habitación");
        }
        Room target = rooms.findById(req.roomId()).filter(Room::isActive)
                .orElseThrow(() -> ApiException.notFound("Habitación no encontrada"));
        Room old = s.getRoom();
        if (target.getId().equals(old.getId())) {
            throw ApiException.badRequest("Elige una habitación distinta");
        }
        if (target.getStatus() != Room.Status.AVAILABLE) {
            throw ApiException.conflict("La habitación elegida no está disponible");
        }
        RoomType newType = target.getRoomType();
        Promotion promo = promotionOf(s);
        // Con promoción, solo se puede pasar a habitaciones que la promoción cubre.
        if (promo != null && promo.getRoomTypeId() != null && !promo.getRoomTypeId().equals(newType.getId())) {
            throw ApiException.conflict("La promoción \"" + promo.getName() + "\" no aplica a esa habitación");
        }

        if (req.rateId() != null) {
            RoomRate rate = newType.getRates().stream()
                    .filter(r -> r.getId().equals(req.rateId()) && r.isActive())
                    .findFirst()
                    .orElseThrow(() -> ApiException.badRequest("La tarifa no existe para la nueva habitación"));
            boolean night = rate.getMode() == RoomType.BillingMode.NIGHT;
            // Los extras de horas ya registrados se conservan sobre la nueva salida prevista.
            long manualMinutes = extras.findByStayIdOrderById(s.getId()).stream()
                    .filter(x -> x.getKind() == StayExtra.Kind.MANUAL).mapToLong(StayExtra::getMinutes).sum();
            Instant baseExpected = night
                    ? nextCheckout(s.getCheckIn(), rate.getCheckoutTime(), shifts.zone())
                    : s.getCheckIn().plus(Duration.ofHours(rate.getHours()));
            s.setBaseAmount(rate.getPrice().setScale(2, RoundingMode.HALF_UP));
            s.setBillingMode(rate.getMode());
            s.setRateName(rate.label());
            s.setSpecial(false);
            s.setExpectedCheckOut(baseExpected.plus(Duration.ofMinutes(manualMinutes)));
        }
        if (promo != null) {
            s.setDiscountAmount(discountFor(promo, s.getBaseAmount()));
        }
        s.setTotalAmount(s.currentTotal());

        // La diferencia se cobra (o se devuelve) en este momento, con la forma de pago elegida.
        BigDecimal diff = s.currentTotal().subtract(s.getPaidAmount());
        if (diff.signum() != 0) {
            if (req.paymentMethod() == null) {
                throw ApiException.badRequest(diff.signum() > 0
                        ? "Elige la forma de pago del monto restante"
                        : "Elige la forma de pago de la devolución");
            }
            Split split = diff.signum() > 0 ? Payments.check(req.split(), req.paymentMethod(), diff) : null;
            savePayment(s.getId(), StayPayment.Concept.ROOM_CHANGE, req.paymentMethod(), split, diff, user);
            s.setPaidAmount(s.getPaidAmount().add(diff));
            if (diff.signum() > 0) {
                cashService.record(req.cash(), Payments.cashPart(req.paymentMethod(), split, diff), s.getId(), null, user);
            }
        }

        old.setStatus(Room.Status.CLEANING);
        target.setStatus(Room.Status.OCCUPIED);
        rooms.save(old);
        rooms.save(target);
        s.setPreviousRoom(old.getNumber());
        s.setRoom(target);
        return stays.save(s);
    }

    @Transactional
    public Stay checkout(Long id, Checkout req, AppUser user) {
        Stay s = active(id, user);
        Instant out = Instant.now(); // hora del servidor, no del dispositivo
        BigDecimal overtime = req.extraAmount() != null
                ? req.extraAmount()
                : pricing.extraFor(overMinutes(s, out));
        if (overtime.signum() < 0) {
            throw ApiException.badRequest("Monto extra inválido");
        }
        long overMin = overMinutes(s, out);
        s.setExtraAmount(s.getExtraAmount().add(overtime));
        if (overtime.signum() > 0) {
            StayExtra e = newExtra(s.getId(), StayExtra.Kind.OVERTIME, (int) overMin, overtime, req.paymentMethod(), null, user);
            e.setName("Exceso al salir");
            extras.save(e);
        }
        boolean somethingDue = s.amountDue().signum() > 0;
        if (somethingDue && req.paymentMethod() == null) {
            throw ApiException.badRequest("Selecciona la forma de pago del monto pendiente");
        }
        PaymentMethod method = somethingDue ? req.paymentMethod() : null;
        if (somethingDue) {
            BigDecimal due = s.amountDue();
            Split split = Payments.check(req.split(), method, due);
            savePayment(s.getId(), StayPayment.Concept.CHECKOUT, method, split, due, user);
            cashService.record(req.cash(), Payments.cashPart(method, split, due), s.getId(), null, user);
        }
        s.setCheckOut(out);
        s.setStatus(Stay.Status.CLOSED);
        s.setPaymentMethod(method);
        s.setClosedBy(user.getId());
        s.setPaidAmount(s.currentTotal());
        s.setTotalAmount(s.currentTotal());

        Room room = s.getRoom();
        room.setStatus(Room.Status.CLEANING);
        rooms.save(room);
        return stays.save(s);
    }

    // ---------- Edición del administrador (corrige fechas, montos y formas de pago; queda en el historial) ----------

    private static final DateTimeFormatter EDIT_FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    @Transactional
    public StayView editStay(Long id, EditStay req, AppUser admin) {
        Stay s = stays.findById(id).orElseThrow(() -> ApiException.notFound("Estadía no encontrada"));
        List<String> ch = new ArrayList<>();
        if (req.dni() != null && !req.dni().equals(s.getDni())) {
            ch.add("DNI: " + s.getDni() + " → " + req.dni());
            s.setDni(req.dni());
        }
        if (!req.customerName().trim().equals(s.getCustomerName())) {
            ch.add("Cliente: " + s.getCustomerName() + " → " + req.customerName().trim());
            s.setCustomerName(req.customerName().trim());
        }
        if (!req.checkIn().equals(s.getCheckIn())) {
            // La salida prevista se mueve igual que el ingreso (se conserva la duración contratada)
            Duration delta = Duration.between(s.getCheckIn(), req.checkIn());
            ch.add("Ingreso: " + fmt(s.getCheckIn()) + " → " + fmt(req.checkIn()));
            s.setCheckIn(req.checkIn());
            s.setExpectedCheckOut(s.getExpectedCheckOut().plus(delta));
        }
        if (s.getStatus() == Stay.Status.CLOSED && req.checkOut() != null && !req.checkOut().equals(s.getCheckOut())) {
            if (req.checkOut().isBefore(s.getCheckIn())) {
                throw ApiException.badRequest("La salida no puede ser anterior al ingreso");
            }
            ch.add("Salida: " + fmt(s.getCheckOut()) + " → " + fmt(req.checkOut()));
            Instant newOut = req.checkOut();
            s.setCheckOut(newOut);
            // El cobro al salir y el exceso se mueven a la nueva hora de salida
            payments.findByStayIdOrderById(s.getId()).stream()
                    .filter(p -> p.getConcept() == StayPayment.Concept.CHECKOUT)
                    .forEach(p -> { p.setCreatedAt(newOut); payments.save(p); });
            extras.findByStayIdOrderById(s.getId()).stream()
                    .filter(e -> e.getKind() == StayExtra.Kind.OVERTIME)
                    .forEach(e -> { e.setCreatedAt(newOut); extras.save(e); });
        }
        BigDecimal base = req.baseAmount().setScale(2, RoundingMode.HALF_UP);
        if (base.compareTo(s.getBaseAmount()) != 0) {
            ch.add("Monto de habitación: S/ " + s.getBaseAmount() + " → S/ " + base);
            s.setBaseAmount(base);
            Promotion promo = promotionOf(s);
            s.setDiscountAmount(promo != null ? discountFor(promo, base) : s.getDiscountAmount().min(base));
        }
        PaymentMethod method = req.entryPaymentMethod() != null ? req.entryPaymentMethod() : s.getEntryPaymentMethod();
        BigDecimal net = s.getBaseAmount().subtract(s.getDiscountAmount());
        Split split = method == null || net.signum() <= 0 ? null : Payments.check(req.entrySplit(), method, net);
        String before = payLabel(s.getEntryPaymentMethod(), s.getEntryPaymentMethod2(), s.getEntryAmount2());
        String after = payLabel(method, split == null ? null : split.method(), split == null ? null : split.amount());
        if (!before.equals(after)) {
            ch.add("Pago del ingreso: " + before + " → " + after);
        }
        s.setEntryPaymentMethod(method);
        s.setEntryPaymentMethod2(split == null ? null : split.method());
        s.setEntryAmount2(split == null ? null : split.amount());
        if (method != null) {
            // Si vino de una reserva, el adelanto ya se cobró aparte
            s.setEntryPaidAmount(net.subtract(s.getAdvanceAmount()).max(BigDecimal.ZERO));
        }
        if (!Objects.equals(blankToNull(req.notes()), blankToNull(s.getNotes()))) {
            ch.add("Notas: " + Objects.toString(s.getNotes(), "—") + " → " + Objects.toString(blankToNull(req.notes()), "—"));
            s.setNotes(blankToNull(req.notes()));
        }
        if (req.parking() != s.getParking() || !Objects.equals(blankToNull(req.parkingNote()), s.getParkingNote())) {
            if (req.parking() != null && s.getStatus() == Stay.Status.ACTIVE && req.parking() != s.getParking()) {
                checkParkingSpace(req.parking(), s.getId());
            }
            ch.add("Cochera: " + parkingLabel(s.getParking(), s.getParkingNote()) + " → " + parkingLabel(req.parking(), blankToNull(req.parkingNote())));
            s.setParking(req.parking());
            s.setParkingNote(req.parking() == null ? null : blankToNull(req.parkingNote()));
        }
        recalc(s);
        stays.save(s);
        audit(s.getId(), null, "ESTADIA", ch, admin);
        return view(s.getId(), admin);
    }

    /** Edita un cobro de productos (de una estadía o venta suelta): fecha y forma de pago. */
    @Transactional
    public Sale editSale(Long stayId, Long saleId, EditCharge req, AppUser admin) {
        Sale sale = sales.findById(saleId).filter(x -> Objects.equals(x.getStayId(), stayId))
                .orElseThrow(() -> ApiException.notFound("Venta no encontrada"));
        List<String> ch = new ArrayList<>();
        if (!req.at().equals(sale.getCreatedAt())) {
            ch.add("Fecha: " + fmt(sale.getCreatedAt()) + " → " + fmt(req.at()));
            sale.setCreatedAt(req.at());
        }
        PaymentMethod method = req.paymentMethod() != null ? req.paymentMethod() : sale.getPaymentMethod();
        Split split = Payments.check(req.split(), method, sale.getTotal());
        String before = payLabel(sale.getPaymentMethod(), sale.getPaymentMethod2(), sale.getAmount2());
        String after = payLabel(method, split == null ? null : split.method(), split == null ? null : split.amount());
        if (!before.equals(after)) ch.add("Forma de pago: " + before + " → " + after);
        sale.setPaymentMethod(method);
        sale.setPaymentMethod2(split == null ? null : split.method());
        sale.setAmount2(split == null ? null : split.amount());
        sales.save(sale);
        if (stayId != null) {
            stays.findById(stayId).ifPresent(s -> { recalc(s); stays.save(s); });
        }
        audit(stayId, saleId, "PRODUCTOS", ch, admin);
        return sale;
    }

    /** Edita un extra: fecha, monto y forma de pago. */
    @Transactional
    public StayView editExtra(Long stayId, Long extraId, EditCharge req, AppUser admin) {
        Stay s = stays.findById(stayId).orElseThrow(() -> ApiException.notFound("Estadía no encontrada"));
        StayExtra e = extras.findById(extraId).filter(x -> x.getStayId().equals(stayId))
                .orElseThrow(() -> ApiException.notFound("Extra no encontrado"));
        List<String> ch = new ArrayList<>();
        String label = e.getName() != null ? e.getName() : "Extra";
        if (!req.at().equals(e.getCreatedAt())) {
            ch.add(label + " · fecha: " + fmt(e.getCreatedAt()) + " → " + fmt(req.at()));
            e.setCreatedAt(req.at());
        }
        if (req.amount() != null && req.amount().compareTo(e.getAmount()) != 0) {
            ch.add(label + " · monto: S/ " + e.getAmount() + " → S/ " + req.amount());
            e.setAmount(req.amount().setScale(2, RoundingMode.HALF_UP));
        }
        if (e.getKind() == StayExtra.Kind.MANUAL) {
            PaymentMethod method = req.paymentMethod() != null ? req.paymentMethod() : e.getPaymentMethod();
            Split split = e.getAmount().signum() > 0 ? Payments.check(req.split(), method, e.getAmount()) : null;
            String before = payLabel(e.getPaymentMethod(), e.getPaymentMethod2(), e.getAmount2());
            String after = payLabel(method, split == null ? null : split.method(), split == null ? null : split.amount());
            if (!before.equals(after)) ch.add(label + " · forma de pago: " + before + " → " + after);
            e.setPaymentMethod(method);
            e.setPaymentMethod2(split == null ? null : split.method());
            e.setAmount2(split == null ? null : split.amount());
        }
        extras.save(e);
        recalc(s);
        stays.save(s);
        audit(stayId, null, "EXTRA", ch, admin);
        return view(stayId, admin);
    }

    /** Edita un pago (cambio de habitación, cobro al salir o devolución): fecha, monto y forma de pago. */
    @Transactional
    public StayView editPayment(Long stayId, Long paymentId, EditCharge req, AppUser admin) {
        Stay s = stays.findById(stayId).orElseThrow(() -> ApiException.notFound("Estadía no encontrada"));
        StayPayment p = payments.findById(paymentId).filter(x -> x.getStayId().equals(stayId))
                .orElseThrow(() -> ApiException.notFound("Pago no encontrado"));
        List<String> ch = new ArrayList<>();
        String label = switch (p.getConcept()) {
            case ROOM_CHANGE -> "Cambio de habitación";
            case CHECKOUT -> "Cobro al salir";
            case REFUND -> "Devolución";
            case BALANCE -> "Restante de la reserva";
        };
        if (!req.at().equals(p.getCreatedAt())) {
            ch.add(label + " · fecha: " + fmt(p.getCreatedAt()) + " → " + fmt(req.at()));
            p.setCreatedAt(req.at());
        }
        if (req.amount() != null) {
            // Las devoluciones se guardan en negativo; el administrador escribe el monto en positivo
            BigDecimal amount = req.amount().setScale(2, RoundingMode.HALF_UP);
            if (p.getAmount().signum() < 0) amount = amount.negate();
            if (amount.compareTo(p.getAmount()) != 0) {
                ch.add(label + " · monto: S/ " + p.getAmount().abs() + " → S/ " + amount.abs());
                p.setAmount(amount);
            }
        }
        PaymentMethod method = req.paymentMethod() != null ? req.paymentMethod() : p.getPaymentMethod();
        Split split = p.getAmount().signum() > 0 ? Payments.check(req.split(), method, p.getAmount()) : null;
        String before = payLabel(p.getPaymentMethod(), p.getPaymentMethod2(), p.getAmount2());
        String after = payLabel(method, split == null ? null : split.method(), split == null ? null : split.amount());
        if (!before.equals(after)) ch.add(label + " · forma de pago: " + before + " → " + after);
        p.setPaymentMethod(method);
        p.setPaymentMethod2(split == null ? null : split.method());
        p.setAmount2(split == null ? null : split.amount());
        payments.save(p);
        recalc(s);
        stays.save(s);
        audit(stayId, null, "PAGO", ch, admin);
        return view(stayId, admin);
    }

    /** Recalcula los totales de la estadía a partir de sus cobros (tras una edición del administrador). */
    private void recalc(Stay s) {
        List<Sale> saleList = sales.findByStayId(s.getId());
        List<StayExtra> extraList = extras.findByStayIdOrderById(s.getId());
        List<StayPayment> payList = payments.findByStayIdOrderById(s.getId());
        s.setProductsAmount(saleList.stream().map(Sale::getTotal).reduce(BigDecimal.ZERO, BigDecimal::add));
        s.setExtraAmount(extraList.stream().map(StayExtra::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add));
        BigDecimal paid = s.paidAtEntry()
                .add(saleList.stream().filter(x -> x.getPaymentMethod() != null).map(Sale::getTotal).reduce(BigDecimal.ZERO, BigDecimal::add))
                .add(extraList.stream().filter(x -> x.getKind() == StayExtra.Kind.MANUAL && x.getPaymentMethod() != null)
                        .map(StayExtra::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add))
                .add(payList.stream().map(StayPayment::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add));
        s.setPaidAmount(paid);
        s.setTotalAmount(s.currentTotal());
    }

    private void audit(Long stayId, Long saleId, String entity, List<String> changes, AppUser admin) {
        if (changes.isEmpty()) return;
        RecordEdit r = new RecordEdit();
        r.setStayId(stayId);
        r.setSaleId(saleId);
        r.setEntity(entity);
        r.setUserId(admin.getId());
        r.setChanges(String.join("\n", changes));
        edits.save(r);
    }

    private String fmt(Instant t) {
        return t == null ? "—" : t.atZone(shifts.zone()).format(EDIT_FMT);
    }

    private static String payLabel(PaymentMethod m, PaymentMethod m2, BigDecimal a2) {
        if (m == null) return "—";
        return m2 == null ? m.name() : m.name() + " + " + m2.name() + " S/ " + a2;
    }

    private static String parkingLabel(Stay.Parking p, String note) {
        if (p == null) return "no";
        return (p == Stay.Parking.CAR ? "carro" : "moto") + (note == null ? "" : " (" + note + ")");
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    /** Completa los nombres de quien registró, cobró la salida y canceló. */
    private List<Stay> withNames(List<Stay> list, Map<Long, String> known) {
        Map<Long, String> names = new HashMap<>(known);
        Set<Long> missing = new HashSet<>();
        for (Stay s : list) {
            for (Long id : new Long[]{s.getCreatedBy(), s.getClosedBy(), s.getCancelledBy()}) {
                if (id != null && !names.containsKey(id)) missing.add(id);
            }
        }
        users.findAllById(missing).forEach(u -> names.put(u.getId(), u.getName()));
        for (Stay s : list) {
            s.setCreatedByName(s.getCreatedBy() == null ? null : names.get(s.getCreatedBy()));
            s.setClosedByName(s.getClosedBy() == null ? null : names.get(s.getClosedBy()));
            s.setCancelledByName(s.getCancelledBy() == null ? null : names.get(s.getCancelledBy()));
        }
        return list;
    }

    /** Registrado, cerrado o cancelado por este usuario. */
    private static boolean isMine(Stay s, AppUser user) {
        Long id = user.getId();
        return id.equals(s.getCreatedBy()) || id.equals(s.getClosedBy()) || id.equals(s.getCancelledBy());
    }

    private void savePayment(Long stayId, StayPayment.Concept concept, PaymentMethod method, Split split, BigDecimal amount, AppUser user) {
        StayPayment p = new StayPayment();
        p.setStayId(stayId);
        p.setConcept(concept);
        p.setPaymentMethod(method);
        p.setPaymentMethod2(split == null ? null : split.method());
        p.setAmount2(split == null ? null : split.amount());
        p.setAmount(amount);
        p.setCreatedBy(user.getId());
        payments.save(p);
    }

    private StayExtra newExtra(Long stayId, StayExtra.Kind kind, int minutes, BigDecimal amount,
                               PaymentMethod method, Split split, AppUser user) {
        StayExtra e = new StayExtra();
        e.setStayId(stayId);
        e.setKind(kind);
        e.setMinutes(minutes);
        e.setAmount(amount);
        e.setPaymentMethod(method);
        e.setPaymentMethod2(split == null ? null : split.method());
        e.setAmount2(split == null ? null : split.amount());
        e.setCreatedBy(user.getId());
        return e;
    }

    // ---------- helpers ----------

    /** Próxima ocurrencia de la hora de salida fija después del ingreso (p. ej. 12:00). */
    static Instant nextCheckout(Instant checkIn, java.time.LocalTime at, java.time.ZoneId zone) {
        java.time.ZonedDateTime local = checkIn.atZone(zone);
        java.time.ZonedDateTime candidate = local.with(at);
        if (!candidate.isAfter(local)) {
            candidate = local.plusDays(1).with(at);
        }
        return candidate.toInstant();
    }

    private long overMinutes(Stay s, Instant when) {
        if (!when.isAfter(s.getExpectedCheckOut())) {
            return 0;
        }
        return Duration.between(s.getExpectedCheckOut(), when).toMinutes();
    }

    private void applyPromotion(Stay stay, Long promotionId, RoomType type) {
        if (promotionId == null) {
            return;
        }
        Promotion p = promotions.findById(promotionId).filter(Promotion::isActive)
                .orElseThrow(() -> ApiException.badRequest("Promoción no válida"));
        LocalDate today = LocalDate.now(shifts.zone());
        boolean inDates = (p.getValidFrom() == null || !today.isBefore(p.getValidFrom()))
                && (p.getValidTo() == null || !today.isAfter(p.getValidTo()));
        boolean forType = p.getRoomTypeId() == null || p.getRoomTypeId().equals(type.getId());
        if (!inDates || !forType) {
            throw ApiException.badRequest("La promoción no aplica a esta habitación o fecha");
        }
        stay.setDiscountAmount(discountFor(p, stay.getBaseAmount()));
        stay.setPromotionName(p.getName());
        stay.setPromotionId(p.getId());
    }

    /** Descuento de una promoción sobre un monto (porcentaje o monto fijo, sin pasar del monto). */
    static BigDecimal discountFor(Promotion p, BigDecimal base) {
        BigDecimal discount = p.getDiscountType() == Promotion.DiscountType.PERCENT
                ? base.multiply(p.getDiscountValue()).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP)
                : p.getDiscountValue();
        return discount.min(base);
    }

    /** Promoción aplicada a la estadía (por id; en estadías antiguas, por nombre). */
    private Promotion promotionOf(Stay s) {
        if (s.getPromotionId() != null) {
            return promotions.findById(s.getPromotionId()).orElse(null);
        }
        if (s.getPromotionName() != null) {
            return promotions.findAllByOrderByName().stream()
                    .filter(p -> p.getName().equals(s.getPromotionName())).findFirst().orElse(null);
        }
        return null;
    }

    private void upsertCustomer(String dni, String name) {
        if (customers.findByDni(dni).isEmpty()) {
            Customer c = new Customer();
            c.setDni(dni);
            c.setFullName(name);
            customers.save(c);
        }
    }

    private Stay active(Long id, AppUser user) {
        Stay s = visible(id, user);
        if (s.getStatus() != Stay.Status.ACTIVE) {
            throw ApiException.conflict("La estadía ya fue cerrada");
        }
        return s;
    }

    /** Un trabajador solo accede a estadías activas o de su turno actual. */
    private Stay visible(Long id, AppUser user) {
        Stay s = stays.findById(id).orElseThrow(() -> ApiException.notFound("Estadía no encontrada"));
        ShiftService.Window w = shifts.scope(user);
        if (w != null && s.getStatus() != Stay.Status.ACTIVE
                && (!isMine(s, user) || (!w.contains(s.getCheckIn()) && !w.contains(s.getCheckOut()) && !w.contains(s.getCancelledAt())))) {
            throw ApiException.forbidden("Este registro pertenece a otro turno");
        }
        return s;
    }
}
