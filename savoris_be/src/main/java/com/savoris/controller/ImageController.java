package com.savoris.controller;

import com.savoris.entity.StoredImageEntity;
import com.savoris.image.Cloudinary;
import com.savoris.image.ImageFiles;
import com.savoris.repository.StoredImageRepository;
import com.savoris.security.Can;
import com.savoris.security.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Photo upload for the menu: uploads to Cloudinary when configured, or falls back to PostgreSQL stored_images.
 */
@Slf4j
@RestController
@RequestMapping("/images")
@RequiredArgsConstructor
@Tag(name = "Image", description = "Tải ảnh món ăn lên Cloudinary hoặc lưu dự phòng trong cơ sở dữ liệu")
public class ImageController {

    private static final int MAX_BYTES = 5 * 1024 * 1024;
    static final String MENU_IMAGE_PATH = "/api/v1/public/images/menu";

    private final Cloudinary cloudinary;
    private final StoredImageRepository storedImageRepository;

    public record UploadedImage(String url) {
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize(Can.MENU_MANAGE_CHAIN)
    @Operation(summary = "Tải ảnh món lên", description = "Form-data field \"file\": PNG, JPEG hoặc WebP, tối đa 5MB. Trả về link ảnh Cloudinary hoặc link nội bộ khi chưa cấu hình Cloudinary")
    @SecurityRequirement(name = "bearerAuth")
    public ResponseEntity<UploadedImage> upload(@CurrentUser Integer staffId,
                                                @RequestParam("file") MultipartFile file) throws IOException {
        byte[] data = file.getBytes();
        String contentType = ImageFiles.check(data, MAX_BYTES);
        if (cloudinary.enabled()) {
            String url = cloudinary.upload(data, contentType, "savoris/menu");
            log.info("Menu photo uploaded to Cloudinary by staff {} ({} bytes)", staffId, data.length);
            return ResponseEntity.ok(new UploadedImage(url));
        }

        String key = "menu-" + UUID.randomUUID().toString().replace("-", "");
        StoredImageEntity image = new StoredImageEntity();
        image.setImageKey(key);
        image.setContentType(contentType);
        image.setData(data);
        image.setUpdatedBy(staffId);
        image.setUpdatedAt(LocalDateTime.now());
        storedImageRepository.save(image);

        String url = MENU_IMAGE_PATH + "/" + key;
        log.info("Menu photo stored in database by staff {} (key={}, {} bytes, {})", staffId, key, data.length, contentType);
        return ResponseEntity.ok(new UploadedImage(url));
    }

}
