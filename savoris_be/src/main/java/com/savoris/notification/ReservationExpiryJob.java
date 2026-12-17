package com.savoris.notification;

import com.savoris.service.ReservationService;
import com.savoris.service.WaitlistService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Once a minute: no booking holds seats forever. Unconfirmed requests past their hold become EXPIRED; confirmed
 * bookings whose guests have not arrived after the branch's grace period become NO_SHOW. Both are recorded in the
 * booking history as done by the system. Stale walk-in waitlist entries idle past the configured threshold also expire.
 */
@Component
@RequiredArgsConstructor
public class ReservationExpiryJob {

    private final ReservationService reservationService;
    private final WaitlistService waitlistService;

    @Value("${savoris.waitlist.expire-minutes:240}")
    private int waitlistExpireMinutes;

    @Scheduled(fixedDelay = 60_000, initialDelay = 60_000)
    public void sweep() {
        reservationService.expireStale();
        waitlistService.expireStale(waitlistExpireMinutes);
    }
}
