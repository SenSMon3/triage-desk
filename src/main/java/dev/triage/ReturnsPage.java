package dev.triage;

import dev.triage.returns.ReturnAccess;
import java.io.IOException;
import java.net.URI;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
final class ReturnsPage {
    private static final Map<String, String> TYPES = Map.of(
        "html", "text/html;charset=UTF-8",
        "js", "text/javascript;charset=UTF-8",
        "css", "text/css;charset=UTF-8",
        "svg", "image/svg+xml"
    );
    private final ReturnAccess access;

    ReturnsPage(ReturnAccess access) {
        this.access = access;
    }

    @GetMapping("/returns")
    ResponseEntity<Void> redirect() {
        if (!access.enabled()) return ResponseEntity.notFound().build();
        return ResponseEntity.status(302).location(URI.create("/returns/"))
            .cacheControl(CacheControl.noStore()).build();
    }

    @GetMapping({"/returns/", "/returns/{file:[a-z0-9-]+[.][a-z]+}"})
    ResponseEntity<byte[]> front(@PathVariable(required = false) String file) throws IOException {
        if (!access.enabled()) return ResponseEntity.notFound().build();
        String name = file == null ? "index.html" : file;
        String type = TYPES.get(name.substring(name.lastIndexOf('.') + 1));
        var resource = new ClassPathResource("desk/returns/" + name);
        if (type == null || !resource.exists()) return ResponseEntity.notFound().build();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .contentType(MediaType.parseMediaType(type))
            .header("Referrer-Policy", "no-referrer")
            .header("X-Content-Type-Options", "nosniff")
            .header("Content-Security-Policy", "default-src 'self'; base-uri 'none'; object-src 'none'; "
                + "frame-ancestors 'none'; connect-src 'self'; style-src 'self' 'unsafe-inline'; "
                + "img-src 'self' data:; form-action 'self'")
            .body(resource.getContentAsByteArray());
    }
}
