package com.onlinebankingsystem.service;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.onlinebankingsystem.entity.BankAccount;
import com.onlinebankingsystem.entity.User;
import com.onlinebankingsystem.utility.AuthUtils;
import com.onlinebankingsystem.utility.Constants.UserRole;

/**
 * Central place for object-level authorization ("may THIS caller touch THAT
 * record?"). URL-level role checks live in SecurityConfig; these checks stop a
 * caller with the right role from reaching another user's or another bank's data
 * by changing an id in the request.
 *
 * Rules: ADMIN -> everything; BANK -> only its own bank's data;
 * CUSTOMER -> only its own data.
 */
@Service
public class AccessControlService {

	@Autowired
	private UserService userService;

	/** The authenticated caller, loaded from the DB, or null if anonymous. */
	public User currentUser() {
		String email = AuthUtils.currentEmail();
		return email == null ? null : this.userService.getUserByEmail(email);
	}

	public boolean isAdmin(User caller) {
		return AuthUtils.hasRole(caller, UserRole.ROLE_ADMIN);
	}

	/** Admin, or bank staff belonging to {@code bankId}. */
	public boolean canAccessBank(User caller, int bankId) {
		if (isAdmin(caller)) {
			return true;
		}
		return AuthUtils.hasRole(caller, UserRole.ROLE_BANK) && caller.getBank() != null
				&& caller.getBank().getId() == bankId;
	}

	public boolean canAccessBank(int bankId) {
		return canAccessBank(currentUser(), bankId);
	}

	/** Admin, bank staff of the owner's bank, or the owner themself. */
	public boolean canAccessUser(User caller, User owner) {
		return AuthUtils.canAccessUserData(caller, owner);
	}

	public boolean canAccessUser(User owner) {
		return canAccessUser(currentUser(), owner);
	}

	/** Admin, staff of the account's bank, or the account holder. */
	public boolean canAccessAccount(User caller, BankAccount account) {
		if (account == null || caller == null) {
			return false;
		}
		if (isAdmin(caller)) {
			return true;
		}
		if (AuthUtils.hasRole(caller, UserRole.ROLE_BANK)) {
			return account.getBank() != null && canAccessBank(caller, account.getBank().getId());
		}
		return account.getUser() != null && account.getUser().getId() == caller.getId();
	}

	public boolean canAccessAccount(BankAccount account) {
		return canAccessAccount(currentUser(), account);
	}

}
