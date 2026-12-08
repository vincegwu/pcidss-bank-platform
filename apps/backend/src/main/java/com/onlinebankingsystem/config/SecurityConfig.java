package com.onlinebankingsystem.config;

import java.util.Arrays;
import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import com.onlinebankingsystem.filter.JwtAuthFilter;
import com.onlinebankingsystem.utility.Constants.UserRole;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

	private static final String ADMIN = UserRole.ROLE_ADMIN.value();
	private static final String BANK = UserRole.ROLE_BANK.value();
	private static final String CUSTOMER = UserRole.ROLE_CUSTOMER.value();

	@Autowired
	private JwtAuthFilter authFilter;

	@Autowired
	private CustomUserDetailsService userDetailsService;

	/** Comma-separated list of frontend origins allowed to call the API. */
	@Value("${app.cors.allowed-origins}")
	private String allowedOrigins;

	@Bean
	public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {

		http.csrf(csrf -> csrf.disable()) // stateless JWT API, no cookies
				// single CORS configuration for the whole app (corsConfigurationSource below)
				.cors(Customizer.withDefaults())

				.authorizeHttpRequests(auth -> auth
						.requestMatchers("/api/user/login", "/api/user/admin/register").permitAll()

						// Kubernetes probes + Prometheus scrape (Datadog). Actuator is served on the
						// separate management port 8081, which the ingress never routes and the
						// NetworkPolicy only opens to the Datadog agent.
						.requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/prometheus")
						.permitAll()

						// ADMIN only
						.requestMatchers("/api/bank/register", "/api/bank/fetch/all", "/api/bank/fetch/user",
								"/api/bank/account/fetch/all", "/api/bank/transaction/all",
								"/api/user/fetch/role", "/api/user/fetch/bank/managers",
								"/api/user/all/customer/search")
						.hasAuthority(ADMIN)

						// BANK only
						.requestMatchers("/api/bank/account/add", "/api/bank/account/fetch/bankwise",
								"/api/bank/account/fetch/id", "/api/bank/account/search",
								"/api/bank/transaction/deposit", "/api/bank/transaction/withdraw",
								"/api/bank/transaction/customer/fetch",
								"/api/bank/transaction/customer/fetch/timerange",
								"/api/bank/transaction/all/customer/fetch/timerange",
								"/api/bank/transaction/all/customer/fetch", "/api/user/bank/customer/search")
						.hasAuthority(BANK)

						// CUSTOMER only
						.requestMatchers("/api/bank/transaction/account/transfer",
								"/api/bank/transaction/history/timerange")
						.hasAuthority(CUSTOMER)

						// BANK & ADMIN
						.requestMatchers("/api/user/register", "/api/bank/account/search/all",
								"/api/user/update/status", "/api/user/bank/customers",
								"/api/bank/account/update/status")
						.hasAnyAuthority(BANK, ADMIN)

						// BANK, ADMIN & CUSTOMER (object-level checks happen in the resources)
						.requestMatchers("/api/bank/account/fetch/user", "/api/bank/transaction/history",
								"/api/bank/fetch/id", "/api/bank/transaction/statement/download")
						.hasAnyAuthority(BANK, ADMIN, CUSTOMER)

						.anyRequest().authenticated())

				// 401 when no/invalid token, 403 when authenticated but not permitted
				.exceptionHandling(ex -> ex.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))

				.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))

				.authenticationProvider(authenticationProvider());

		http.addFilterBefore(authFilter, UsernamePasswordAuthenticationFilter.class);

		return http.build();
	}

	@Bean
	public CorsConfigurationSource corsConfigurationSource() {
		CorsConfiguration config = new CorsConfiguration();
		config.setAllowedOrigins(Arrays.stream(allowedOrigins.split(",")).map(String::trim)
				.filter(s -> !s.isEmpty()).toList());
		config.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS"));
		config.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept"));
		// lets the browser read the statement PDF's filename
		config.setExposedHeaders(List.of("Content-Disposition"));
		config.setAllowCredentials(true);
		config.setMaxAge(3600L);

		UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
		source.registerCorsConfiguration("/**", config);
		return source;
	}

	@Bean
	public PasswordEncoder passwordEncoder() {
		return new BCryptPasswordEncoder();
	}

	@Bean
	public AuthenticationProvider authenticationProvider() {
		// Spring Security 7: the user details service is a constructor argument
		DaoAuthenticationProvider authenticationProvider = new DaoAuthenticationProvider(userDetailsService);
		authenticationProvider.setPasswordEncoder(passwordEncoder());
		return authenticationProvider;
	}

	@Bean
	public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
		return config.getAuthenticationManager();
	}

}
