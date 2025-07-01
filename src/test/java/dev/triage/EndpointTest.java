package dev.triage;

import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class EndpointTest {
    @Test
    void preservesGatewayPrefixesAndNormalizesVersion() {
        for (var suffix : new String[]{"", "/", "/v1", "/v1/"}) {
            assertThat(ModelSuggester.endpoint("http://127.0.0.1:8311/llm" + suffix))
                .hasToString("http://127.0.0.1:8311/llm/v1/chat/completions");
        }
    }

    @Test
    void rejectsCredentialsAndAmbiguousBaseUrls() {
        for (var url : new String[]{"file:///test", "http://user@host", "https://host?key=1", "/v1"}) {
            assertThatThrownBy(() -> ModelSuggester.endpoint(url)).isInstanceOf(IllegalArgumentException.class);
        }
    }
}
