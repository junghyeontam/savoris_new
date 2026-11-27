package com.savoris.security;

import org.slf4j.MDC;

public final class RequestCorrelation {
    public static final String HEADER = "X-Correlation-ID";
    public static final String MDC_KEY = "requestId";

    private RequestCorrelation() {
    }

    public static String current() {
        return MDC.get(MDC_KEY);
    }
}
