package com.onlinebankingsystem.resource;

import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;

import com.lowagie.text.DocumentException;
import com.onlinebankingsystem.dto.BankTransactionRequestDto;
import com.onlinebankingsystem.dto.BankTransactionResponseDto;
import com.onlinebankingsystem.dto.CommonApiResponse;
import com.onlinebankingsystem.entity.Bank;
import com.onlinebankingsystem.entity.BankAccount;
import com.onlinebankingsystem.entity.BankAccountTransaction;
import com.onlinebankingsystem.entity.User;
import com.onlinebankingsystem.exception.BankAccountTransactionException;
import com.onlinebankingsystem.service.AccessControlService;
import com.onlinebankingsystem.service.BankAccountService;
import com.onlinebankingsystem.service.BankAccountTransactionService;
import com.onlinebankingsystem.service.BankService;
import com.onlinebankingsystem.service.UserService;
import com.onlinebankingsystem.utility.BankStatementDownloader;
import com.onlinebankingsystem.utility.Constants.BankAccountStatus;
import com.onlinebankingsystem.utility.Constants.TransactionNarration;
import com.onlinebankingsystem.utility.Constants.TransactionType;
import com.onlinebankingsystem.utility.Constants.UserStatus;
import com.onlinebankingsystem.utility.DateTimeUtils;
import com.onlinebankingsystem.utility.TransactionIdGenerator;

import jakarta.servlet.http.HttpServletResponse;

@Component
public class BankAccountTransactionResource {

	private final Logger LOG = LoggerFactory.getLogger(BankAccountTransactionResource.class);

	@Autowired
	private UserService userService;

	@Autowired
	private AccessControlService accessControl;

	@Autowired
	private BankAccountTransactionService bankAccountTransactionService;

	@Autowired
	private BankAccountService bankAccountService;

	@Autowired
	private BankService bankService;

	@Transactional(rollbackFor = Exception.class)
	public ResponseEntity<CommonApiResponse> depositAmountTxn(BankTransactionRequestDto request) throws Exception {

		LOG.info("Received request for deposit amount in customer account");

		ResponseEntity<CommonApiResponse> invalid = validateBankCounterRequest(request);
		if (invalid != null) {
			return invalid;
		}

		// lock the account row so concurrent deposits/withdrawals serialize
		BankAccount account = this.bankAccountService.findByAccountIdForUpdate(request.getSourceBankAccountId());

		ResponseEntity<CommonApiResponse> rejected = checkBankCounterAccount(account, "Deposit");
		if (rejected != null) {
			return rejected;
		}

		// all checks passed -- only now mutate the balance
		account.setBalance(account.getBalance().add(request.getAmount()));
		this.bankAccountService.updateBankAccount(account);

		recordTransaction(account, null, account.getUser(), request.getAmount(), TransactionType.DEPOSIT.value(),
				TransactionNarration.BANK_DEPOSIT.value(), "Failed to deposit amount in customer account");

		return respond("Amount Deposited succesful!!!", true, HttpStatus.OK);
	}

	@Transactional(rollbackFor = Exception.class)
	public ResponseEntity<CommonApiResponse> withdrawAmountTxn(BankTransactionRequestDto request) throws Exception {

		LOG.info("Received request for withdraw amount from customer account");

		ResponseEntity<CommonApiResponse> invalid = validateBankCounterRequest(request);
		if (invalid != null) {
			return invalid;
		}

		BankAccount account = this.bankAccountService.findByAccountIdForUpdate(request.getSourceBankAccountId());

		ResponseEntity<CommonApiResponse> rejected = checkBankCounterAccount(account, "Withdraw");
		if (rejected != null) {
			return rejected;
		}

		// balance is checked while holding the row lock, so it cannot change underneath us
		if (account.getBalance().compareTo(request.getAmount()) < 0) {
			return respond("Failed to withdraw amount, insufficient balance in customer account", false,
					HttpStatus.BAD_REQUEST);
		}

		account.setBalance(account.getBalance().subtract(request.getAmount()));
		this.bankAccountService.updateBankAccount(account);

		recordTransaction(account, null, account.getUser(), request.getAmount(), TransactionType.WITHDRAW.value(),
				TransactionNarration.BANK_WITHDRAW.value(), "Failed to withdraw amount from customer account");

		return respond("Amount Withdraw succesful!!!", true, HttpStatus.OK);
	}

