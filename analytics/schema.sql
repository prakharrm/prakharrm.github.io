CREATE SCHEMA IF NOT EXISTS portfolio_analytics;
REVOKE ALL ON SCHEMA portfolio_analytics FROM PUBLIC;

CREATE TABLE IF NOT EXISTS portfolio_analytics.events (
 id uuid PRIMARY KEY, visitor uuid NOT NULL, session uuid NOT NULL, page uuid NOT NULL,
 host text NOT NULL, path text NOT NULL, time bigint NOT NULL, type text NOT NULL,
 label text NOT NULL, value integer NOT NULL, campaign text NOT NULL, utm text NOT NULL,
 source text NOT NULL, device text NOT NULL, browser text NOT NULL, os text NOT NULL,
 seq bigint GENERATED ALWAYS AS IDENTITY
);
CREATE INDEX IF NOT EXISTS dates ON portfolio_analytics.events(time);
CREATE INDEX IF NOT EXISTS sessions ON portfolio_analytics.events(session,campaign);
CREATE INDEX IF NOT EXISTS visitors ON portfolio_analytics.events(visitor,time);
CREATE INDEX IF NOT EXISTS campaigns ON portfolio_analytics.events(campaign,session) WHERE campaign <> '';
CREATE TABLE IF NOT EXISTS portfolio_analytics.links (
 code text PRIMARY KEY, name text NOT NULL, host text NOT NULL, path text NOT NULL,
 created timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS portfolio_analytics.admin_sessions (
 digest text PRIMARY KEY, expires timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS portfolio_analytics.limits (
 bucket text PRIMARY KEY, hits integer NOT NULL, expires timestamptz NOT NULL
);
