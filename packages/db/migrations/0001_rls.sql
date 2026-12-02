-- Row-Level Security (RLS) policies for hosted PostgreSQL / Supabase.
-- Ensures an authenticated runtime role (with NOBYPASSRLS) can only read/write
-- rows where owner_id matches auth.uid()::text.

ALTER TABLE career_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE resumes ENABLE ROW LEVEL SECURITY;
ALTER TABLE resume_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE application_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY career_entries_owner ON career_entries
  USING (owner_id = auth.uid()::text)
  WITH CHECK (owner_id = auth.uid()::text);

CREATE POLICY resumes_owner ON resumes
  USING (owner_id = auth.uid()::text)
  WITH CHECK (owner_id = auth.uid()::text);

CREATE POLICY resume_versions_owner ON resume_versions
  USING (owner_id = auth.uid()::text)
  WITH CHECK (owner_id = auth.uid()::text);

CREATE POLICY ai_connections_owner ON ai_connections
  USING (owner_id = auth.uid()::text)
  WITH CHECK (owner_id = auth.uid()::text);

CREATE POLICY jobs_owner ON jobs
  USING (owner_id = auth.uid()::text)
  WITH CHECK (owner_id = auth.uid()::text);

CREATE POLICY application_snapshots_owner ON application_snapshots
  USING (owner_id = auth.uid()::text)
  WITH CHECK (owner_id = auth.uid()::text);
