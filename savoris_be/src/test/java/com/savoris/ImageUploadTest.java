package com.savoris;

import com.savoris.constant.StaffRole;
import com.savoris.entity.MenuItemEntity;
import com.savoris.entity.StaffEntity;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.hamcrest.Matchers.matchesPattern;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ImageUploadTest extends IntegrationTestSupport {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10, 0, 0, 0, 13};
    private static final ObjectMapper JSON = new ObjectMapper();

    @Test
    void photoUploadFallsBackToDatabaseAndServesPubliclyWhenCloudinaryIsNotSetUp() throws Exception {
        StaffEntity admin = createStaff(StaffRole.OWNER, null);
        MvcResult result = mockMvc.perform(multipart("/images").file(new MockMultipartFile("file", "pho.png", "image/png", PNG)).with(as(admin)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.url").value(matchesPattern("^/api/v1/public/images/menu/menu-[0-9a-f]{32}$")))
            .andReturn();

        JsonNode body = JSON.readTree(result.getResponse().getContentAsString());
        String key = body.get("url").asString().substring("/api/v1/public/images/menu/".length());

        mockMvc.perform(get("/public/images/menu/" + key))
            .andExpect(status().isOk())
            .andExpect(content().contentType("image/png"))
            .andExpect(content().bytes(PNG));

        mockMvc.perform(get("/public/images/menu/transfer-qr-1"))
            .andExpect(status().isNotFound());

        mockMvc.perform(multipart("/images").file(new MockMultipartFile("file", "pho.png", "image/png", "text".getBytes())).with(as(admin)))
            .andExpect(status().isBadRequest());
    }

    @Test
    void onlyTheOwnerUploadsPhotos() throws Exception {
        StaffEntity cashier = createStaff(StaffRole.CASHIER, createBranch(null));
        mockMvc.perform(multipart("/images").file(new MockMultipartFile("file", "pho.png", "image/png", PNG)).with(as(cashier)))
            .andExpect(status().isForbidden());
    }

    @Test
    void updatingMenuItemNormalizesBlankImageUrlAndRejectsTooLongUrl() throws Exception {
        StaffEntity admin = createStaff(StaffRole.OWNER, null);
        MenuItemEntity item = createMenuItem("Phở đặc biệt", 75000);
        item.setImageUrl("/images/menu/MC01.jpg");
        item = menuItemRepository.save(item);

        // Clearing imageUrl with empty string normalizes to null (omitted in non_null JSON)
        mockMvc.perform(put("/menu-items/" + item.getId())
                .with(as(admin))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Phở đặc biệt\",\"imageUrl\":\"   \"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.imageUrl").doesNotExist());

        String tooLong = "https://example.com/" + "a".repeat(500) + ".jpg";
        mockMvc.perform(put("/menu-items/" + item.getId())
                .with(as(admin))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Phở đặc biệt\",\"imageUrl\":\"" + tooLong + "\"}"))
            .andExpect(status().isBadRequest());
    }
}
