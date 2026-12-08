package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.domain.AppUser;
import com.hostaldeluxe.api.domain.CashChange;
import com.hostaldeluxe.api.domain.PaymentMethod;
import com.hostaldeluxe.api.repo.CashChangeRepository;
import com.hostaldeluxe.api.web.ApiException;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;

@Service
public class CashService {
    private final CashChangeRepository repo;

    public CashService(CashChangeRepository repo) {
        this.repo = repo;
    }

    /**
     * Registra el vuelto de un pago en efectivo. Si no se informa lo recibido, se asume pago exacto.
     * cashAmount es el total cobrado en efectivo en la operación.
     */
    public void record(CashInfo info, BigDecimal cashAmount, Long stayId, Long saleId, AppUser user) {
        record(info, cashAmount, stayId, saleId, null, user);
    }

    public void record(CashInfo info, BigDecimal cashAmount, Long stayId, Long saleId, Long reservationId, AppUser user) {
        if (info == null) {
            return;
        }
        if (cashAmount == null || cashAmount.signum() <= 0) {
            throw ApiException.badRequest("El vuelto solo aplica cuando se cobra en efectivo");
        }
        BigDecimal change = info.received().subtract(cashAmount);
        if (change.signum() < 0) {
            throw ApiException.badRequest("El efectivo recibido es menor al monto a cobrar");
        }
        if (change.signum() == 0) {
            return;
        }
        PaymentMethod m = info.changeMethod();
        if (m != PaymentMethod.CASH && m != PaymentMethod.YAPE) {
            throw ApiException.badRequest("Indica si el vuelto se entrega en efectivo o por Yape");
        }
        CashChange c = new CashChange();
        c.setStayId(stayId);
        c.setSaleId(saleId);
        c.setReservationId(reservationId);
        c.setCashAmount(cashAmount);
        c.setReceived(info.received());
        c.setChangeAmount(change);
        c.setChangeMethod(m);
        c.setCreatedBy(user.getId());
        repo.save(c);
    }
}