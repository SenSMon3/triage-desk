package dev.triage.returns;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Type;
import java.util.Map;
import org.springframework.core.MethodParameter;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpInputMessage;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.mvc.method.annotation.RequestBodyAdviceAdapter;

@Order(Ordered.HIGHEST_PRECEDENCE)
@RestControllerAdvice(assignableTypes = ReturnsController.class)
class ReturnErrors extends RequestBodyAdviceAdapter {
    private static final int MAX_BODY = 32 * 1024;

    @Override
    public boolean supports(MethodParameter method, Type type, Class<? extends HttpMessageConverter<?>> converter) {
        return true;
    }

    @Override
    public HttpInputMessage beforeBodyRead(HttpInputMessage input, MethodParameter method, Type type,
            Class<? extends HttpMessageConverter<?>> converter) throws IOException {
        if (input.getHeaders().getContentLength() > MAX_BODY) throw tooLarge();
        byte[] bytes = input.getBody().readNBytes(MAX_BODY + 1);
        if (bytes.length > MAX_BODY) throw tooLarge();
        return new HttpInputMessage() {
            @Override public InputStream getBody() { return new ByteArrayInputStream(bytes); }
            @Override public HttpHeaders getHeaders() { return input.getHeaders(); }
        };
    }

    private static ReturnProblem tooLarge() {
        return new ReturnProblem(413, "TOO_LARGE", "Send at most 32 KiB of JSON per request.");
    }

    @ExceptionHandler(ReturnProblem.class)
    ResponseEntity<Map<String, String>> fault(ReturnProblem error) {
        return ResponseEntity.status(error.status).body(Map.of("code", error.code, "message", error.getMessage()));
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class,
        MethodArgumentNotValidException.class})
    ResponseEntity<Map<String, String>> invalid() {
        return fault(ReturnProblem.invalid("Check field types, lengths and required values."));
    }

    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<Map<String, String>> unavailable() {
        // Database exceptions may contain order data or fragments of a receipt.
        return fault(new ReturnProblem(503, "STORAGE", "Storage unavailable. Retry with the same request ID."));
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    ResponseEntity<Map<String, String>> mediaType() {
        return fault(new ReturnProblem(415, "CONTENT_TYPE", "Send application/json."));
    }
}
