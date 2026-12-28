package dev.triage;

import dev.triage.returns.ReturnAccess;
import java.io.IOException;
import java.net.URI;
import org.springframework.beans.factory.annotation.Autowired;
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
    private final String chat;

    private final boolean returnsEnabled;

    WorkspacePage() throws IOException {
        this(null);
    }

    @Autowired
    WorkspacePage(ReturnAccess access) throws IOException {
        returnsEnabled = access != null && access.enabled();
        page = serve("inbox.html");
        chat = serve("index.html");
    }

    private static String serve(String file) throws IOException {
        var preview = new ClassPathResource("desk/" + file).getContentAsString(StandardCharsets.UTF_8);
        if (!preview.contains(DEMO)) throw new IllegalStateException("Missing workspace mode marker");
        return preview.replace(DEMO, SERVER);
    }

    @GetMapping(value = {"/", "/index.html"}, produces = MediaType.TEXT_HTML_VALUE)
    ResponseEntity<String> page() {
        return workspace(page);
    }

    @GetMapping(value = "/chat", produces = MediaType.TEXT_HTML_VALUE)
    ResponseEntity<String> chat() {
        return workspace(chat);
    }

    private ResponseEntity<String> workspace(String html) {
        if (returnsEnabled) {
            return ResponseEntity.status(302).location(URI.create("/returns/"))
                .cacheControl(CacheControl.noStore()).build();
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(html);
    }
}
