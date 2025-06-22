package dev.triage;

import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

import static dev.triage.Ticket.*;
import static org.assertj.core.api.Assertions.assertThat;

class FileDatabaseTest {
    private ConfigurableApplicationContext open(Path directory) {
        return new SpringApplicationBuilder(DeskApplication.class)
            .web(WebApplicationType.NONE).profiles("test")
            .run("--spring.datasource.url=jdbc:h2:file:" + directory.resolve("test-desk").toAbsolutePath(),
                 "--spring.main.banner-mode=off");
    }

    @Test
    void preservesUnicodeAndEveryRevisionAcrossTwoColdStarts(@TempDir Path directory) {
        Ticket before;
        try (var first = open(directory)) {
            var store = first.getBean(TicketStore.class);
            var ticket = store.create("重复扣费", "We were charged twice. 请帮忙核实。🔍");
            var proposal = first.getBean(Inference.class).suggest(ticket.id(), ticket.version());
            before = store.review(ticket.id(), proposal.version(),
                new Review(Category.BILLING, Priority.URGENT, "周晴", "两笔扣款已确认"));
        }
        try (var second = open(directory)) {
            var store = second.getBean(TicketStore.class);
            assertThat(store.get(before.id())).isEqualTo(before);
            assertThat(store.list()).hasSize(1);
            assertThat(store.create("Next", "Another request").id()).isGreaterThan(before.id());
        }
    }
}
