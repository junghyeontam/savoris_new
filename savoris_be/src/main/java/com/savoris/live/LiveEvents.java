package com.savoris.live;

import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Server-sent events: an open staff screen subscribes to a topic and is told the moment its data changes,
 * so it reloads right away instead of polling. Events carry no data, only "something changed here".
 * Kept in memory, so every screen must be connected to the same backend instance.
 */
@Slf4j
@Component
public class LiveEvents {

    public static final String QUEUE_UPDATED = "queue-updated";
    public static final String RESERVATIONS_UPDATED = "reservations-updated";
    public static final String APPROVALS_UPDATED = "approvals-updated";
    // Something on the floor of a branch changed: orders, dishes, tables or approvals
    public static final String BRANCH_UPDATED = "branch-updated";

    // A stream lives at most this long; the browser reconnects by itself and reloads what it may have missed
    private static final long STREAM_TIMEOUT_MS = 30 * 60 * 1000L;

    private final Map<String, Set<SseEmitter>> topics = new ConcurrentHashMap<>();

    public static String kitchen(Integer branchId) {
        return "kitchen:" + branchId;
    }

    public static String reservations(Integer branchId) {
        return "reservations:" + branchId;
    }

    public static final String RESERVATIONS_CHAIN = "reservations:chain";
    public static final String APPROVALS_CHAIN = "approvals:chain";
    public static final String ORDERS_CHAIN = "orders:chain";

    public static String approvals(Integer branchId) {
        return "approvals:" + branchId;
    }

    public static String branch(Integer branchId) {
        return "branch:" + branchId;
    }

    public SseEmitter subscribe(String topic) {
        SseEmitter emitter = new SseEmitter(STREAM_TIMEOUT_MS);
        Set<SseEmitter> listeners = topics.computeIfAbsent(topic, key -> ConcurrentHashMap.newKeySet());
        listeners.add(emitter);
        Runnable remove = () -> listeners.remove(emitter);
        emitter.onCompletion(remove);
        emitter.onTimeout(remove);
        emitter.onError(error -> remove.run());
        // First bytes out at once, so the browser knows the stream is open
        send(topic, emitter, SseEmitter.event().name("ready").data("ok"));
        return emitter;
    }

    public void publish(String topic, String eventName) {
        Set<SseEmitter> listeners = topics.get(topic);
        if (listeners == null || listeners.isEmpty()) {
            return;
        }
        for (SseEmitter emitter : listeners) {
            send(topic, emitter, SseEmitter.event().name(eventName).data("changed"));
        }
    }

    // Keeps idle streams open through proxies that drop silent connections
    @Scheduled(fixedRate = 25_000)
    void heartbeat() {
        topics.forEach((topic, listeners) -> listeners.forEach(emitter -> send(topic, emitter, SseEmitter.event().comment("ping"))));
    }

    int listenerCount(String topic) {
        Set<SseEmitter> listeners = topics.get(topic);
        return listeners == null ? 0 : listeners.size();
    }

    private void send(String topic, SseEmitter emitter, SseEmitter.SseEventBuilder event) {
        try {
            synchronized (emitter) {
                emitter.send(event);
            }
        } catch (IOException | IllegalStateException closed) {
            // The screen was closed: forget it
            Set<SseEmitter> listeners = topics.get(topic);
            if (listeners != null) {
                listeners.remove(emitter);
            }
            try {
                emitter.complete();
            } catch (RuntimeException alreadyGone) {
                log.debug("Stream on {} already closed", topic);
            }
        }
    }
}
