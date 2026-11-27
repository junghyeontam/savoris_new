package com.savoris.repository;

import com.savoris.entity.SupportMessageEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface SupportMessageRepository extends JpaRepository<SupportMessageEntity, Integer> {
    List<SupportMessageEntity> findByTicketIdOrderByIdAsc(Integer ticketId);
}
