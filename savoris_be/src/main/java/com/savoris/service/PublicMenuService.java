package com.savoris.service;

import com.savoris.dto.response.PublicMenuResponse;

/**
 * The chain menu shown on the public website, with chain prices.
 */
public interface PublicMenuService {
    PublicMenuResponse getChainMenu();
}
