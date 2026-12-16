package com.savoris.service;

import com.savoris.constant.TableStatus;
import com.savoris.dto.request.AreaRequest;
import com.savoris.dto.request.TableRequest;
import com.savoris.dto.response.AreaResponse;
import com.savoris.dto.response.TableResponse;

import java.util.List;

public interface FloorService {
    List<AreaResponse> getAreas(Integer staffId, Integer branchId);
    AreaResponse createArea(Integer staffId, Integer branchId, AreaRequest request);
    AreaResponse renameArea(Integer staffId, Integer areaId, AreaRequest request);
    void deleteArea(Integer staffId, Integer areaId);
    /** Every table of the branch */
    List<TableResponse> getTables(Integer staffId, Integer branchId);
    TableResponse createTable(Integer staffId, Integer areaId, TableRequest request);
    TableResponse updateTable(Integer staffId, Integer tableId, TableRequest request);
    void deleteTable(Integer staffId, Integer tableId);
    /** Host: seat walk-ins, hold for a booking, clear. Waiter: clear a cleaned table in their branch */
    TableResponse setStatus(Integer staffId, Integer tableId, TableStatus status);
}
