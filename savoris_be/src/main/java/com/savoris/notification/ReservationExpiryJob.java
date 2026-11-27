package com.savoris.notification;

import com.savoris.service.ReservationService;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Once a minute: no booking holds seats forever. Unconfirmed requests past their hold become EXPIRED; confirmed
 * bookings whose guests have not arrived after the branch's grace period become NO_SHOW. Both are recorded in the
 * booking history as done by the system.
 */
@Component
@RequiredArgsConstructor
public class ReservationExpiryJob {

    private final ReservationService reservationService;

    @Scheduled(fixedDelay = 60_000, initialDelay = 60_000)
    public void sweep() {
        reservationService.expireStale();
    }
}
