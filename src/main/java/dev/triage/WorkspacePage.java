package dev.triage;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class WorkspacePage {
    private static final String DEMO = "name=\"desk-mode\" content=\"demo\"";
    private static final String SERVER = "name=\"desk-mode\" content=\"server\"";
    private final String page;

    WorkspacePage() throws IOException {
        var preview = new ClassPathResource("desk/index.html").getContentAsString(StandardCharsets.UTF_8);
        if (!preview.contains(DEMO)) throw new IllegalStateException("Missing workspace mode marker");
        page = preview.replace(DEMO, SERVER);
    }

    @GetMapping(value = {"/", "/index.html"}, produces = MediaType.TEXT_HTML_VALUE)
    ResponseEntity<String> page() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(page);
    }
}
