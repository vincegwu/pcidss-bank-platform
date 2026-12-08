package com.onlinebankingsystem.dao;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import com.onlinebankingsystem.entity.BankAccount;

import jakarta.persistence.LockModeType;

@Repository
public interface BankAccountDao extends JpaRepository<BankAccount, Integer> {

	// SELECT ... FOR UPDATE: serializes concurrent balance changes on the same
	// account. Must be called inside a transaction.
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select a from BankAccount a where a.id = :id")
	Optional<BankAccount> findByIdForUpdate(@Param("id") int id);

	BankAccount findByUser_IdAndStatus(int userId, String status);
	List<BankAccount> findByBank_Id(int bankId);
	List<BankAccount> findByBank_IdAndStatus(int bankId, String status);
	List<BankAccount> findByStatus(String status);
	BankAccount findByNumberAndIfscCodeAndBank_IdAndStatus(String accNumber, String ifscCode, int bankId, String Status);
	BankAccount findByNumberAndIfscCodeAndStatus(String accNumber, String ifscCode, String Status);
	List<BankAccount> findByNumberContainingIgnoreCaseAndBank_Id(String accountNumber, int bankId);
	BankAccount findByUser_Id(int userId);
	List<BankAccount> findByNumberContainingIgnoreCase(String accountNumber);
	
}
