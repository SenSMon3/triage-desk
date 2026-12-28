CREATE TABLE IF NOT EXISTS tickets (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title VARCHAR(150) NOT NULL,
    body VARCHAR(8000) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
    status VARCHAR(12) NOT NULL DEFAULT 'NEW'
        CHECK (status IN ('NEW', 'SUGGESTED', 'FAILED', 'REVIEWED'))
);

CREATE TABLE IF NOT EXISTS ticket_events (
    ticket_id BIGINT NOT NULL REFERENCES tickets(id),
    version INTEGER NOT NULL,
    recorded_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    action VARCHAR(16) NOT NULL
        CHECK (action IN ('CREATED', 'SUGGESTED', 'FAILED', 'ACCEPTED', 'OVERRIDDEN', 'MANUAL')),
    actor VARCHAR(80) NOT NULL,
    category VARCHAR(12) CHECK (category IN ('BILLING', 'ACCESS', 'BUG', 'OTHER')),
    priority VARCHAR(12) CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
    detail VARCHAR(600) NOT NULL,
    evidence VARCHAR(240),
    PRIMARY KEY (ticket_id, version),
    CHECK ((action = 'CREATED' AND version = 0) OR (action <> 'CREATED' AND version > 0)),
    CHECK ((action = 'SUGGESTED') = (evidence IS NOT NULL)),
    CHECK ((action IN ('CREATED', 'FAILED') AND category IS NULL AND priority IS NULL)
        OR (action NOT IN ('CREATED', 'FAILED') AND category IS NOT NULL AND priority IS NOT NULL))
);

-- Both the ticket and the receipt are inserted in the same transaction.
CREATE TABLE IF NOT EXISTS ticket_handoffs (
    request_id UUID PRIMARY KEY,
    ticket_id BIGINT NOT NULL UNIQUE REFERENCES tickets(id),
    scenario VARCHAR(80) NOT NULL
);

-- A revoked code must never grant access to another order.
CREATE TABLE IF NOT EXISTS return_codes (
    digest CHAR(64) PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS return_orders (
    order_id VARCHAR(64) PRIMARY KEY,
    sequence_id BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,
    buyer_hash CHAR(64) NOT NULL UNIQUE REFERENCES return_codes(digest),
    item VARCHAR(160) NOT NULL,
    amount_minor INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 1000000000),
    currency VARCHAR(3) NOT NULL CHECK (currency IN ('USD', 'CNY', 'EUR')),
    delivered_on DATE NOT NULL,
    returnable BOOLEAN NOT NULL
);

-- The job lives on the case row. Human takeover and cancellation revoke its
-- lease in the same write that changes the visible status.
CREATE TABLE IF NOT EXISTS return_cases (
    case_id VARCHAR(36) PRIMARY KEY,
    sequence_id BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,
    order_id VARCHAR(64) NOT NULL REFERENCES return_orders(order_id),
    reserved_order VARCHAR(64) UNIQUE,
    version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
    status VARCHAR(16) NOT NULL,
    reason VARCHAR(16) NOT NULL CHECK (reason IN ('CHANGE_MIND', 'DAMAGED', 'WRONG_ITEM', 'OTHER')),
    detail VARCHAR(1200) NOT NULL,
    lang VARCHAR(2) NOT NULL CHECK (lang IN ('en', 'zh')),
    age_days INTEGER NOT NULL CHECK (age_days BETWEEN 0 AND 100000),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    assessment VARCHAR(20000),
    carrier VARCHAR(80),
    tracking_number VARCHAR(120),
    refund_reference VARCHAR(120) UNIQUE,
    job_id VARCHAR(36) NOT NULL UNIQUE,
    available_at TIMESTAMP WITH TIME ZONE,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
    lease_hash CHAR(64),
    result_hash CHAR(64),
    failed_hash CHAR(64),
    CHECK ((status = 'CANCELLED' AND reserved_order IS NULL) OR
        (status <> 'CANCELLED' AND reserved_order IS NOT NULL AND reserved_order = order_id)),
    CHECK ((status = 'SCREENING') = (available_at IS NOT NULL)),
    CHECK (status = 'SCREENING' OR lease_hash IS NULL),
    CHECK ((status IN ('SHIPPED', 'RECEIVED', 'REFUNDED')) = (carrier IS NOT NULL AND tracking_number IS NOT NULL)),
    CHECK ((status = 'REFUNDED') = (refund_reference IS NOT NULL))
);

