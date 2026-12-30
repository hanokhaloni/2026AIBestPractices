-- Up Migration
CREATE TABLE projects (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 200)
);

CREATE TABLE project_members (
  project_id uuid NOT NULL REFERENCES projects (id),
  user_id text NOT NULL,
  display_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('lead', 'client', 'viewer')),
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX project_members_user ON project_members (user_id);

CREATE TABLE decisions (
  id uuid PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES projects (id),
  title text NOT NULL,
  detail text NOT NULL,
  impact text NOT NULL,
  decided_on date NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'rejected')),
  recorded_by text NOT NULL,
  recorded_by_name text NOT NULL,
  -- Milliseconds, the precision of the application clock. Paging depends on an exact match.
  recorded_at timestamptz(3) NOT NULL,
  responded_by text,
  responded_by_name text,
  responded_at timestamptz(3),
  response_reason text,
  request_id uuid NOT NULL,
  -- A repeated submit by the same person returns the first decision.
  UNIQUE (project_id, recorded_by, request_id),
  CONSTRAINT answered_has_responder CHECK (
    (status = 'pending') = (responded_by IS NULL)
    AND (responded_by IS NULL) = (responded_at IS NULL)
  ),
  CONSTRAINT rejected_has_reason CHECK (status <> 'rejected' OR response_reason IS NOT NULL)
);
CREATE INDEX decisions_newest ON decisions (project_id, recorded_at DESC, id DESC);
CREATE INDEX decisions_by_status ON decisions (project_id, status, recorded_at DESC, id DESC);

CREATE TABLE audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  decision_id uuid NOT NULL REFERENCES decisions (id),
  action text NOT NULL CHECK (action IN ('recorded', 'confirmed', 'rejected')),
  actor_id text NOT NULL,
  actor_name text NOT NULL,
  at timestamptz(3) NOT NULL
);
CREATE INDEX audit_events_decision ON audit_events (decision_id, id);

CREATE FUNCTION refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only';
END
$$;
CREATE TRIGGER audit_events_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_events
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_change();

CREATE TABLE outbox (
  id uuid PRIMARY KEY,
  event jsonb NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz,
  failed_at timestamptz,
  last_error text
);
CREATE INDEX outbox_due ON outbox (next_attempt_at) WHERE delivered_at IS NULL AND failed_at IS NULL;
CREATE INDEX outbox_failed ON outbox (failed_at) WHERE failed_at IS NOT NULL;

-- Down Migration
DROP TABLE outbox;
DROP TABLE audit_events;
DROP FUNCTION refuse_change;
DROP TABLE decisions;
DROP TABLE project_members;
DROP TABLE projects;