	@Transactional(rollbackFor = Exception.class)
	public ResponseEntity<CommonApiResponse> accountTransfer(BankTransactionRequestDto request) throws Exception {

		LOG.info("Received request for customer account transfer");

		if (request == null || request.getAmount() == null || request.getToBankAccount() == null
				|| request.getToBankIfsc() == null) {
			return respond("bad request, invalid or missing data", false, HttpStatus.BAD_REQUEST);
		}

		if (request.getAmount().compareTo(BigDecimal.ZERO) <= 0) {
			return respond("Failed to transfer amount, please select valid amount", false, HttpStatus.BAD_REQUEST);
		}

		// The sender is always the authenticated customer -- never trust userId from the body.
		User user = currentUser();

		if (user == null) {
			return respond("Unauthorized", false, HttpStatus.UNAUTHORIZED);
		}

		if (request.getUserId() != 0 && request.getUserId() != user.getId()) {
			LOG.warn("User {} attempted a transfer on behalf of user {}", user.getId(), request.getUserId());
			return respond("You can only transfer from your own account", false, HttpStatus.FORBIDDEN);
		}

		if (!UserStatus.ACTIVE.value().equals(user.getStatus())) {
			return respond("User is not Active, Can't Transfer the Amount", false, HttpStatus.BAD_REQUEST);
		}

		BankAccount senderAccount = this.bankAccountService.findByUserAndStatus(user.getId(),
				BankAccountStatus.OPEN.value());

		if (senderAccount == null) {
			return respond("No Linked Bank Account found, contact Bank Administrator", false, HttpStatus.BAD_REQUEST);
		}

		BankAccount reciepentAccount = this.bankAccountService.findByNumberAndIfscCodeAndStatus(
				request.getToBankAccount(), request.getToBankIfsc(), BankAccountStatus.OPEN.value());

		if (reciepentAccount == null) {
			return respond("Receipent account not found, please enter the correct details and try again", false,
					HttpStatus.BAD_REQUEST);
		}

		if (senderAccount.getId() == reciepentAccount.getId()) {
			return respond("Cannot transfer to the same account", false, HttpStatus.BAD_REQUEST);
		}

		// Lock both rows (and reload their current state) in a fixed id order so two
		// opposite transfers between the same accounts cannot deadlock.
		if (senderAccount.getId() < reciepentAccount.getId()) {
			senderAccount = this.bankAccountService.lockForUpdate(senderAccount);
			reciepentAccount = this.bankAccountService.lockForUpdate(reciepentAccount);
		} else {
			reciepentAccount = this.bankAccountService.lockForUpdate(reciepentAccount);
			senderAccount = this.bankAccountService.lockForUpdate(senderAccount);
		}

		// re-check under the lock: status/balance may have changed since the first read
		if (!BankAccountStatus.OPEN.value().equals(senderAccount.getStatus())
				|| !BankAccountStatus.OPEN.value().equals(reciepentAccount.getStatus())) {
			return respond("Bank Account is Locked, Can't Transfer the Amount", false, HttpStatus.BAD_REQUEST);
		}

		if (senderAccount.getBalance().compareTo(request.getAmount()) < 0) {
			return respond("Insufficient Fund, Failed to transfer the amount", false, HttpStatus.BAD_REQUEST);
		}

		senderAccount.setBalance(senderAccount.getBalance().subtract(request.getAmount()));
		reciepentAccount.setBalance(reciepentAccount.getBalance().add(request.getAmount()));
		this.bankAccountService.updateBankAccount(senderAccount);
		this.bankAccountService.updateBankAccount(reciepentAccount);

		recordTransaction(senderAccount, reciepentAccount, user, request.getAmount(),
				TransactionType.ACCOUNT_TRANSFER.value(), request.getAccountTransferPurpose(),
				"Failed to transfer the amount");

		return respond("Amount Transfer succesful!!!", true, HttpStatus.OK);
	}

	// ---------------------------------------------------------------- helpers

	private ResponseEntity<CommonApiResponse> respond(String message, boolean success, HttpStatus status) {
		CommonApiResponse response = new CommonApiResponse();
		response.setResponseMessage(message);
		response.setSuccess(success);
		return new ResponseEntity<CommonApiResponse>(response, status);
	}

