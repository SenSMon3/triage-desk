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
