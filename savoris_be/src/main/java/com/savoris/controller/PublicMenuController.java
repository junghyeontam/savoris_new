package com.savoris.controller;

import com.savoris.dto.response.PublicMenuResponse;
import com.savoris.service.PublicMenuService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
@Tag(name = "Public menu", description = "Thực đơn công khai trên trang khách, không cần đăng nhập")
public class PublicMenuController {

    private final PublicMenuService publicMenuService;

    @GetMapping("/public/menu")
    @Operation(summary = "Menu chung của chuỗi", description = "Trang khách: các món đang bán với giá chung của chuỗi")
    public ResponseEntity<PublicMenuResponse> getMenu() {
        return ResponseEntity.ok(publicMenuService.getChainMenu());
    }
}
