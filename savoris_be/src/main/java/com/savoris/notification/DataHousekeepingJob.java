package com.savoris.notification;

import com.savoris.repository.IdempotencyRecordRepository;
import com.savoris.repository.PushSubscriptionRepository;
import com.savoris.repository.RefreshTokenRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

/**
 * Periodic TTL housekeeping for ephemeral security/replay/notification tables:
 * - refresh_tokens: purge expired tokens and tokens revoked older than the retention window
 * - idempotency_records: purge replay payloads older than the retention window
 * - push_subscriptions: purge any residual browser push endpoints for terminal orders
 * Never touches financial/audit ledgers (audit_logs, sepay_webhook_events).
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class DataHousekeepingJob {

    public record SweepResult(int tokensDeleted, int idempotencyDeleted, int pushSubscriptionsDeleted) {}

    private final RefreshTokenRepository refreshTokenRepository;
    private final IdempotencyRecordRepository idempotencyRecordRepository;
    private final PushSubscriptionRepository pushSubscriptionRepository;

    @Value("${savoris.housekeeping.revoked-token-retention-days:7}")
    private int revokedTokenRetentionDays;

    @Value("${savoris.housekeeping.idempotency-retention-days:7}")
    private int idempotencyRetentionDays;

    @Value("${savoris.housekeeping.terminal-push-retention-hours:24}")
    private int terminalPushRetentionHours;

    @Scheduled(
        fixedDelayString = "${savoris.housekeeping.interval-ms:21600000}",
        initialDelayString = "${savoris.housekeeping.initial-delay-ms:120000}"
    )
    public void scheduledSweep() {
        sweep();
    }

    public SweepResult sweep() {
        return sweepAt(LocalDateTime.now());
    }

    @Transactional
    public SweepResult sweepAt(LocalDateTime now) {
        LocalDateTime revokedCutoff = now.minusDays(Math.max(1, revokedTokenRetentionDays));
        LocalDateTime idempotencyCutoff = now.minusDays(Math.max(1, idempotencyRetentionDays));
        LocalDateTime pushCutoff = now.minusHours(Math.max(1, terminalPushRetentionHours));

        int tokens = refreshTokenRepository.deleteExpiredOrRevokedBefore(now, revokedCutoff);
        int idempotency = idempotencyRecordRepository.deleteCreatedBefore(idempotencyCutoff);
        int pushes = pushSubscriptionRepository.deleteForTerminalOrdersBefore(pushCutoff);

        if (tokens > 0 || idempotency > 0 || pushes > 0) {
            log.info("Data housekeeping sweep: deleted {} refresh_tokens, {} idempotency_records, {} push_subscriptions",
                tokens, idempotency, pushes);
        }
        return new SweepResult(tokens, idempotency, pushes);
    }
}
