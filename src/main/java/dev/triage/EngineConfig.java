package dev.triage;

import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
class EngineConfig {
    @Bean(destroyMethod = "close")
    HttpClient modelClient() {
        return HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5))
            .followRedirects(HttpClient.Redirect.NEVER).build();
    }

    @Bean
    Suggester suggester(HttpClient client,
                        @Value("${triage.model.base-url:}") String base,
                        @Value("${triage.model.name:local-chat}") String model,
                        @Value("${triage.model.api-key:}") String key,
                        @Value("${triage.model.timeout:20s}") Duration timeout,
                        @Value("${triage.model.structured:false}") boolean structured) {
        return base.isBlank() ? new RuleSuggester() : new ModelSuggester(client, base, model, key, timeout, structured);
    }
}
