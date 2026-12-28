package dev.triage.returns;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.util.HexFormat;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Staff credentials never double as worker or customer credentials. */
@Configuration(proxyBeanMethods = false)
public class ReturnAccess implements WebMvcConfigurer, HandlerInterceptor {
    enum Role { PUBLIC, STAFF, WORKER, BUYER }
    @Retention(RetentionPolicy.RUNTIME)
    @interface Requires { Role value(); }

    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_-]{32,240}");
    private final String staff;
    private final String worker;
    private final String store;

    ReturnAccess(String staffToken, String workerToken) {
        this(staffToken, workerToken, "");
    }

    @Autowired
    public ReturnAccess(@Value("${aftercare.staff-token:}") String staffToken,
                        @Value("${aftercare.worker-token:}") String workerToken,
                        @Value("${aftercare.store-token:}") String storeToken) {
        if (staffToken.isEmpty() && workerToken.isEmpty()) {
            staff = worker = null;
        } else {
            if (!TOKEN.matcher(staffToken).matches() || !TOKEN.matcher(workerToken).matches()
                    || staffToken.equals(workerToken)) {
                throw new IllegalStateException("Set separate AFTERCARE_STAFF_TOKEN and "
                    + "AFTERCARE_WORKER_TOKEN values (32-240 URL-safe characters).");
            }
            staff = digest(staffToken);
            worker = digest(workerToken);
        }
        if (!storeToken.isEmpty() && (!enabled() || !TOKEN.matcher(storeToken).matches()
                || storeToken.equals(staffToken) || storeToken.equals(workerToken))) {
            throw new IllegalStateException("Use a separate AFTERCARE_STORE_TOKEN with the desk enabled.");
        }
        store = storeToken.isEmpty() ? null : digest(storeToken);
    }

    public boolean enabled() { return staff != null; }

    @Bean
    Clock returnsClock() { return Clock.systemUTC(); }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns("/api/**");
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
            throws IOException {
        if (!(handler instanceof HandlerMethod method)) return true;
        var access = method.getMethodAnnotation(Requires.class);
        if (access == null && (!enabled() || "/api/health".equals(
                request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE)))) return true;
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("X-Content-Type-Options", "nosniff");
        Role role = access == null ? Role.STAFF : access.value();
        if (role == Role.PUBLIC) return true;
        if (!enabled()) {
            response.setStatus(404);
            response.setContentType("application/json");
            response.getWriter().write("{\"code\":\"DISABLED\",\"message\":\"Returns are not enabled.\"}");
            return false;
        }

        var headers = request.getHeaders("Authorization");
        String value = headers.hasMoreElements() ? headers.nextElement() : "";
        if (!headers.hasMoreElements() && value.regionMatches(true, 0, "Bearer ", 0, 7)) {
            String token = value.substring(7);
            if (TOKEN.matcher(token).matches()) {
                var hash = digest(token);
                if (role == Role.STAFF && matches(hash, staff)) return true;
                if (role == Role.WORKER && matches(hash, worker)) return true;
                if (role == Role.BUYER && token.length() <= 128 && !reserved(hash)) {
                    // The active code is checked on the order row, including on replay.
                    request.setAttribute("buyerHash", hash);
                    return true;
                }
            }
        }
        response.setStatus(401);
        response.setHeader("WWW-Authenticate", "Bearer");
        response.setContentType("application/json");
        response.getWriter().write("{\"code\":\"UNAUTHORIZED\",\"message\":\"Check your access code.\"}");
        return false;
    }

    String buyerHash(String token) {
        if (token == null || token.length() > 128 || !TOKEN.matcher(token).matches() || reserved(digest(token))) {
            throw ReturnProblem.invalid("Use a separate 32-128 character buyer code.");
        }
        return digest(token);
    }

    private boolean reserved(String hash) {
        return matches(hash, staff) || matches(hash, worker) || matches(hash, store);
    }

    static boolean matches(String a, String b) {
        return a != null && b != null && MessageDigest.isEqual(
            a.getBytes(StandardCharsets.US_ASCII), b.getBytes(StandardCharsets.US_ASCII));
    }

    static String digest(String value) {
        try {
            var bytes = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(bytes);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
