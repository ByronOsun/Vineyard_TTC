-- Runs once, when the local Docker volume is first created: a separate database for integration tests,
-- so `npm run test:db` never touches the development data.
CREATE DATABASE vineyard_cms_test OWNER vineyard;