	private User currentUser() {
		return this.accessControl.currentUser();
	}

	/** True if the caller is an admin, or bank staff belonging to {@code bankId}. */
	private boolean callerCanAccessBank(int bankId) {
		return this.accessControl.canAccessBank(bankId);
	}

	private ResponseEntity<CommonApiResponse> validateBankCounterRequest(BankTransactionRequestDto request) {
		if (request == null || request.getAmount() == null || request.getSourceBankAccountId() == 0) {
			return respond("bad request, invalid or missing data", false, HttpStatus.BAD_REQUEST);
		}
		if (request.getAmount().compareTo(BigDecimal.ZERO) <= 0) {
			return respond("please select valid amount", false, HttpStatus.BAD_REQUEST);
		}
		return null;
	}

	/** Checks run before a deposit/withdraw touches the balance. */
	private ResponseEntity<CommonApiResponse> checkBankCounterAccount(BankAccount account, String action) {
		if (account == null) {
			return respond("Bank Account not found, enter correct account details!!!", false,
					HttpStatus.BAD_REQUEST);
		}

		// bank staff may only operate on accounts held at their own bank
		if (account.getBank() == null || !callerCanAccessBank(account.getBank().getId())) {
			return respond("You are not allowed to operate on this account", false, HttpStatus.FORBIDDEN);
		}

		if (!BankAccountStatus.OPEN.value().equals(account.getStatus())) {
			return respond("Bank Account is Locked, Can't " + action + " amount", false, HttpStatus.BAD_REQUEST);
		}

		User user = account.getUser();
		if (user == null || !UserStatus.ACTIVE.value().equals(user.getStatus())) {
			return respond("User is not Active, Can't " + action + " amount", false, HttpStatus.BAD_REQUEST);
		}
		return null;
	}

	private void recordTransaction(BankAccount account, BankAccount destination, User user, BigDecimal amount,
			String type, String narration, String failureMessage) throws BankAccountTransactionException {

		BankAccountTransaction transaction = new BankAccountTransaction();
		transaction.setType(type);
		transaction.setBank(account.getBank());
		transaction.setBankAccount(account);
		transaction.setDestinationBankAccount(destination);
		transaction.setAmount(amount);
		transaction.setNarration(narration);
		transaction.setTransactionId(TransactionIdGenerator.generate());
		transaction.setTransactionTime(
				String.valueOf(LocalDateTime.now().atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()));
		transaction.setUser(user);

		if (this.bankAccountTransactionService.addBankTransaction(transaction) == null) {
			// exception => the whole transaction (including balance changes) rolls back
			throw new BankAccountTransactionException(failureMessage);
		}
	}

