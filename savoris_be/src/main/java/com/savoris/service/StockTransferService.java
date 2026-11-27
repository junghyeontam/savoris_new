package com.savoris.service;

import com.savoris.dto.request.CreateStockTransferRequest;
import com.savoris.dto.response.StockTransferResponse;

import java.util.List;

public interface StockTransferService {
    StockTransferResponse create(Integer staffId, CreateStockTransferRequest request);
    List<StockTransferResponse> list(Integer staffId, Integer branchId);
    StockTransferResponse get(Integer staffId, Integer transferId);
    StockTransferResponse approve(Integer staffId, Integer transferId);
    StockTransferResponse dispatch(Integer staffId, Integer transferId);
    StockTransferResponse receive(Integer staffId, Integer transferId);
    StockTransferResponse cancel(Integer staffId, Integer transferId);
}
