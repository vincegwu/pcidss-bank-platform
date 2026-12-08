package com.onlinebankingsystem;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

// CORS is configured once, in SecurityConfig#corsConfigurationSource
// (origins from the app.cors.allowed-origins property).
@SpringBootApplication
public class OnlineBankingSystemApplication {

	public static void main(String[] args) {
		SpringApplication.run(OnlineBankingSystemApplication.class, args);
	}

}
