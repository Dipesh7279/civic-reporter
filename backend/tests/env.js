if (!/^civic_test_[0-9a-f]{16}$/.test(process.env.CIVIC_TEST_SCHEMA || ''))
  throw Error('Missing disposable test schema');
process.env.DB_NAME = process.env.CIVIC_TEST_SCHEMA;
process.env.JWT_SECRET = 'synthetic-test-only';
