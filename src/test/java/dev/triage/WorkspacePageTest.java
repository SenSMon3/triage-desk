package dev.triage;

import java.io.IOException;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class WorkspacePageTest {
    @Test
    void enablesTheRealApiOnlyForTheServedPage() throws IOException {
        var response = new WorkspacePage().page();
        assertThat(response.getBody()).contains("name=\"desk-mode\" content=\"server\"")
            .doesNotContain("name=\"desk-mode\" content=\"demo\"")
            .contains("third-party-notices");
        assertThat(response.getHeaders().getCacheControl()).contains("no-store");
    }
}
