package com.onlinebankingsystem.interceptor;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/** Logs one line per request (method, path, status, duration). */
@Component
public class RequestHeaderInterceptor implements HandlerInterceptor {

	private static final Logger LOG = LoggerFactory.getLogger(RequestHeaderInterceptor.class);
	private static final String START_ATTR = RequestHeaderInterceptor.class.getName() + ".start";

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		request.setAttribute(START_ATTR, System.currentTimeMillis());
		return true;
	}

	@Override
	public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler,
			Exception ex) {
		Object start = request.getAttribute(START_ATTR);
		long tookMs = start instanceof Long ? System.currentTimeMillis() - (Long) start : -1;
		// path only -- never log query strings or headers (they may carry ids or tokens)
		LOG.info("{} {} -> {} ({} ms)", request.getMethod(), request.getRequestURI(), response.getStatus(), tookMs);
	}

}
