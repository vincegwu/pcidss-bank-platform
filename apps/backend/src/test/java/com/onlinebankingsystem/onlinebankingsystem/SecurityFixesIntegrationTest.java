package com.onlinebankingsystem.onlinebankingsystem;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.onlinebankingsystem.dao.BankAccountDao;
import com.onlinebankingsystem.dao.BankAccountTransactionDao;
import com.onlinebankingsystem.dao.BankDao;
import com.onlinebankingsystem.dao.UserDao;
import com.onlinebankingsystem.entity.Bank;
import com.onlinebankingsystem.entity.BankAccount;
import com.onlinebankingsystem.entity.User;
import com.onlinebankingsystem.service.JwtService;
import com.onlinebankingsystem.utility.Constants.BankAccountStatus;
import com.onlinebankingsystem.utility.Constants.UserRole;
import com.onlinebankingsystem.utility.Constants.UserStatus;

/**
 * Regression tests for the authorization / money-movement fixes. Runs against
 * the in-memory H2 DB configured in src/test/resources/application.properties.
 */
@SpringBootTest
@AutoConfigureMockMvc
class SecurityFixesIntegrationTest {

	@Autowired MockMvc mvc;
	@Autowired JwtService jwtService;
	@Autowired BankDao bankDao;
	@Autowired UserDao userDao;
	@Autowired BankAccountDao accountDao;
	@Autowired BankAccountTransactionDao txnDao;

	Bank bankA, bankB;
	User admin, staffA, staffB, cust1, cust2;
	BankAccount acc1, acc2;

	@BeforeEach
	void seed() {
		txnDao.deleteAll();
		accountDao.deleteAll();
		userDao.deleteAll();
		bankDao.deleteAll();

		bankA = bank("Bank A", "BKA");
		bankB = bank("Bank B", "BKB");
		admin = user("admin@test.io", UserRole.ROLE_ADMIN, null);
		staffA = user("staff-a@test.io", UserRole.ROLE_BANK, bankA);
		staffB = user("staff-b@test.io", UserRole.ROLE_BANK, bankB);
		cust1 = user("c1@test.io", UserRole.ROLE_CUSTOMER, bankA);
		cust2 = user("c2@test.io", UserRole.ROLE_CUSTOMER, bankA);
		acc1 = account(cust1, bankA, "1001", "100.00");
		acc2 = account(cust2, bankA, "1002", "50.00");
	}

	// ---------------------------------------------------------------- auth basics

	@Test
	void invalidToken_returns401_not500() throws Exception {
		mvc.perform(get("/api/bank/transaction/history").param("userId", "1")
				.header(HttpHeaders.AUTHORIZATION, "Bearer not-a-jwt"))
				.andExpect(status().isUnauthorized());
	}

	@Test
	void healthProbe_isPublic() throws Exception {
		mvc.perform(get("/actuator/health/liveness")).andExpect(status().isOk());
	}

	// ---------------------------------------------------------------- admin bootstrap

	@Test
	void adminRegister_anonymous_isForbiddenOnceAnAdminExists() throws Exception {
		mvc.perform(post("/api/user/admin/register").contentType(MediaType.APPLICATION_JSON)
				.content("{\"email\":\"evil@test.io\",\"password\":\"x\"}"))
				.andExpect(status().isForbidden());
		assertThat(userDao.findByEmail("evil@test.io")).isNull();
	}

	@Test
	void adminRegister_byAdmin_isAllowed() throws Exception {
		mvc.perform(as(admin, post("/api/user/admin/register")).contentType(MediaType.APPLICATION_JSON)
				.content("{\"email\":\"admin2@test.io\",\"password\":\"x\"}"))
				.andExpect(status().isOk());
	}

	@Test
	void bankStaff_cannotRegisterBankUsersOrAdmins() throws Exception {
		for (String role : new String[] { "BANK", "ADMIN" }) {
			mvc.perform(as(staffA, post("/api/user/register")).contentType(MediaType.APPLICATION_JSON)
					.content("{\"email\":\"x-" + role + "@test.io\",\"password\":\"x\",\"roles\":\"" + role + "\"}"))
					.andExpect(r -> assertThat(r.getResponse().getStatus()).isIn(400, 403));
		}
	}

