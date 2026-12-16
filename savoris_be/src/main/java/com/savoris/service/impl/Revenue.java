package com.savoris.service.impl;

import com.savoris.constant.PaymentStatus;
import com.savoris.entity.BranchEntity;
import com.savoris.entity.OrderEntity;
import com.savoris.entity.PaymentEntity;
import com.savoris.repository.BranchRepository;
import com.savoris.repository.PaymentRepository;
import com.savoris.service.SettingService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The one way revenue is counted, shared by the overview and the reports:
 * - only paid bills; a bill counts on the business day it was paid, a refund on the business day it was made;
 * - a business day starts at the branch's day cut-off (Asia/Ho_Chi_Minh, the server's zone), 00:00 by default;
 * - amounts include VAT: gross = dishes + VAT before any discount, discount = gross - what was paid,
 *   net = gross - discount - refunds.
 */
@Component
@RequiredArgsConstructor
public class Revenue {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private final PaymentRepository paymentRepository;
    private final BranchRepository branchRepository;
    private final SettingService settingService;
    private final com.savoris.repository.RefundRepository refundRepository;

    /** A paid bill on a business day */
    public record Sale(BranchEntity branch, LocalDate day, LocalDateTime paidAt, PaymentEntity payment, OrderEntity order,
                       BigDecimal gross, BigDecimal discount, BigDecimal paid) {
    }

    /** Money given back, on the business day of the refund */
    public record Refund(BranchEntity branch, LocalDate day, LocalDateTime refundedAt, PaymentEntity payment, OrderEntity order,
                         BigDecimal amount) {
    }

    public static LocalDate businessDay(LocalDateTime at, BranchEntity branch) {
        LocalTime cutoff = branch != null && branch.getDayCutoff() != null ? branch.getDayCutoff() : LocalTime.MIDNIGHT;
        return at.minusHours(cutoff.getHour()).minusMinutes(cutoff.getMinute()).toLocalDate();
    }

    public static LocalDate today(BranchEntity branch) {
        return businessDay(LocalDateTime.now(), branch);
    }

    /** Bills paid on business days from..to (inclusive); branchId null = whole chain */
    public List<Sale> sales(Integer branchId, LocalDate from, LocalDate to) {
        Map<Integer, BranchEntity> branches = branches();
        BigDecimal defaultVat = settingService.getVatPercent();
        // A cut-off moves a business day at most one calendar day forward
        return paymentRepository.findWithOrdersPaidBetween(branchId, from.atStartOfDay(), to.plusDays(2).atStartOfDay())
            .stream()
            .map(row -> {
                PaymentEntity p = (PaymentEntity) row[0];
                OrderEntity o = (OrderEntity) row[1];
                BranchEntity b = branches.get(o.getBranchId());
                LocalDate day = businessDay(p.getPaidAt(), b);
                BigDecimal gross = grossOf(o, defaultVat).max(p.getAmount());
                return new Sale(b, day, p.getPaidAt(), p, o, gross, gross.subtract(p.getAmount()), p.getAmount());
            })
            .filter(s -> !s.day().isBefore(from) && !s.day().isAfter(to))
            .filter(s -> s.payment().getStatus() == PaymentStatus.PAID || s.payment().getStatus() == PaymentStatus.REFUNDED)
            .toList();
    }

    /**
     * Money given back on business days from..to (inclusive), counted on the day it was given back. Each refund
     * record counts with its own amount (partial refunds); payments marked refunded before refund records existed
     * count with their full amount.
     */
    public List<Refund> refunds(Integer branchId, LocalDate from, LocalDate to) {
        Map<Integer, BranchEntity> branches = branches();
        java.time.LocalDateTime start = from.atStartOfDay();
        java.time.LocalDateTime end = to.plusDays(2).atStartOfDay();
        List<Object[]> records = refundRepository.findRefundedBetween(branchId, start, end);
        Map<Integer, PaymentEntity> payments = paymentRepository.findAllById(records.stream()
                .map(r -> ((com.savoris.entity.RefundEntity) r[0]).getPaymentId()).distinct().toList())
            .stream().collect(Collectors.toMap(PaymentEntity::getId, Function.identity()));
        java.util.stream.Stream<Refund> recorded = records.stream().map(row -> {
            com.savoris.entity.RefundEntity r = (com.savoris.entity.RefundEntity) row[0];
            OrderEntity o = (OrderEntity) row[1];
            BranchEntity b = branches.get(o.getBranchId());
            return new Refund(b, businessDay(r.getRefundedAt(), b), r.getRefundedAt(), payments.get(r.getPaymentId()), o, r.getAmount());
        });
        java.util.stream.Stream<Refund> legacy = paymentRepository.findWithOrdersRefundedBetween(branchId, start, end).stream()
            .filter(row -> refundRepository.findByPaymentIdOrderByIdAsc(((PaymentEntity) row[0]).getId()).isEmpty())
            .map(row -> {
                PaymentEntity p = (PaymentEntity) row[0];
                OrderEntity o = (OrderEntity) row[1];
                BranchEntity b = branches.get(o.getBranchId());
                return new Refund(b, businessDay(p.getRefundedAt(), b), p.getRefundedAt(), p, o, p.getAmount());
            });
        return java.util.stream.Stream.concat(recorded, legacy)
            .filter(r -> !r.day().isBefore(from) && !r.day().isAfter(to))
            .toList();
    }

    public Map<Integer, BranchEntity> branches() {
        return branchRepository.findAll().stream().collect(Collectors.toMap(BranchEntity::getId, Function.identity()));
    }

    // Dishes + service charge + VAT at the rates the bill was charged, before promotion, points and manual discount
    private static BigDecimal grossOf(OrderEntity o, BigDecimal defaultVat) {
        BigDecimal subtotal = nz(o.getSubtotal());
        BigDecimal scRate = nz(o.getServiceChargePercent()).divide(HUNDRED, 6, RoundingMode.HALF_UP);
        BigDecimal baseWithSc = subtotal.multiply(BigDecimal.ONE.add(scRate));
        BigDecimal vat = nz(o.getVatAmount());
        BigDecimal taxedBase = nz(o.getTotalAmount()).subtract(vat);
        BigDecimal rate = taxedBase.signum() > 0
            ? vat.divide(taxedBase, 6, RoundingMode.HALF_UP)
            : defaultVat.divide(HUNDRED, 6, RoundingMode.HALF_UP);
        return baseWithSc.multiply(BigDecimal.ONE.add(rate)).setScale(0, RoundingMode.HALF_UP);
    }

    private static BigDecimal nz(BigDecimal v) {
        return v != null ? v : BigDecimal.ZERO;
    }
}
