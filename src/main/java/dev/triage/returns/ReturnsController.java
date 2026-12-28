package dev.triage.returns;

import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

import static dev.triage.returns.ReturnAccess.Requires;
import static dev.triage.returns.ReturnAccess.Role.*;
import static dev.triage.returns.Returns.*;

@RestController
@RequestMapping("/api/returns")
class ReturnsController {
    private final ReturnAccess access;
    private final OrderBook orders;
    private final CaseStore cases;
    private final ReturnWorkflow workflow;
    private final ScreeningQueue queue;
    private final StoreWorkflow store;

    ReturnsController(ReturnAccess access, OrderBook orders, CaseStore cases,
                      ReturnWorkflow workflow, ScreeningQueue queue, StoreWorkflow store) {
        this.access = access;
        this.orders = orders;
        this.cases = cases;
        this.workflow = workflow;
        this.queue = queue;
        this.store = store;
    }

    @Requires(PUBLIC)
    @GetMapping("/health")
    Map<String, Boolean> health() {
        return store.enabled() ? Map.of("enabled", true, "store", true) : Map.of("enabled", access.enabled());
    }

    @Requires(STAFF)
    @GetMapping("/store/orders")
    List<Store.Listing> storeOrders() { return store.list(); }

    @Requires(STAFF)
    @PostMapping("/store/import")
    Order importOrder(@RequestBody @Valid Store.Import input) { return store.importOrder(input); }

    @Requires(STAFF)
    @PostMapping("/cases/{id}/store")
    CaseView storeAction(@PathVariable String id, @RequestBody @Valid Store.Command input) {
        return store.act(id, input);
    }

    @Requires(STAFF)
    @PostMapping("/orders")
    Order register(@RequestBody @Valid Registration input) { return orders.register(input); }

    @Requires(STAFF)
    @PostMapping("/orders/{orderId}/access")
    Order rotate(@PathVariable String orderId, @RequestBody @Valid Rotation input) {
        return orders.rotate(orderId, input);
    }

    @Requires(STAFF)
    @GetMapping("/orders")
    List<Order> orders(@RequestParam(defaultValue = "") String q,
                       @RequestParam(required = false) String exactOrderId,
                       @RequestParam(defaultValue = "0") int offset) {
        return orders.list(q, exactOrderId, offset);
    }

    @Requires(STAFF)
    @GetMapping("/cases")
    List<CaseView> cases(@RequestParam(defaultValue = "") String q,
                         @RequestParam(required = false) String exactOrderId,
                         @RequestParam(required = false) Status status,
                         @RequestParam(defaultValue = "all") String queue,
                         @RequestParam(defaultValue = "0") int offset) {
        return cases.list(q, exactOrderId, status, queue, offset);
    }

    @Requires(STAFF)
    @GetMapping("/cases/{id}")
    CaseView get(@PathVariable String id) {
        require(id.matches(ID), "Invalid return ID.");
        return cases.get(id, true);
    }

    @Requires(STAFF)
    @PostMapping("/cases/{id}/actions")
    CaseView staffAction(@PathVariable String id, @RequestBody @Valid StaffCommand input) {
        return workflow.staffAction(id, input);
    }

    @Requires(STAFF)
    @GetMapping("/settlements/pending")
    List<Pending> pending() { return cases.pending(); }

    @Requires(STAFF)
    @PostMapping("/settlements/check")
    Map<String, Boolean> check(@RequestBody @Valid SettlementCheck input) {
        cases.check(input);
        return Map.of("ok", true);
    }

    @Requires(BUYER)
    @GetMapping("/mine")
    Mine mine(@RequestAttribute String buyerHash) { return workflow.mine(buyerHash); }

    @Requires(BUYER)
    @PostMapping("/mine/cases")
    CaseView apply(@RequestAttribute String buyerHash, @RequestBody @Valid Application input) {
        return workflow.apply(buyerHash, input);
    }

    @Requires(BUYER)
    @PostMapping("/mine/actions")
    CaseView buyerAction(@RequestAttribute String buyerHash, @RequestBody @Valid BuyerCommand input) {
        return workflow.buyerAction(buyerHash, input);
    }

    @Requires(WORKER)
    @PostMapping("/jobs/claim")
    Available claim(@RequestBody Claim input) { return queue.claim(); }

    @Requires(WORKER)
    @PostMapping("/jobs/{id}/complete")
    Map<String, Boolean> complete(@PathVariable String id, @RequestBody @Valid Complete input) {
        queue.complete(id, input);
        return Map.of("ok", true);
    }

    @Requires(WORKER)
    @PostMapping("/jobs/{id}/fail")
    Map<String, Boolean> fail(@PathVariable String id, @RequestBody @Valid Failure input) {
        queue.fail(id, input);
        return Map.of("ok", true);
    }
}
