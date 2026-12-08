package com.onlinebankingsystem.utility;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import com.onlinebankingsystem.entity.User;
import com.onlinebankingsystem.utility.Constants.UserRole;

/**
 * Helpers for reading the authenticated caller from the security context, so
 * that authorization decisions are based on the JWT, never on ids supplied in
 * the request.
 */
public final class AuthUtils {

	private AuthUtils() {
	}

	/** Email (JWT subject) of the authenticated caller, or null if anonymous. */
	public static String currentEmail() {
		Authentication auth = SecurityContextHolder.getContext().getAuthentication();
		if (auth == null || !auth.isAuthenticated() || auth.getName() == null
				|| "anonymousUser".equals(auth.getName())) {
			return null;
		}
		return auth.getName();
	}

	public static boolean hasRole(User user, UserRole role) {
		return user != null && user.getRoles() != null && user.getRoles().equals(role.value());
	}

	/**
	 * Whether {@code caller} may see data belonging to {@code owner}: admins see
	 * everything, bank staff see customers of their own bank, customers see only
	 * themselves.
	 */
	public static boolean canAccessUserData(User caller, User owner) {
		if (caller == null || owner == null) {
			return false;
		}
		if (hasRole(caller, UserRole.ROLE_ADMIN)) {
			return true;
		}
		if (hasRole(caller, UserRole.ROLE_BANK)) {
			return caller.getBank() != null && owner.getBank() != null
					&& caller.getBank().getId() == owner.getBank().getId();
		}
		return caller.getId() == owner.getId();
	}

}
