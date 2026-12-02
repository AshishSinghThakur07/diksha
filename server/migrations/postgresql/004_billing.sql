CREATE TABLE saas_invoices (
    id diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    institute_id diksha_id NOT NULL REFERENCES institutes (id),
    subscription_id diksha_id NOT NULL,
    plan_id diksha_id NOT NULL REFERENCES plans (id),
    plan_name text NOT NULL,
    billing_interval text NOT NULL CHECK (billing_interval IN ('monthly', 'yearly')),
    quoted_period_end timestamptz NOT NULL,
    service_start timestamptz,
    service_end timestamptz,
    currency text NOT NULL CHECK (currency = 'INR'),
    subtotal_minor bigint NOT NULL CHECK (subtotal_minor > 0),
    cgst_minor bigint NOT NULL CHECK (cgst_minor >= 0),
    local_tax_minor bigint NOT NULL CHECK (local_tax_minor >= 0),
    igst_minor bigint NOT NULL CHECK (igst_minor >= 0),
    tax_rate_bps integer NOT NULL CHECK (tax_rate_bps BETWEEN 0 AND 10000),
    total_minor bigint GENERATED ALWAYS AS (subtotal_minor + cgst_minor + local_tax_minor + igst_minor) STORED,
    seller jsonb NOT NULL,
    buyer jsonb NOT NULL,
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'void')),
    invoice_number varchar(16) UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by diksha_id NOT NULL REFERENCES users (id),
    paid_at timestamptz,
    voided_at timestamptz,
    UNIQUE (institute_id, id),
    FOREIGN KEY (institute_id, subscription_id) REFERENCES subscriptions (institute_id, id),
    CHECK ((status = 'paid') = (paid_at IS NOT NULL AND invoice_number IS NOT NULL
        AND service_start IS NOT NULL AND service_end IS NOT NULL)),
    CHECK ((status = 'void') = (voided_at IS NOT NULL))
);

CREATE UNIQUE INDEX saas_invoices_one_per_period ON saas_invoices (subscription_id, plan_id, quoted_period_end)
    WHERE status <> 'void';
CREATE INDEX saas_invoices_by_institute ON saas_invoices (institute_id, created_at DESC, id DESC);

CREATE TABLE saas_invoice_sequences (
    fiscal_year integer PRIMARY KEY,
    last_number integer NOT NULL CHECK (last_number > 0)
);

CREATE TABLE gateway_checkouts (
    id diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    institute_id diksha_id NOT NULL REFERENCES institutes (id),
    student_fee_id diksha_id,
    invoice_id diksha_id,
    created_by diksha_id NOT NULL REFERENCES users (id),
    merchant_id text NOT NULL,
    provider_link_id text,
    checkout_url text,
    amount_minor bigint NOT NULL CHECK (amount_minor BETWEEN 1 AND 9007199254740991),
    currency text NOT NULL CHECK (currency = 'INR'),
    status text NOT NULL DEFAULT 'creating' CHECK (status IN ('creating', 'open', 'expired', 'settled', 'needs_review')),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    UNIQUE (merchant_id, provider_link_id),
    UNIQUE (institute_id, id, merchant_id),
    CHECK (num_nonnulls(student_fee_id, invoice_id) = 1),
    FOREIGN KEY (institute_id, student_fee_id) REFERENCES student_fees (institute_id, id),
    FOREIGN KEY (institute_id, invoice_id) REFERENCES saas_invoices (institute_id, id)
);

CREATE UNIQUE INDEX gateway_open_fee ON gateway_checkouts (institute_id, student_fee_id)
    WHERE student_fee_id IS NOT NULL AND status IN ('creating', 'open');
CREATE UNIQUE INDEX gateway_open_invoice ON gateway_checkouts (institute_id, invoice_id)
    WHERE invoice_id IS NOT NULL AND status IN ('creating', 'open');

CREATE TABLE gateway_captures (
    institute_id diksha_id NOT NULL,
    merchant_id text NOT NULL,
    provider_payment_id text NOT NULL,
    checkout_id diksha_id NOT NULL,
    amount_minor bigint NOT NULL CHECK (amount_minor BETWEEN 1 AND 9007199254740991),
    currency text NOT NULL,
    captured_at timestamptz NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    status text NOT NULL CHECK (status IN ('settled', 'needs_review', 'refunded')),
    review_reason text,
    payment_id diksha_id,
    resolved_by diksha_id REFERENCES users (id),
    resolved_at timestamptz,
    refund_reference text,
    PRIMARY KEY (merchant_id, provider_payment_id),
    FOREIGN KEY (institute_id, checkout_id, merchant_id) REFERENCES gateway_checkouts (institute_id, id, merchant_id),
    FOREIGN KEY (institute_id, payment_id) REFERENCES payments (institute_id, id),
    CHECK (payment_id IS NULL OR status = 'settled'),
    CHECK ((status = 'refunded') = (resolved_by IS NOT NULL AND resolved_at IS NOT NULL AND refund_reference IS NOT NULL))
);

CREATE INDEX gateway_captures_by_checkout ON gateway_captures (checkout_id);
CREATE INDEX gateway_fees_by_institute ON gateway_checkouts (institute_id, created_at DESC) WHERE student_fee_id IS NOT NULL;
CREATE INDEX gateway_invoices_by_institute ON gateway_checkouts (institute_id, invoice_id) WHERE invoice_id IS NOT NULL;
