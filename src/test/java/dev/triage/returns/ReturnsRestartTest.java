package dev.triage.returns;

import java.nio.file.Path;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.simple.JdbcClient;

import static dev.triage.returns.Returns.*;
import static org.assertj.core.api.Assertions.assertThat;

class ReturnsRestartTest {
    private static String id() { return UUID.randomUUID().toString(); }

    private ConfigurableApplicationContext open(Path dir, String staff, String worker) {
        return new SpringApplicationBuilder(dev.triage.DeskApplication.class)
            .web(WebApplicationType.NONE).profiles("test")
            .run("--spring.datasource.url=jdbc:h2:file:" + dir.resolve("shop").toAbsolutePath() + ";WRITE_DELAY=0",
                "--spring.main.banner-mode=off",
                "--aftercare.staff-token=" + staff, "--aftercare.worker-token=" + worker);
    }

    @Test
    void upgradesAFileCreatedBeforeCustomerRepliesWereSupported(@TempDir Path dir) {
        String staff = id(), worker = id(), buyer = id();
        String caseId;
        try (var original = open(dir, staff, worker)) {
            var sql = original.getBean(JdbcClient.class);
            sql.sql("ALTER TABLE return_cases DROP CONSTRAINT return_case_status").update();
            sql.sql("""
                ALTER TABLE return_cases ADD CHECK (status IN
                    ('SCREENING','REVIEW','APPROVED','SHIPPED','RECEIVED','REFUNDED','REJECTED','CANCELLED'))
                """).update();
            var order = new Order("Old-1", "Bag", 7480, "USD", "2024-01-01", true);
            original.getBean(OrderBook.class).register(new Registration(id(), order, buyer));
            var service = original.getBean(ReturnWorkflow.class);
            caseId = service.apply(ReturnAccess.digest(buyer), new Application(id(), Reason.DAMAGED,
                "Torn strap", "en")).id();
            service.staffAction(caseId, new StaffCommand(id(), 0, StaffAction.TAKE_OVER, null, null, null));
        }
        try (var upgraded = open(dir, staff, worker)) {
            var service = upgraded.getBean(ReturnWorkflow.class);
            var asking = service.staffAction(caseId, new StaffCommand(id(), 1, StaffAction.ASK,
                "Which side?", null, null));
            assertThat(asking.status()).isEqualTo(Status.NEEDS_INFO);
            assertThat(asking.order().orderId()).isEqualTo("Old-1");
        }
        try (var resumed = open(dir, staff, worker)) {
            var answer = resumed.getBean(ReturnWorkflow.class).buyerAction(ReturnAccess.digest(buyer),
                new BuyerCommand(id(), 2, caseId, BuyerAction.REPLY, null, null, "Left"));
            assertThat(answer.events()).extracting(Event::note).containsExactly("", "", "Which side?", "Left");
            assertThat(answer.status()).isEqualTo(Status.REVIEW);
        }
    }

    @Test
    void retainsCaseLeaseAndReceiptWhenTheServerRestarts(@TempDir Path dir) {
        var staff = id();
        var worker = id();
        var buyer = id();
        var hash = ReturnAccess.digest(buyer);
        var order = new Order("OS-428", "Canvas bag", 24900, "CNY",
            LocalDate.now(ZoneOffset.UTC).minusDays(4).toString(), true);
        var form = new Application(id(), Reason.DAMAGED, "The strap broke.", "en");
        Job job;
        try (var initial = open(dir, staff, worker)) {
            initial.getBean(OrderBook.class).register(new Registration(id(), order, buyer));
            var intake = initial.getBean(ReturnWorkflow.class).apply(hash, form);
            job = initial.getBean(ScreeningQueue.class).claim().job();
            assertThat(job.caseId()).isEqualTo(intake.id());
        }

        var done = new Complete(job.lease(), new Assessment(Recommendation.MANUAL_REVIEW,
            "Damage claim requires review.", "Can you confirm the affected part?",
            new Policy("returns.md", 3, "Returns accepted within 14 days."), 14, true, "rules"));
        try (var resumed = open(dir, staff, worker)) {
            var jobs = resumed.getBean(ScreeningQueue.class);
            assertThat(jobs.claim().job()).isNull();
            jobs.complete(job.id(), done);
        }
        try (var replay = open(dir, staff, worker)) {
            replay.getBean(ScreeningQueue.class).complete(job.id(), done);
            var same = replay.getBean(ReturnWorkflow.class).apply(hash, form);
            assertThat(same.id()).isEqualTo(job.caseId());
            assertThat(same.events()).extracting(Event::status).containsExactly(Status.SCREENING, Status.REVIEW);
            assertThat(same.assessment()).isNull();
            var reviewed = replay.getBean(CaseStore.class).get(job.caseId(), true);
            assertThat(reviewed.assessment()).isEqualTo(done.assessment());
            assertThat(reviewed.order()).isEqualTo(order);
        }
    }
}
