package com.savoris.dto.response;

import com.savoris.constant.TableStatus;
import com.savoris.entity.DiningTableEntity;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class TableResponse {
    private Integer id;
    private Integer areaId;
    private String name;
    private Integer capacity;
    private TableStatus status;
    // The waiter serving this table
    private Integer assignedWaiterId;
    private String assignedWaiterName;
    /** The party seated now, if any */
    private Integer activeSessionId;
    /** Next booking assigned to this table that holds it now or soon (computed from booking times, not a lock) */
    private Integer upcomingReservationId;
    private java.time.LocalDateTime upcomingReservationAt;
    private String upcomingReservationName;
    private Integer upcomingReservationGuests;
    /** The booking window has started (or starts within the lead time): seat that party here, not walk-ins */
    private boolean reservedNow;

    public static TableResponse from(DiningTableEntity entity) {
        return from(entity, null);
    }

    public static TableResponse from(DiningTableEntity entity, String waiterName) {
        TableResponse r = new TableResponse();
        r.setId(entity.getId());
        r.setAreaId(entity.getAreaId());
        r.setName(entity.getName());
        r.setCapacity(entity.getCapacity());
        r.setStatus(entity.getStatus());
        r.setAssignedWaiterId(entity.getAssignedWaiterId());
        r.setAssignedWaiterName(waiterName);
        return r;
    }
}