	@Test
	void bankStaff_cannotRegisterCustomerAtAnotherBank() throws Exception {
		mvc.perform(as(staffA, post("/api/user/register")).contentType(MediaType.APPLICATION_JSON)
				.content("{\"email\":\"c9@test.io\",\"password\":\"x\",\"roles\":\"CUSTOMER\",\"bankId\":"
						+ bankB.getId() + "}"))
				.andExpect(status().isForbidden());
	}

	// ---------------------------------------------------------------- transfers

	@Test
	void transfer_onBehalfOfAnotherUser_isForbidden() throws Exception {
		mvc.perform(as(cust2, post("/api/bank/transaction/account/transfer")).contentType(MediaType.APPLICATION_JSON)
				.content(transferJson(cust1.getId(), "1002", "40")))
				.andExpect(status().isForbidden());
		assertBalances("100.00", "50.00");
	}

	@Test
	void transfer_fromOwnAccount_movesMoney() throws Exception {
		mvc.perform(as(cust1, post("/api/bank/transaction/account/transfer")).contentType(MediaType.APPLICATION_JSON)
				.content(transferJson(0, "1002", "30")))
				.andExpect(status().isOk());
		assertBalances("70.00", "80.00");
	}

	@Test
	void transfer_moreThanBalance_isRejected() throws Exception {
		mvc.perform(as(cust1, post("/api/bank/transaction/account/transfer")).contentType(MediaType.APPLICATION_JSON)
				.content(transferJson(0, "1002", "100.01")))
				.andExpect(status().isBadRequest());
		assertBalances("100.00", "50.00");
	}

	// ---------------------------------------------------------------- deposit / withdraw

	@Test
	void deposit_forInactiveUser_doesNotChangeBalance() throws Exception {
		cust2.setStatus(UserStatus.DEACTIVATED.value());
		userDao.save(cust2);

		mvc.perform(as(staffA, post("/api/bank/transaction/deposit")).contentType(MediaType.APPLICATION_JSON)
				.content("{\"sourceBankAccountId\":" + acc2.getId() + ",\"amount\":25}"))
				.andExpect(status().isBadRequest());
		assertBalances("100.00", "50.00");
	}

	@Test
	void deposit_byStaffOfAnotherBank_isForbidden() throws Exception {
		mvc.perform(as(staffB, post("/api/bank/transaction/deposit")).contentType(MediaType.APPLICATION_JSON)
				.content("{\"sourceBankAccountId\":" + acc1.getId() + ",\"amount\":25}"))
				.andExpect(status().isForbidden());
		assertBalances("100.00", "50.00");
	}

	@Test
	void deposit_unknownAccount_is400_not500() throws Exception {
		mvc.perform(as(staffA, post("/api/bank/transaction/deposit")).contentType(MediaType.APPLICATION_JSON)
				.content("{\"sourceBankAccountId\":999999,\"amount\":25}"))
				.andExpect(status().isBadRequest());
	}

	@Test
	void withdraw_negativeOrZero_isRejected() throws Exception {
		mvc.perform(as(staffA, post("/api/bank/transaction/withdraw")).contentType(MediaType.APPLICATION_JSON)
				.content("{\"sourceBankAccountId\":" + acc1.getId() + ",\"amount\":0}"))
				.andExpect(status().isBadRequest());
		assertBalances("100.00", "50.00");
	}

	// ---------------------------------------------------------------- reads

	@Test
	void history_ofAnotherCustomer_isForbidden() throws Exception {
		mvc.perform(as(cust1, get("/api/bank/transaction/history")).param("userId", String.valueOf(cust2.getId())))
				.andExpect(status().isForbidden());
	}

	@Test
	void accountFetchByUser_ofAnotherCustomer_isForbidden() throws Exception {
		mvc.perform(as(cust1, get("/api/bank/account/fetch/user")).param("userId", String.valueOf(cust2.getId())))
				.andExpect(status().isForbidden());
		mvc.perform(as(cust1, get("/api/bank/account/fetch/user")).param("userId", String.valueOf(cust1.getId())))
				.andExpect(status().isOk());
	}

