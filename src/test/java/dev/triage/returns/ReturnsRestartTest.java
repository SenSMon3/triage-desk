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
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ReturnsRestartTest {
    private static String id() { return UUID.randomUUID().toString(); }

    private ConfigurableApplicationContext open(Path dir, String staff, String worker) {
        return open(dir, staff, worker, null);
    }

    private ConfigurableApplicationContext open(Path dir, String staff, String worker, StoreFixture store) {
        return new SpringApplicationBuilder(dev.triage.DeskApplication.class)
            .web(WebApplicationType.NONE).profiles("test")
            .run("--spring.datasource.url=jdbc:h2:file:" + dir.resolve("shop").toAbsolutePath() + ";WRITE_DELAY=0",
                "--spring.main.banner-mode=off",
                "--aftercare.store-url=" + (store == null ? "" : store.url()),
                "--aftercare.store-token=" + (store == null ? "" : StoreFixture.TOKEN),
                "--aftercare.staff-token=" + staff, "--aftercare.worker-token=" + worker);
    }

    @Test
    void aLostRefundReplySurvivesRestartEvenWithTheAdapterRemoved(@TempDir Path dir) {
        String staff = id(), worker = id(), buyer = id(), hash = ReturnAccess.digest(buyer);
        var request = new Store.Command(id(), 6, Store.Action.REFUND, Store.Scenario.LOST);
        try (var store = new StoreFixture()) {
            String caseId;
            try (var original = open(dir, staff, worker, store)) {
                var adapter = original.getBean(StoreWorkflow.class);
                adapter.importOrder(new Store.Import(id(), buyer, StoreFixture.ORDER));
                var flow = original.getBean(ReturnWorkflow.class);
                caseId = flow.apply(hash, new Application(id(), Reason.DAMAGED, "Torn strap", "en")).id();
                flow.staffAction(caseId, new StaffCommand(id(), 0, StaffAction.TAKE_OVER, null, null, null));
                flow.staffAction(caseId, new StaffCommand(id(), 1, StaffAction.APPROVE, "Use the label", null, null));
                flow.buyerAction(hash, new BuyerCommand(id(), 2, caseId, BuyerAction.SHIP, "Post", "AA-40152", null));
                adapter.act(caseId, new Store.Command(id(), 3, Store.Action.SCAN, null));
                adapter.act(caseId, new Store.Command(id(), 4, Store.Action.SCAN, null));
                flow.staffAction(caseId, new StaffCommand(id(), 5, StaffAction.RECEIVE, null, null, null));
                assertThat(adapter.act(caseId, request).store().refundState()).isEqualTo(Store.RefundState.UNKNOWN);
            }
            try (var offline = open(dir, staff, worker)) {
                var flow = offline.getBean(ReturnWorkflow.class);
                assertThat(flow.mine(hash).store().refundState()).isEqualTo(Store.RefundState.UNKNOWN);
                assertThat(offline.getBean(CaseStore.class).pending()).isEmpty();
                var manual = new StaffCommand(id(), 7, StaffAction.RECORD_REFUND, null, "Manual", 7490);
                assertThatThrownBy(() -> flow.staffAction(caseId, manual))
                    .isInstanceOfSatisfying(ReturnProblem.class, ex -> assertThat(ex.code).isEqualTo("STORE_MANAGED"));
            }
            try (var resumed = open(dir, staff, worker, store)) {
                var adapter = resumed.getBean(StoreWorkflow.class);
                assertThat(adapter.act(caseId, request).store().refundState()).isEqualTo(Store.RefundState.UNKNOWN);
                var paid = adapter.act(caseId, new Store.Command(id(), 7, Store.Action.CHECK_REFUND, null));
                assertThat(paid.status()).isEqualTo(Status.REFUNDED);
                assertThat(paid.refund().amountMinor()).isEqualTo(7490);
                assertThat(paid.events()).hasSize(9);
            }
            assertThat(store.posts.get()).isOne();
            assertThat(store.lookups.get()).isOne();
        }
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