ALTER TABLE return_cases ADD CONSTRAINT IF NOT EXISTS return_case_status
    CHECK (status IN ('SCREENING', 'REVIEW', 'NEEDS_INFO', 'APPROVED', 'SHIPPED',
                      'RECEIVED', 'REFUNDED', 'REJECTED', 'CANCELLED'));

-- An early build let H2 name the status check. Replace only that check, after
-- installing the expanded one, without rebuilding the orders or event history.
EXECUTE IMMEDIATE COALESCE((
    SELECT 'ALTER TABLE return_cases DROP CONSTRAINT ' || t.constraint_name
    FROM information_schema.table_constraints t
    JOIN information_schema.check_constraints c
      ON t.constraint_schema = c.constraint_schema AND t.constraint_name = c.constraint_name
    WHERE t.table_schema = CURRENT_SCHEMA AND t.table_name = 'RETURN_CASES'
      AND REGEXP_LIKE(t.constraint_name, '^CONSTRAINT_[A-F0-9_]+$')
      AND c.check_clause = '"STATUS" IN(''SCREENING'', ''REVIEW'', ''APPROVED'', ''SHIPPED'', ''RECEIVED'', ''REFUNDED'', ''REJECTED'', ''CANCELLED'')'
), 'SET @return_schema_current = TRUE');

CREATE INDEX IF NOT EXISTS return_ready ON return_cases(status, available_at, sequence_id);
CREATE INDEX IF NOT EXISTS return_by_order ON return_cases(order_id, sequence_id);
CREATE INDEX IF NOT EXISTS return_recent ON return_cases(updated_at, sequence_id);

CREATE TABLE IF NOT EXISTS return_events (
    case_id VARCHAR(36) NOT NULL REFERENCES return_cases(case_id),
    version INTEGER NOT NULL,
    status VARCHAR(16) NOT NULL,
    recorded_at TIMESTAMP WITH TIME ZONE NOT NULL,
    note VARCHAR(1000) NOT NULL,
    PRIMARY KEY (case_id, version)
);

-- No request bodies or bearer codes in the replay log.
CREATE TABLE IF NOT EXISTS return_requests (
    request_id UUID PRIMARY KEY,
    signature CHAR(64) NOT NULL,
    resource_id VARCHAR(64)
);

-- The link survives a restart without the sandbox. Such orders can never
-- fall back to manual receipt entry, even when the shop is offline.
CREATE TABLE IF NOT EXISTS return_store_orders (
    order_id VARCHAR(64) PRIMARY KEY REFERENCES return_orders(order_id),
    payment_id VARCHAR(64) NOT NULL UNIQUE,
    outbound_number VARCHAR(64) NOT NULL,
    label_carrier VARCHAR(80) NOT NULL,
    label_number VARCHAR(64) NOT NULL,
    tracking_state VARCHAR(16) NOT NULL DEFAULT 'LABEL_CREATED'
        CHECK (tracking_state IN ('LABEL_CREATED', 'IN_TRANSIT', 'DELIVERED')),
    operation_id UUID UNIQUE REFERENCES return_requests(request_id),
    refund_state VARCHAR(10) NOT NULL DEFAULT 'NONE'
        CHECK (refund_state IN ('NONE', 'UNKNOWN', 'PENDING', 'DECLINED', 'SETTLED')),
    UNIQUE (label_carrier, label_number),
    CHECK ((refund_state = 'NONE') = (operation_id IS NULL)),
    CHECK (refund_state = 'NONE' OR tracking_state = 'DELIVERED')
);