	public ResponseEntity<BankTransactionResponseDto> bankTransactionHistory(int userId) {

		LOG.info("Received request for fetching the bank transaction history");

		BankTransactionResponseDto response = new BankTransactionResponseDto();

		if (userId == 0) {
			response.setResponseMessage("bad request, missing data");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		User user = this.userService.getUserById(userId);

		if (user == null) {
			response.setResponseMessage("user not found");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		// customers may only read their own history; bank staff only their bank's customers
		if (!this.accessControl.canAccessUser(user)) {
			response.setResponseMessage("You are not allowed to view this data");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.FORBIDDEN);
		}

		List<BankAccountTransaction> bankAccountTransactions = new ArrayList<>();

		bankAccountTransactions = this.bankAccountTransactionService.getTransactionsByUserId(user.getId());

		if (bankAccountTransactions.isEmpty()) {
			response.setResponseMessage("No transaction found");
			response.setSuccess(true);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.OK);
		}

		response.setBankTransactions(bankAccountTransactions);
		response.setResponseMessage("Bank Transaction history fetched successfully");
		response.setSuccess(true);

		return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.OK);

	}

	public ResponseEntity<BankTransactionResponseDto> allBankCustomerTransactions() {

		LOG.info("Received request for fetching all bank customer transaction");

		BankTransactionResponseDto response = new BankTransactionResponseDto();

		List<BankAccountTransaction> bankAccountTransactions = new ArrayList<>();

		bankAccountTransactions = this.bankAccountTransactionService.getAllTransactions();

		if (bankAccountTransactions.isEmpty()) {
			response.setResponseMessage("No transaction found");
			response.setSuccess(true);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.OK);
		}

		response.setBankTransactions(bankAccountTransactions);
		response.setResponseMessage("Bank Transactions fetched successfully");
		response.setSuccess(true);

		return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.OK);

	}

	public ResponseEntity<BankTransactionResponseDto> getBankCustomerTransaction(int bankId, String accountNo) {

		LOG.info("Received request for fetching bank customer transaction by account no.");

		BankTransactionResponseDto response = new BankTransactionResponseDto();

		if (bankId == 0 || accountNo == null) {
			response.setResponseMessage("bad request, missing data");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		if (!callerCanAccessBank(bankId)) {
			response.setResponseMessage("You are not allowed to view this data");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.FORBIDDEN);
		}

		Bank bank = this.bankService.getBankById(bankId);

		if (bank == null) {
			response.setResponseMessage("bank not found");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		List<BankAccount> accounts = this.bankAccountService.getByNumberContainingIgnoreCaseAndBank(accountNo, bankId);

		if (CollectionUtils.isEmpty(accounts)) {
			response.setResponseMessage("bank account found");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		BankAccount account = accounts.get(0);

		List<BankAccountTransaction> bankAccountTransactions = new ArrayList<>();

		bankAccountTransactions = this.bankAccountTransactionService.getTransactionsByUserId(account.getUser().getId());

		if (bankAccountTransactions.isEmpty()) {
			response.setResponseMessage("No transaction found");
			response.setSuccess(true);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.OK);
		}

		response.setBankTransactions(bankAccountTransactions);
		response.setResponseMessage("Bank Transactions fetched successfully");
		response.setSuccess(true);

		return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.OK);

	}

	public ResponseEntity<BankTransactionResponseDto> getBankCustomerTransactionByTimeRange(int bankId,
			String accountNo, String startTime, String endTime) {

		LOG.info("Received request for fetching bank customer transaction by account and time range");

		BankTransactionResponseDto response = new BankTransactionResponseDto();

		if (bankId == 0 || accountNo == null) {
			response.setResponseMessage("bad request, missing data");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		if (!callerCanAccessBank(bankId)) {
			response.setResponseMessage("You are not allowed to view this data");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.FORBIDDEN);
		}

		Bank bank = this.bankService.getBankById(bankId);

		if (bank == null) {
			response.setResponseMessage("bank not found");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		List<BankAccount> accounts = this.bankAccountService.getByNumberContainingIgnoreCaseAndBank(accountNo, bankId);

		if (CollectionUtils.isEmpty(accounts)) {
			response.setResponseMessage("bank account found");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		BankAccount account = accounts.get(0);

		List<BankAccountTransaction> bankAccountTransactions = new ArrayList<>();

		bankAccountTransactions = this.bankAccountTransactionService
				.getAllTransactionsByTransactionTimeAndBankAccoountId(startTime, endTime, account.getId());

		if (bankAccountTransactions.isEmpty()) {
			response.setResponseMessage("No transaction found");
			response.setSuccess(true);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.OK);
		}

		response.setBankTransactions(bankAccountTransactions);
		response.setResponseMessage("Bank Transactions fetched successfully");
		response.setSuccess(true);

		return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.OK);

	}

	public ResponseEntity<BankTransactionResponseDto> getBankAllCustomerTransactionByTimeRange(int bankId,
			String startTime, String endTime) {

		LOG.info("Received request for fetching bank customer transaction by account no.");

		BankTransactionResponseDto response = new BankTransactionResponseDto();

		if (bankId == 0) {
			response.setResponseMessage("bad request, missing data");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		if (!callerCanAccessBank(bankId)) {
			response.setResponseMessage("You are not allowed to view this data");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.FORBIDDEN);
		}

		Bank bank = this.bankService.getBankById(bankId);

		if (bank == null) {
			response.setResponseMessage("bank not found");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		List<BankAccountTransaction> bankAccountTransactions = new ArrayList<>();

		bankAccountTransactions = this.bankAccountTransactionService
				.getAllTransactionsByTransactionTimeAndBankId(startTime, endTime, bankId);

		if (bankAccountTransactions.isEmpty()) {
			response.setResponseMessage("No transaction found");
			response.setSuccess(true);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.OK);
		}

		response.setBankTransactions(bankAccountTransactions);
		response.setResponseMessage("Bank Transactions fetched successfully");
		response.setSuccess(true);

		return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.OK);

	}

	public ResponseEntity<BankTransactionResponseDto> getBankAllCustomerTransaction(int bankId) {

		LOG.info("Received request for fetching bank all customer transactions");

		BankTransactionResponseDto response = new BankTransactionResponseDto();

		if (bankId == 0) {
			response.setResponseMessage("bad request, missing data");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		if (!callerCanAccessBank(bankId)) {
			response.setResponseMessage("You are not allowed to view this data");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.FORBIDDEN);
		}

		Bank bank = this.bankService.getBankById(bankId);

		if (bank == null) {
			response.setResponseMessage("bank not found");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		List<BankAccountTransaction> bankAccountTransactions = new ArrayList<>();

		bankAccountTransactions = this.bankAccountTransactionService.findByBankOrderByIdDesc(bankId);

		if (bankAccountTransactions.isEmpty()) {
			response.setResponseMessage("No transaction found");
			response.setSuccess(true);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.OK);
		}

		response.setBankTransactions(bankAccountTransactions);
		response.setResponseMessage("Bank Transactions fetched successfully");
		response.setSuccess(true);

		return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.OK);

	}

	public ResponseEntity<BankTransactionResponseDto> bankTransactionHistoryByTimeRange(int userId, String startTime,
			String endTime) {

		LOG.info("Received request for fetching bank all customer transactions");

		BankTransactionResponseDto response = new BankTransactionResponseDto();

		if (userId == 0) {
			response.setResponseMessage("bad request, missing data");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		User user = this.userService.getUserById(userId);

		if (user == null) {
			response.setResponseMessage("user not found");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		// customers may only read their own history; bank staff only their bank's customers
		if (!this.accessControl.canAccessUser(user)) {
			response.setResponseMessage("You are not allowed to view this data");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.FORBIDDEN);
		}

		BankAccount account = this.bankAccountService.findByUserAndStatus(user.getId(), BankAccountStatus.OPEN.value());

		if (account == null) {
			response.setResponseMessage("account not linked with user account");
			response.setSuccess(false);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.BAD_REQUEST);
		}

		List<BankAccountTransaction> bankAccountTransactions = new ArrayList<>();

		bankAccountTransactions = this.bankAccountTransactionService
				.getByUserAndTransactionTimeBetweenOrderByIdDesc(userId, startTime, endTime);

		if (bankAccountTransactions.isEmpty()) {
			response.setResponseMessage("No transaction found");
			response.setSuccess(true);

			return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.OK);
		}

		response.setBankTransactions(bankAccountTransactions);
		response.setResponseMessage("Bank Transactions fetched successfully");
		response.setSuccess(true);

		return new ResponseEntity<BankTransactionResponseDto>(response, HttpStatus.OK);

	}

	public void downloadBankStatement(int accountId, String startTime, String endTime, HttpServletResponse response)
			throws DocumentException, IOException {

		if (accountId == 0 || startTime == null || endTime == null) {
			return;
		}

		BankAccount statementAccount = this.bankAccountService.findByAccountId(accountId);

		if (statementAccount == null) {
			response.sendError(HttpServletResponse.SC_NOT_FOUND);
			return;
		}

		if (!this.accessControl.canAccessUser(statementAccount.getUser())) {
			response.sendError(HttpServletResponse.SC_FORBIDDEN);
			return;
		}

		List<BankAccountTransaction> bankAccountTransactions = this.bankAccountTransactionService
				.getAllTransactionsByTransactionTimeAndBankAccoountId(startTime, endTime, accountId);

		if (CollectionUtils.isEmpty(bankAccountTransactions)) {
			return;
		}

		response.setContentType("application/pdf");
		String headerKey = "Content-Disposition";
		String headerValue = "attachment; filename=" + bankAccountTransactions.get(0).getBankAccount().getNumber()
				+ "_Statement.pdf";
		response.setHeader(headerKey, headerValue);

		BankStatementDownloader exporter = new BankStatementDownloader(bankAccountTransactions,
				DateTimeUtils.getProperDateTimeFormatFromEpochTime(startTime),
				DateTimeUtils.getProperDateTimeFormatFromEpochTime(endTime));
		exporter.export(response);

		return;

	}

}