	@Test
	void statementDownload_ofAnotherCustomer_isForbidden() throws Exception {
		mvc.perform(as(cust1, get("/api/bank/transaction/statement/download"))
				.param("accountId", String.valueOf(acc2.getId())).param("startTime", "0")
				.param("endTime", String.valueOf(System.currentTimeMillis())))
				.andExpect(status().isForbidden());
	}

	@Test
	void bankStaff_cannotListAnotherBanksCustomers() throws Exception {
		mvc.perform(as(staffB, get("/api/user/bank/customers")).param("bankId", String.valueOf(bankA.getId())))
				.andExpect(status().isForbidden());
	}

	// ---------------------------------------------------------------- previously unguarded writes

	@Test
	void customer_cannotChangeUserOrAccountStatus() throws Exception {
		mvc.perform(as(cust1, post("/api/user/update/status")).contentType(MediaType.APPLICATION_JSON)
				.content("{\"userId\":" + cust2.getId() + ",\"status\":\"Deactivated\"}"))
				.andExpect(status().isForbidden());
		mvc.perform(as(cust1, post("/api/bank/account/update/status")).contentType(MediaType.APPLICATION_JSON)
				.content("{\"accountId\":" + acc2.getId() + ",\"status\":\"Lock\"}"))
				.andExpect(status().isForbidden());
		assertThat(accountDao.findById(acc2.getId()).orElseThrow().getStatus()).isEqualTo("Open");
	}

	@Test
	void bankStaff_cannotLockAnotherBanksAccount() throws Exception {
		mvc.perform(as(staffB, post("/api/bank/account/update/status")).contentType(MediaType.APPLICATION_JSON)
				.content("{\"accountId\":" + acc1.getId() + ",\"status\":\"Lock\"}"))
				.andExpect(status().isForbidden());
	}

	@Test
	void customer_cannotListAllUsersByRole() throws Exception {
		mvc.perform(as(cust1, get("/api/user/fetch/role")).param("role", "CUSTOMER"))
				.andExpect(status().isForbidden());
	}

	// ---------------------------------------------------------------- CORS

	@Test
	void cors_allowsConfiguredOrigin_rejectsOthers() throws Exception {
		mvc.perform(options("/api/user/login").header(HttpHeaders.ORIGIN, "http://localhost:3000")
				.header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST"))
				.andExpect(status().isOk())
				.andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:3000"));
		mvc.perform(options("/api/user/login").header(HttpHeaders.ORIGIN, "https://evil.example")
				.header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST"))
				.andExpect(status().isForbidden());
	}

	// ---------------------------------------------------------------- helpers

	private MockHttpServletRequestBuilder as(User u, MockHttpServletRequestBuilder req) {
		return req.header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtService.generateToken(u.getEmail()));
	}

	private String transferJson(int userId, String toAccount, String amount) {
		return "{\"userId\":" + userId + ",\"toBankAccount\":\"" + toAccount + "\",\"toBankIfsc\":\"IFSC1\""
				+ ",\"amount\":" + amount + ",\"accountTransferPurpose\":\"test\"}";
	}

	private void assertBalances(String b1, String b2) {
		assertThat(accountDao.findById(acc1.getId()).orElseThrow().getBalance()).isEqualByComparingTo(b1);
		assertThat(accountDao.findById(acc2.getId()).orElseThrow().getBalance()).isEqualByComparingTo(b2);
	}

	private Bank bank(String name, String code) {
		Bank b = new Bank();
		b.setName(name);
		b.setCode(code);
		return bankDao.save(b);
	}

	private User user(String email, UserRole role, Bank bank) {
		User u = new User();
		u.setEmail(email);
		u.setName(email);
		u.setPassword("{noop}unused");
		u.setRoles(role.value());
		u.setStatus(UserStatus.ACTIVE.value());
		u.setBank(bank);
		return userDao.save(u);
	}

	private BankAccount account(User owner, Bank bank, String number, String balance) {
		BankAccount a = new BankAccount();
		a.setUser(owner);
		a.setBank(bank);
		a.setNumber(number);
		a.setIfscCode("IFSC1");
		a.setBalance(new BigDecimal(balance));
		a.setStatus(BankAccountStatus.OPEN.value());
		return accountDao.save(a);
	}

}
