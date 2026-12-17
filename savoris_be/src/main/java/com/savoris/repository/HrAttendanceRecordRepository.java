package com.savoris.repository;

import com.savoris.entity.HrAttendanceRecordEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface HrAttendanceRecordRepository extends JpaRepository<HrAttendanceRecordEntity, Integer> {

    List<HrAttendanceRecordEntity> findByBranchIdAndWorkDateOrderByShiftIdAscEmployeeIdAsc(
        Integer branchId, LocalDate workDate);

    List<HrAttendanceRecordEntity> findByBranchIdAndWorkDateBetweenOrderByWorkDateAscShiftIdAscEmployeeIdAsc(
        Integer branchId, LocalDate from, LocalDate to);

    List<HrAttendanceRecordEntity> findByWorkDateBetweenOrderByBranchIdAscWorkDateAscShiftIdAscEmployeeIdAsc(
        LocalDate from, LocalDate to);

    List<HrAttendanceRecordEntity> findByEmployeeIdAndWorkDateBetweenOrderByWorkDateDescIdDesc(
        Integer employeeId, LocalDate from, LocalDate to);

    Optional<HrAttendanceRecordEntity> findByEmployeeIdAndWorkDateAndShiftId(
        Integer employeeId, LocalDate workDate, Integer shiftId);

    Optional<HrAttendanceRecordEntity> findFirstByEmployeeIdOrderByWorkDateAsc(Integer employeeId);

    Optional<HrAttendanceRecordEntity> findFirstByEmployeeIdOrderByWorkDateDesc(Integer employeeId);

    long countByEmployeeId(Integer employeeId);
}
