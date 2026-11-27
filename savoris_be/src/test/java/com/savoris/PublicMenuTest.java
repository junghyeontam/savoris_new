package com.savoris;

import com.savoris.entity.MenuItemEntity;
import org.junit.jupiter.api.Test;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PublicMenuTest extends IntegrationTestSupport {

    @Test
    void homePageShowsTheChainMenuWithoutLoggingIn() throws Exception {
        MenuItemEntity pho = createMenuItem("Pho bo", 50000);
        mockMvc.perform(get("/public/menu"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.dishes[?(@.id == " + pho.getId() + ")].name").value("Pho bo"))
            .andExpect(jsonPath("$.dishes[?(@.id == " + pho.getId() + ")].price").value(50000))
            .andExpect(jsonPath("$.vatPercent").isNumber());
    }

    @Test
    void tableQrOrderingAndTheWebsiteCmsAreGone() throws Exception {
        mockMvc.perform(get("/public/tables/anything")).andExpect(status().isNotFound());
        mockMvc.perform(get("/site/hero")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/public/site")).andExpect(status().isNotFound());
    }
}
